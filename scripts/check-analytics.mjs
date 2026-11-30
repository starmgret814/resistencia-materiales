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
const required = {
  google: ['ANALYTICS_GOOGLE_CLIENT_EMAIL', 'ANALYTICS_GOOGLE_PRIVATE_KEY'],
  traffic: ['ANALYTICS_GOOGLE_CLIENT_EMAIL', 'ANALYTICS_GOOGLE_PRIVATE_KEY', 'ANALYTICS_GA4_PROPERTY_ID'],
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
  await build({ stdin: { contents: "export { loadServices } from './lib/analytics/server/providers'; export { loadTraffic } from './lib/analytics/server/traffic'; export { googleToken } from './lib/analytics/server/google'; export { defaultRange } from './lib/analytics/model';", resolveDir: root, loader: 'ts' }, outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', target: 'node22', logLevel: 'silent' })
  const { loadServices, loadTraffic, defaultRange, googleToken } = await import(pathToFileURL(outfile))
  if (process.argv.includes('--discover')) console.log(JSON.stringify(await discoverAnalytics(env, googleToken, root), null, 2))
  let traffic = null
  let trafficError = null
  const redact = value => Object.entries(env).filter(([key, secret]) => /PRIVATE_KEY|SECRET|TOKEN/.test(key) && typeof secret === 'string' && secret.length > 5).reduce((message, [, secret]) => message.replaceAll(secret, '[REDACTADO]'), String(value))
  if (required.traffic.every(name => !!env[name])) {
    try { traffic = await loadTraffic(env, defaultRange()) }
    catch (error) { trafficError = redact(error.message) }
  }
  const services = await loadServices(env, traffic)
  const snapshot = { checkedAt: new Date().toISOString(), publication: 'not performed', traffic, trafficError, services }
  fs.writeFileSync(path.join(directory, 'live.json'), JSON.stringify(snapshot, null, 2))
  console.log(JSON.stringify({ checkedAt: snapshot.checkedAt, traffic: traffic ? { source: 'GA4 API', range: traffic.range, summary: traffic.summary, timezone: traffic.timezone } : { status: trafficError || 'missing credentials' }, services: services.map(service => ({ provider: service.id, connection: service.connection, plan: service.plan, resources: service.resources.map(resource => ({ id: resource.id, used: resource.used, limit: resource.limit, unit: resource.unit, period: resource.period, observedAt: resource.observedAt })), notes: service.notes.map(redact) })), privateAggregate: '.tmp/analytics-validation/live.json' }, null, 2))
}
