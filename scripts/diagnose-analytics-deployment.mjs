// Read-only control-plane checks. This does NOT simulate a production OIDC token.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'

if (!process.argv.includes('--live')) throw new Error('Explicit --live required')
const root = path.resolve(import.meta.dirname, '..')
const env = {}
for (const file of ['.env', '.env.local']) if (fs.existsSync(path.join(root, file))) Object.assign(env, parseEnv(fs.readFileSync(path.join(root, file), 'utf8')))
Object.assign(env, process.env)
const require = createRequire(import.meta.url)
const cliRequire = createRequire(require.resolve('vercel/package.json'))
const executable = path.join(path.dirname(cliRequire.resolve(`@vercel/vc-native-${process.platform}-${process.arch}/package.json`)), 'bin', process.platform === 'win32' ? 'vercel.exe' : 'vercel')
const results = { checkedAt: new Date().toISOString(), remoteWrites: false }
async function query(url, token, body) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })
  return { status: response.status, data: await response.json().catch(() => null) }
}
try {
  const suffix = `teamId=${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)}`
  const deployments = await query(`https://api.vercel.com/v6/deployments?projectId=${encodeURIComponent(env.ANALYTICS_VERCEL_PROJECT_ID)}&target=production&limit=1&${suffix}`, env.ANALYTICS_VERCEL_TOKEN)
  const deployment = deployments.data?.deployments?.[0]
  results.deployment = { http: deployments.status, state: deployment?.readyState, commit: deployment?.meta?.githubCommitSha }
  const temporaryRoot = path.resolve(os.tmpdir())
  const directory = fs.mkdtempSync(path.join(temporaryRoot, 'mc361-vercel-logs-'))
  try {
    const logs = await new Promise(resolve => execFile(executable, ['logs', '--project', env.ANALYTICS_VERCEL_PROJECT_ID, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG, '--token', env.ANALYTICS_VERCEL_TOKEN, '--global-config', directory, '--environment', 'production', '--since', '30m', '--limit', '100', '--query', 'analytics', '--json'], { cwd: directory, windowsHide: true, timeout: 35_000, maxBuffer: 1_000_000, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: directory, CI: '1', VERCEL_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' } }, (error, stdout, stderr) => resolve({ exit: typeof error?.code === 'number' ? error.code : error ? 'process_failed' : 0, stdout, stderr })))
    const code = value => typeof value === 'string' && /^[A-Za-z0-9_.:/-]{1,120}$/.test(value) ? value : undefined
    const events = []
    for (const line of logs.stdout.split('\n')) {
      let entry, message
      try { entry = JSON.parse(line); message = JSON.parse(entry.data?.message || '{}') } catch { continue }
      if (!['analytics.provider_error', 'analytics.cli_error', 'analytics.oidc_rejected', 'analytics.production_diagnostics'].includes(message.event)) continue
      events.push(Object.fromEntries(Object.entries(message).flatMap(([key, value]) => typeof value === 'boolean' || typeof value === 'number' || code(value) ? [[key, value]] : [])))
    }
    let rejection
    try { const parsed = JSON.parse(logs.stderr); rejection = { reason: code(parsed.reason), http: parsed.data?.httpStatus, code: code(parsed.data?.code) } } catch { /* No raw stderr/argv output. */ }
    results.logs = { exit: logs.exit, window: '30m', events, rejection, note: events.length ? undefined : 'Sin eventos de diagnóstico disponibles; no confirma éxito de los proveedores.' }
  } finally {
    if (path.dirname(directory) === temporaryRoot && directory.startsWith(path.join(temporaryRoot, 'mc361-vercel-logs-'))) fs.rmSync(directory, { recursive: true, force: true })
  }
  // Existing user session is used on this workstation solely to inspect IAM.
  const auth = require('firebase-tools/lib/auth')
  const account = auth.getGlobalDefaultAccount()
  if (account?.tokens?.refresh_token) {
    const token = (await auth.getAccessToken(account.tokens.refresh_token, account.tokens.scopes || [])).access_token
    const project = encodeURIComponent(env.GCP_PROJECT_ID)
    const policy = await query(`https://cloudresourcemanager.googleapis.com/v1/projects/${project}:getIamPolicy`, token, { options: { requestedPolicyVersion: 3 } })
    const role = await query(`https://iam.googleapis.com/v1/projects/${project}/roles/MC361AnalyticsSeriesReader`, token)
    const provider = await query(`https://iam.googleapis.com/v1/projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/providers/${env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID}`, token)
    const subject = `principal://iam.googleapis.com/projects/${env.GCP_PROJECT_NUMBER}/locations/global/workloadIdentityPools/${env.GCP_WORKLOAD_IDENTITY_POOL_ID}/subject/owner:${env.ANALYTICS_VERCEL_TEAM_SLUG}:project:${env.ANALYTICS_VERCEL_PROJECT_NAME}:environment:production`
    results.iam = { policyHttp: policy.status, exactProductionBinding: policy.data?.bindings?.some(binding => binding.role === `projects/${env.GCP_PROJECT_ID}/roles/MC361AnalyticsSeriesReader` && binding.members?.includes(subject) && !binding.condition), roleHttp: role.status, permissions: role.data?.includedPermissions, roleDeleted: role.data?.deleted === true, providerHttp: provider.status, providerActive: provider.data?.state === 'ACTIVE', subjectMappingCorrect: provider.data?.attributeMapping?.['google.subject'] === 'assertion.sub' }
  } else results.iam = { note: 'Sin sesión Firebase CLI local; no se inicia sesión ni se solicita una credencial.' }
  const output = path.join(root, '.tmp/analytics-production')
  fs.mkdirSync(output, { recursive: true })
  fs.writeFileSync(path.join(output, 'deployed-diagnosis.json'), JSON.stringify(results, null, 2))
  console.log(JSON.stringify(results, null, 2))
} catch {
  console.error('No se completó el diagnóstico de lectura. No se imprimen credenciales ni errores del proceso con argv.')
  process.exitCode = 1
}
