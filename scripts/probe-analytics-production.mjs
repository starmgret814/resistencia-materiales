// Read-only production-path diagnosis. No role grants, CLI sessions in deployment,
// keys, billing changes, API activation, environment updates or deployments.
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { IdentityPoolClient } from 'google-auth-library'

if (!process.argv.includes('--live')) throw new Error('Explicit --live required')
const root = path.resolve(import.meta.dirname, '..')
const env = {}
for (const file of ['.env', '.env.local']) if (fs.existsSync(path.join(root, file))) Object.assign(env, parseEnv(fs.readFileSync(path.join(root, file), 'utf8')))
Object.assign(env, process.env)
for (const key of ['VERCEL_OIDC_TOKEN', 'VERCEL_OIDC_TOKEN_FILE']) if (env[key]) process.env[key] = env[key]
const directory = path.join(root, '.tmp/analytics-production')
fs.mkdirSync(directory, { recursive: true })
const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
const outfile = path.join(directory, 'google.mjs')
await build({ entryPoints: [path.join(root, 'lib/analytics/server/google.ts')], outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', define: { __MC361_ANALYTICS_DEV__: 'false' }, target: 'node22', logLevel: 'silent' })
const { googleToken, validateOidcClaims } = await import(pathToFileURL(outfile).href)
const oidc = env.VERCEL_OIDC_TOKEN || fs.readFileSync(env.VERCEL_OIDC_TOKEN_FILE, 'utf8').trim()
validateOidcClaims(oidc, env)
const results = []
const sensitive = Object.values(env).filter(value => typeof value === 'string' && value.length > 5)
const redact = value => sensitive.reduce((text, secret) => text.replaceAll(secret, '[redacted]'), String(value)).replace(/[\w.+-]+@[\w.-]+/g, '[email]').slice(0, 500)
async function query(name, url, token, summary, body, headers = {}) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
  const data = await response.json().catch(() => null)
  const result = { name, http: response.status, ...(response.ok ? summary(data) : { code: data?.error?.status || data?.error?.code || null, message: redact(data?.error?.message || 'Non-JSON error'), reasons: (data?.error?.details || []).filter(item => item.reason).map(item => ({ reason: item.reason, permission: item.metadata?.permission || null, service: item.metadata?.service || null })) }) }
  results.push(result); console.log(JSON.stringify(result))
  return response.ok ? data : null
}
try {
  const end = new Date(Math.floor((Date.now() - 60_000) / 60_000) * 60_000).toISOString()
  const start = new Date(Date.parse(end) - 15 * 60_000).toISOString()
  const metrics = [['vercel.request.count', 'sum'], ['vercel.function_invocation.count', 'sum'], ['vercel.function_invocation.function_cpu_time_ms', 'sum'], ['vercel.function_invocation.fot_total_bytes', 'sum']]
  for (const [metric, aggregation] of metrics) {
    const body = { metric, aggregation, scope: { type: 'project', ownerId: env.ANALYTICS_VERCEL_TEAM_ID, projectIds: [env.ANALYTICS_VERCEL_PROJECT_ID] }, startTime: start, endTime: end, granularity: { minutes: 1 } }
    const data = await query(`vercel-api:${metric}`, 'https://api.vercel.com/v2/observability/query', env.ANALYTICS_VERCEL_TOKEN, data => ({ keys: Object.keys(data || {}), summary: data?.summary, query: data?.query ? { metric: data.query.metric, aggregation: data.query.aggregation, startTime: data.query.startTime, endTime: data.query.endTime } : null }), body)
    if (data) fs.writeFileSync(path.join(directory, `vercel-${metric.split('.').at(-1)}-${aggregation}.json`), JSON.stringify(data))
  }
  await query('vercel-rest-with-workload-oidc', `https://api.vercel.com/v2/teams/${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)}`, oidc, data => ({ plan: data.billing?.plan }))
  if (!process.argv.includes('--vercel-only')) {
  const federation = new IdentityPoolClient({ type: 'external_account', audience: `//iam.googleapis.com/projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`, subject_token_type: 'urn:ietf:params:oauth:token-type:jwt', token_url: 'https://sts.googleapis.com/v1/token', subject_token_supplier: { getSubjectToken: async () => oidc } })
  federation.scopes = ['https://www.googleapis.com/auth/monitoring.read', 'https://www.googleapis.com/auth/cloud-platform.read-only']
  federation.transporter.defaults = { ...federation.transporter.defaults, timeout: 12_000 }
  const direct = (await federation.getAccessToken()).token
  if (!direct) throw new Error()
  sensitive.push(direct)
  const monitoring = new URL(`https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(env.GCP_PROJECT_ID)}/timeSeries`)
  monitoring.search = new URLSearchParams({ filter: 'metric.type="serviceruntime.googleapis.com/quota/rate/net_usage" AND resource.type="consumer_quota" AND resource.labels.service="firestore.googleapis.com" AND metric.labels.quota_metric="firestore.googleapis.com/read_operations_per_project"', 'interval.startTime': start, 'interval.endTime': end, pageSize: '5' }).toString()
  await query('monitoring-direct-wif', monitoring, direct, data => ({ series: data.timeSeries?.length || 0, paginated: !!data.nextPageToken }))
  const permissions = ['monitoring.timeSeries.list', 'serviceusage.services.use', 'resourcemanager.projects.get', 'datastore.databases.getMetadata']
  await query('direct-wif-effective-permissions', `https://cloudresourcemanager.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID)}:testIamPermissions`, direct, data => ({ permissions: data.permissions || [] }), { permissions })
  const reader = await googleToken(env)
  await query('monitoring-existing-service-account', monitoring, reader, data => ({ series: data.timeSeries?.length || 0 }))
  // Personal CLI is used only on this workstation to inspect IAM, never exported.
  const auth = require('firebase-tools/lib/auth')
  const account = auth.getGlobalDefaultAccount()
  if (account?.tokens?.refresh_token) {
    const userToken = (await auth.getAccessToken(account.tokens.refresh_token, account.tokens.scopes || [])).access_token
    sensitive.push(userToken)
    await query('project-reader-roles', `https://cloudresourcemanager.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID)}:getIamPolicy`, userToken, data => ({ readerRoles: (data.bindings || []).filter(binding => binding.members?.includes(`serviceAccount:${env.GCP_SERVICE_ACCOUNT_EMAIL}`)).map(binding => binding.role), directFederatedBindings: (data.bindings || []).filter(binding => binding.members?.some(member => member.startsWith('principal'))).map(binding => ({ role: binding.role, members: binding.members.length })) }), { options: { requestedPolicyVersion: 3 } })
    await query('monitoring-reader-permission-check', `https://cloudresourcemanager.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID)}:testIamPermissions`, reader, data => ({ permissions: data.permissions || [] }), { permissions })
    const provider = `projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`
    await query('existing-wif-provider', `https://iam.googleapis.com/v1/${provider}`, userToken, data => ({ state: data.state, subjectMapping: data.attributeMapping?.['google.subject'], conditionRestrictsProduction: String(data.attributeCondition).includes('production'), conditionRestrictsDevelopment: String(data.attributeCondition).includes('development') }))
    await query('project-billing-still-disabled', `https://cloudbilling.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID)}/billingInfo`, userToken, data => ({ billingEnabled: data.billingEnabled }))
  }
  }
  const variables = await query('vercel-production-env-metadata', `https://api.vercel.com/v10/projects/${encodeURIComponent(env.ANALYTICS_VERCEL_PROJECT_ID)}/env?teamId=${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)}`, env.ANALYTICS_VERCEL_TOKEN, data => ({ keys: (data.envs || []).filter(variable => variable.target?.includes('production') && /^(GCP_|ANALYTICS_|CLOUDINARY_)/.test(variable.key)).map(variable => ({ key: variable.key, type: variable.type })), decrypted: false }))
  // Never persist values returned by the environment API.
  void variables
  if (process.argv.includes('--runtime-cli')) {
    const runtimeFile = path.join(directory, 'runtime-vercel.mjs')
    await build({ entryPoints: [path.join(root, 'lib/analytics/server/vercel-runtime.ts')], outfile: runtimeFile, bundle: true, platform: 'node', format: 'esm', packages: 'external', target: 'node22', logLevel: 'silent' })
    const { runtimeVercelUsage } = await import(pathToFileURL(runtimeFile).href)
    const originalDirectory = process.cwd()
    try {
      if (process.argv.includes('--packaged-cli')) process.chdir(path.join(root, '.vercel/output/functions/_render.func'))
      const data = await runtimeVercelUsage(env)
      const result = { name: 'production-cli-with-api-token-no-session', packagedArtifact: process.argv.includes('--packaged-cli'), resources: data.resources.map(resource => ({ id: resource.id, used: resource.used, unit: resource.unit, start: resource.start, end: resource.end })), sessionFilesUsed: false }
      results.push(result); console.log(JSON.stringify(result))
    } catch { results.push({ name: 'production-cli-with-api-token-no-session', error: 'Runtime CLI read failed; no credentials printed.' }) }
    finally { process.chdir(originalDirectory) }
  }
  fs.writeFileSync(path.join(directory, 'production-results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), remoteWrites: false, results }, null, 2))
} catch {
  console.error('Production-path diagnosis stopped safely; no credential details were printed.')
  process.exitCode = 1
}
