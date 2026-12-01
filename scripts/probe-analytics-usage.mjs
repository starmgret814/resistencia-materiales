// Explicit opt-in, read-only diagnosis. Never saves credentials or raw provider bodies.
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

if (!process.argv.includes('--live')) throw new Error('Use --live for bounded read-only provider queries.')
const root = path.resolve(import.meta.dirname, '..')
const env = {}
for (const file of ['.env', '.env.local']) if (fs.existsSync(path.join(root, file))) Object.assign(env, parseEnv(fs.readFileSync(path.join(root, file), 'utf8')))
Object.assign(env, process.env)
for (const key of ['VERCEL_OIDC_TOKEN', 'VERCEL_OIDC_TOKEN_FILE']) if (env[key]) process.env[key] = env[key]
const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
const directory = path.join(root, '.tmp/analytics-usage-probe')
fs.mkdirSync(directory, { recursive: true })
const outfile = path.join(directory, 'google.mjs')
await build({ entryPoints: [path.join(root, 'lib/analytics/server/google.ts')], outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', define: { __MC361_ANALYTICS_DEV__: 'false' }, target: 'node22', logLevel: 'silent' })
const { googleToken } = await import(pathToFileURL(outfile).href)
const results = []
const secrets = Object.entries(env).filter(([key, value]) => /TOKEN|SECRET|PRIVATE_KEY|EMAIL|PROJECT_ID|PROJECT_NUMBER|PROPERTY_ID|TEAM/.test(key) && value?.length > 4).map(([, value]) => value)
const clean = value => secrets.reduce((text, secret) => text.replaceAll(secret, '[redacted]'), String(value)).replace(/[\w.+-]+@[\w.-]+/g, '[email]').slice(0, 600)
async function probe(name, url, token, summarize, body, extraHeaders = {}) {
  try {
    const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...extraHeaders, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
    const raw = await response.text()
    let data
    try { data = JSON.parse(raw) } catch { data = null }
    const result = { name, http: response.status, ...(response.ok ? summarize(data, raw) : { code: data?.error?.status || data?.error?.code || null, message: clean(data?.error?.message || 'Non-JSON error'), reasons: (data?.error?.details || []).filter(d => d.reason).map(d => ({ reason: d.reason, service: d.metadata?.service || null })) }) }
    results.push(result)
    console.log(JSON.stringify(result))
    return response.ok ? data : null
  } catch (error) { const result = { name, error: clean(error.message) }; results.push(result); console.log(JSON.stringify(result)); return null }
}
const project = encodeURIComponent(env.GCP_PROJECT_ID)
const now = new Date()
const start = new Date(now.getTime() - 86_400_000).toISOString()
const monitoring = metric => {
  const url = new URL(`https://monitoring.googleapis.com/v3/projects/${project}/timeSeries`)
  url.search = new URLSearchParams({ filter: `metric.type="${metric}"`, 'interval.startTime': start, 'interval.endTime': now.toISOString(), pageSize: '5' }).toString()
  return url
}
const timeSummary = data => ({ series: data.timeSeries?.length || 0, paginated: !!data.nextPageToken, points: (data.timeSeries || []).flatMap(s => s.points || []).slice(0, 3).map(p => ({ at: p.interval?.endTime, value: p.value })) })
const metricsToken = await googleToken(env)
const metadataToken = await googleToken(env, 'metadata')
await probe('firestore-database', `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)`, metadataToken, data => ({ freeTier: data.freeTier, location: data.locationId, type: data.type, databaseEdition: data.databaseEdition }))
await probe('google-billing-state', `https://cloudbilling.googleapis.com/v1/projects/${project}/billingInfo`, metadataToken, data => ({ billingEnabled: data.billingEnabled }))
for (const metric of ['firestore.googleapis.com/document/read_ops_count', 'firestore.googleapis.com/storage/data_and_index_storage_bytes', 'serviceruntime.googleapis.com/quota/rate/net_usage']) await probe(`monitoring-service-account:${metric}`, monitoring(metric), metricsToken, timeSummary)
const property = encodeURIComponent(env.ANALYTICS_GA4_PROPERTY_ID)
await probe('ga4-property-service-level', `https://analyticsadmin.googleapis.com/v1beta/properties/${property}`, metricsToken, data => ({ serviceLevel: data.serviceLevel, timeZone: data.timeZone }))
await probe('ga4-quotas-snapshot-before', `https://analyticsdata.googleapis.com/v1alpha/properties/${property}/propertyQuotasSnapshot`, metricsToken, data => ({ core: data.corePropertyQuota, realtime: data.realtimePropertyQuota, funnel: data.funnelPropertyQuota }))
for (let i = 0; i < 2; i++) await probe(`ga4-core-request-${i + 1}`, `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, metricsToken, data => ({ quota: data.propertyQuota }), { dateRanges: [{ startDate: 'yesterday', endDate: 'yesterday' }], metrics: [{ name: 'activeUsers' }], returnPropertyQuota: true, limit: '1' })
await probe('ga4-realtime-request', `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runRealtimeReport`, metricsToken, data => ({ quota: data.propertyQuota }), { metrics: [{ name: 'activeUsers' }], returnPropertyQuota: true, limit: '1' })
await probe('ga4-quotas-snapshot-after', `https://analyticsdata.googleapis.com/v1alpha/properties/${property}/propertyQuotasSnapshot`, metricsToken, data => ({ core: data.corePropertyQuota, realtime: data.realtimePropertyQuota }))
const vercelToken = env.ANALYTICS_VERCEL_TOKEN
const team = encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)
await probe('vercel-team', `https://api.vercel.com/v2/teams/${team}`, vercelToken, data => ({ plan: data.billing?.plan, billingPeriod: data.billing?.period || null }))
const focusUrl = new URL('https://api.vercel.com/v1/billing/charges')
focusUrl.search = new URLSearchParams({ teamId: env.ANALYTICS_VERCEL_TEAM_ID, from: new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10) + 'T00:00:00.000Z', to: now.toISOString().slice(0, 10) + 'T00:00:00.000Z' }).toString()
await probe('vercel-focus-30-days', focusUrl, vercelToken, (_data, raw) => ({ rows: raw.trim() ? raw.trim().split('\n').length : 0 }))
// Official documented CLI commands; temporary auth uses the existing token and is removed.
const authDir = fs.mkdtempSync(path.join(directory, 'vercel-auth-'))
try {
  fs.writeFileSync(path.join(authDir, 'auth.json'), JSON.stringify({ token: vercelToken }), { mode: 0o600 })
  for (const args of [['billing', 'usage', '--since', '30d', '--json'], ['metrics', 'schema', 'vercel.function_invocation.count', '--json'], ...['1h', '15m'].map(since => ['metrics', 'vercel.function_invocation.count', '--since', since, '--project', env.ANALYTICS_VERCEL_PROJECT_ID, '--json']), ...['vercel.request.count', 'vercel.request.fdt_total_bytes', 'vercel.function_invocation.function_cpu_time_ms', 'vercel.function_invocation.fot_total_bytes'].map(metric => ['metrics', metric, '--since', '15m', '--project', env.ANALYTICS_VERCEL_PROJECT_ID, '--aggregation', metric.endsWith('.count') ? 'count' : 'sum', '--json'])]) {
    const cli = spawnSync(process.execPath, [path.join(root, 'node_modules/vercel/dist/vc.js'), ...args, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG, '--global-config', authDir], { cwd: root, env: { ...process.env, VERCEL_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', CI: '1' }, windowsHide: true, timeout: 40_000, encoding: 'utf8', maxBuffer: 1_000_000 })
    const result = { name: `vercel-cli:${args.slice(0, 2).join(' ')}`, since: args.includes('--since') ? args[args.indexOf('--since') + 1] : null, exit: cli.status, output: clean((cli.stderr || '') + (cli.stdout || '')) }
    results.push(result); console.log(JSON.stringify(result))
  }
} finally {
  if (path.dirname(authDir) !== directory) throw new Error('Unexpected temporary auth directory')
  fs.rmSync(authDir, { recursive: true, force: true })
}
if (process.argv.includes('--firebase-cli')) {
  const auth = require('firebase-tools/lib/auth')
  const account = auth.getGlobalDefaultAccount()
  if (!account?.tokens?.refresh_token) results.push({ name: 'firebase-cli-session', available: false })
  else {
    // Reuse only the existing CLI's scopes and refresh grant. No new consent or IAM changes.
    const credentials = await auth.getAccessToken(account.tokens.refresh_token, account.tokens.scopes || [])
    const token = credentials.access_token
    secrets.push(token)
    for (const metric of ['firestore.googleapis.com/document/read_ops_count', 'firestore.googleapis.com/storage/data_and_index_storage_bytes']) await probe(`monitoring-firebase-cli:${metric}`, monitoring(metric), token, timeSummary)
    const readMetric = monitoring('firestore.googleapis.com/document/read_ops_count')
    await probe('monitoring-service-account-explicit-own-quota-project', readMetric, metricsToken, timeSummary, undefined, { 'x-goog-user-project': env.GCP_PROJECT_ID })
    await probe('monitoring-user-explicit-own-quota-project', readMetric, token, timeSummary, undefined, { 'x-goog-user-project': env.GCP_PROJECT_ID })
    for (const metric of ['serviceruntime.googleapis.com/quota/rate/net_usage', 'serviceruntime.googleapis.com/quota/allocation/usage', 'serviceruntime.googleapis.com/quota/ratev2/net_usage']) {
      const url = monitoring(metric)
      url.searchParams.set('filter', `metric.type="${metric}" AND resource.type="consumer_quota" AND resource.labels.service="firestore.googleapis.com"`)
      await probe(`firestore-quota-usage:${metric}`, url, token, data => ({ ...timeSummary(data), quotas: (data.timeSeries || []).map(series => ({ quotaMetric: series.metric?.labels?.quota_metric, limitName: series.metric?.labels?.limit_name })) }))
    }
    await probe('monitoring-service-state', `https://serviceusage.googleapis.com/v1/projects/${env.GCP_PROJECT_NUMBER}/services/monitoring.googleapis.com`, token, data => ({ state: data.state }))
    await probe('firestore-service-quotas', `https://serviceusage.googleapis.com/v1beta1/projects/${env.GCP_PROJECT_NUMBER}/services/firestore.googleapis.com/consumerQuotaMetrics?view=FULL&pageSize=100`, token, data => ({ metrics: (data.metrics || []).map(m => ({ metric: m.metric, displayName: m.displayName, limits: (m.consumerQuotaLimits || []).map(l => ({ unit: l.unit, buckets: (l.quotaBuckets || []).map(b => ({ defaultLimit: b.defaultLimit, effectiveLimit: b.effectiveLimit })) })) })), paginated: !!data.nextPageToken }))
  }
}
fs.writeFileSync(path.join(directory, 'results.json'), JSON.stringify({ checkedAt: new Date().toISOString(), readOnly: true, results }, null, 2))
console.log('Sanitized evidence saved to .tmp/analytics-usage-probe/results.json')
