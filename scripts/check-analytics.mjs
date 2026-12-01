import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { discoverAnalytics } from './analytics-discovery.mjs'

const root = path.resolve(import.meta.dirname, '..')
const env = {}
for (const filename of ['.env', '.env.local']) {
  const file = path.join(root, filename)
  if (fs.existsSync(file)) Object.assign(env, parseEnv(fs.readFileSync(file, 'utf8')))
}
Object.assign(env, process.env)
// The official OIDC helper reads process env / request context, not Astro's env.
// CLI only: never mutate process env per request in the application server.
for (const name of ['VERCEL_OIDC_TOKEN', 'VERCEL_OIDC_TOKEN_FILE']) if (env[name]) process.env[name] = env[name]
const googleKeys = ['GCP_PROJECT_ID', 'GCP_PROJECT_NUMBER', 'GCP_SERVICE_ACCOUNT_EMAIL', 'GCP_WORKLOAD_IDENTITY_POOL_ID', 'GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID', 'ANALYTICS_VERCEL_TEAM_SLUG', 'ANALYTICS_VERCEL_PROJECT_NAME']
const required = {
  google: googleKeys,
  traffic: [...googleKeys, 'ANALYTICS_GA4_PROPERTY_ID'],
  cloudinary: ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'],
  vercel: ['ANALYTICS_VERCEL_TOKEN', 'ANALYTICS_VERCEL_PROJECT_ID'],
}
console.log(JSON.stringify({ credentials: Object.fromEntries(Object.entries(required).map(([provider, names]) => [provider, { configured: names.every(name => !!env[name]), missing: names.filter(name => !env[name]) }])), secretsPrinted: false }, null, 2))
if (process.argv.includes('--live')) {
  const require = createRequire(import.meta.url)
  const astroRequire = createRequire(require.resolve('astro/package.json'))
  const { build } = astroRequire('esbuild')
  const directory = path.join(root, '.tmp/analytics-validation')
  fs.mkdirSync(directory, { recursive: true })
  const outfile = path.join(directory, 'read-only-probe.mjs')
  const localMetrics = process.argv.includes('--local-metrics')
  await build({ stdin: { contents: "export { loadServices } from './lib/analytics/server/providers'; export { loadRealtime } from './lib/analytics/server/realtime'; export { loadTraffic } from './lib/analytics/server/traffic'; export { googleToken } from './lib/analytics/server/google'; export { defaultRange } from './lib/analytics/model';", resolveDir: root, loader: 'ts' }, outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', define: { __MC361_ANALYTICS_DEV__: String(localMetrics), 'import.meta.env': JSON.stringify({ DEV: localMetrics, VERCEL_OIDC_TOKEN_FILE: env.VERCEL_OIDC_TOKEN_FILE }) }, target: 'node22', logLevel: 'silent' })
  const { loadServices, loadTraffic, loadRealtime, defaultRange, googleToken } = await import(pathToFileURL(outfile))
  if (process.argv.includes('--discover')) console.log(JSON.stringify(await discoverAnalytics(env, googleToken, root), null, 2))
  let traffic = null
  let trafficError = null
  const redact = value => Object.entries(env).filter(([key, secret]) => /PRIVATE_KEY|SECRET|TOKEN/.test(key) && typeof secret === 'string' && secret.length > 5).reduce((message, [, secret]) => message.replaceAll(secret, '[REDACTADO]'), String(value))
  if (required.traffic.every(name => !!env[name])) {
    try { traffic = await loadTraffic(env, defaultRange()) }
    catch (error) { trafficError = redact(error.message) }
  }
  let realtime = null, realtimeError = null
  if (required.traffic.every(name => !!env[name])) { try { realtime = await loadRealtime(env) } catch (error) { realtimeError = redact(error.message) } }
  const services = await loadServices(env, traffic)
  const snapshot = { checkedAt: new Date().toISOString(), publication: 'not performed', traffic, trafficError, realtime, realtimeError, services }
  fs.writeFileSync(path.join(directory, 'live.json'), JSON.stringify(snapshot, null, 2))
  console.log(JSON.stringify({ checkedAt: snapshot.checkedAt, traffic: traffic ? { source: 'GA4 API', range: traffic.range, summary: traffic.summary, timezone: traffic.timezone } : { status: trafficError || 'missing credentials' }, realtime: realtime ? { activeUsers: realtime.activeUsers, views: realtime.views, eventCount: realtime.eventCount, pages: realtime.pages, events: realtime.events } : { error: realtimeError }, services: services.map(service => ({ provider: service.id, connection: service.connection, plan: service.plan, resources: service.resources.map(resource => ({ id: resource.id, used: resource.used, limit: resource.limit, unit: resource.unit, period: resource.period, observedAt: resource.observedAt })), notes: service.notes.map(redact) })), privateAggregate: '.tmp/analytics-validation/live.json' }, null, 2))
}
