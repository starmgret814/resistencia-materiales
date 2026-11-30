import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
import { parseEnv } from 'node:util'
const require = createRequire(import.meta.url)
const root = path.resolve(import.meta.dirname, '..')
function loader(overrides = {}, globals = {}) {
  const modules = new Map()
  return function load(file) {
    const absolute = path.resolve(root, file)
    if (modules.has(absolute)) return modules.get(absolute)
    const source = fs.readFileSync(absolute, 'utf8').replaceAll('import.meta.env', '({})')
    const code = ts.transpileModule(source, { fileName: absolute, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
    const exports = {}
    modules.set(absolute, exports)
    vm.runInNewContext(code, { exports, require: name => {
      if (Object.hasOwn(overrides, name)) return overrides[name]
      if (name.startsWith('@/') || name.startsWith('.')) return load((name.startsWith('@/') ? name.slice(2) : path.relative(root, path.resolve(path.dirname(absolute), name))) + '.ts')
      return require(name)
    }, URL, URLSearchParams, Date, Intl, Error, Buffer, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, process: { env: {} }, fetch: () => { throw new Error('Unexpected network call in isolated tests.') }, ...globals }, { filename: absolute })
    return exports
  }
}
const load = loader()
const model = load('lib/analytics/model.ts')
const validation = load('lib/analytics/validation.ts')
const range = { start: '2026-10-01', end: '2026-10-30' }
const traffic = { baseline: { range, timezone: 'America/Lima', visitorDays: 3000, days: 30 }, daily: [] }
const resource = { id: 'read', label: 'Reads', unit: 'ops', used: 200, limit: 1000, period: 'day', start: '2026-11-01T08:00:00Z', end: '2026-11-02T08:00:00Z', observedAt: '2026-11-01T14:00:00Z', origin: 'api', limitOrigin: 'manual', baseline: { amount: 6000, range, timezone: 'America/Lima' } }
assert.equal(model.resourceRate(resource, traffic), 2)
assert.equal(model.resourceRate({ ...resource, period: 'stock' }, traffic), null)
assert.equal(model.resourceRate(resource, { ...traffic, baseline: { ...traffic.baseline, timezone: 'UTC' } }), null)
assert.equal(model.resourceRate(resource, { ...traffic, baseline: { ...traffic.baseline, visitorDays: 0 } }), null)
assert.equal(model.resourceRate(resource, { ...traffic, baseline: { ...traffic.baseline, days: 6 } }), null)
assert.equal(model.capacity(resource, traffic).daily, 500)
assert.equal(model.capacity({ ...resource, limit: null }, traffic), null)
assert.equal(model.capacity({ ...resource, period: 'rolling30', limit: 30000 }, traffic).monthly, 15000)
assert.equal(model.simulate(resource, traffic, 100, 0, 365).total, 73000)
assert.equal(model.simulate(resource, traffic, 100, 0, 365).firstLimitDay, null, 'A daily quota must reset instead of accumulating 365 days.')
assert.equal(model.simulate(resource, traffic, 600, 0, 7).firstLimitDay, 1)
assert.equal(model.simulate({ ...resource, period: 'rolling30', limit: 6500 }, traffic, 100, 0, 365).firstLimitDay, null, 'A rolling window must release old consumption.')
assert.equal(model.simulate(resource, traffic, Infinity, 0, 30), null)
assert.equal(model.simulate(resource, traffic, 100, -100, 30), null)
assert.equal(model.percentChange(50, 0), null)
assert.equal(model.percentChange(150, 100), 50)
assert.equal(model.previousRange({ start: '2026-11-01', end: '2026-11-07' }).end, '2026-10-31')
assert.throws(() => model.validateRange('2026-02-30', '2026-03-01'))
assert.throws(() => model.validateRange('2020-01-01', '2026-01-01'))
assert.equal(model.dailyQuota(new Date('2026-07-01T12:00:00Z')).start, '2026-07-01T07:00:00.000Z')
assert.equal(model.dailyQuota(new Date('2026-12-01T12:00:00Z')).start, '2026-12-01T08:00:00.000Z')
const dst = model.dailyQuota(new Date('2026-11-01T20:00:00Z'))
assert.equal((Date.parse(dst.end) - Date.parse(dst.start)) / 3600000, 25, 'Pacific daily quota must follow the DST transition.')
for (const [pct, threshold] of [[49, null], [50, 50], [75, 75], [90, 90], [100, 100], [120, 100]]) {
  const alerts = model.buildAlerts([{ id: 'firebase', name: 'Firebase', connection: 'connected', resources: [{ ...resource, used: pct * 10 }] }], null, new Date('2026-11-01T16:00:00Z'))
  assert.equal(alerts.length, threshold === null ? 0 : 1)
  if (threshold) assert(alerts[0].title.includes(`${threshold} %`))
}
assert.equal(model.buildAlerts([{ id: 'firebase', name: 'Firebase', resources: [{ ...resource, used: 1000 }] }], null, new Date('2026-11-03')).some(alert => alert.title.includes('umbral')), false, 'Expired quotas must not trigger current utilization alerts.')
const contract = { provider: 'firebase', plan: 'Confirmed plan', confirmedAt: '2026-10-01T00:00:00Z', monthlyCost: 0, currency: 'USD', costNote: 'Official console', limits: [{ resource: 'read', limit: 1000, period: 'day' }], paid: { name: 'Reference tariff', monthlyBase: 20, rates: [{ resource: 'read', included: 5000, perUnit: .01 }] } }
assert.equal(model.paidCost(contract, [{ id: 'firebase', resources: [resource] }], traffic, 100, 0), 30)
assert.equal(model.paidCost({ ...contract, paid: { ...contract.paid, rates: [] } }, [{ id: 'firebase', resources: [resource] }], traffic, 100, 0), null)
const settings = validation.validateSettings({ contracts: [contract], imports: [] })
assert.equal(settings.contracts[0].monthlyCost, 0)
assert.throws(() => validation.validateSettings({ contracts: [{ ...contract, monthlyCost: -1 }], imports: [] }))
assert.throws(() => validation.validateSettings({ contracts: [contract, contract], imports: [] }))
assert.throws(() => validation.validateSettings({ contracts: [], imports: [{ id: 'unknown', resources: [] }] }))
assert.throws(() => validation.validateSettings({ contracts: [], imports: [{ id: 'vercel', observedAt: '2026-11-01', sourceNote: 'Official usage', resources: [{ ...resource, period: 'month', end: '2026-10-01' }] }] }))

// Cache is persisted with compare-and-swap, bounded keys, a distributed lease and failure backoff.
const cacheModule = load('lib/analytics/server/store.ts')
assert.equal(cacheModule.boundedHistory(['x'.repeat(300000), 'y'.repeat(300000)], 60).length, 1, 'History must be bounded by bytes as well as observation count.')
const docs = new Map()
let writes = 0
const fakeStore = { async read(id) { const value = docs.get(id); return value ? structuredClone(value) : { value: null } }, async write(id, value, version) { const current = docs.get(id); if ((version === null && current) || (version && current?.version !== version)) return null; const next = String(++writes); docs.set(id, { value: structuredClone(value), version: next }); return next } }
let externalCalls = 0
const cached = () => cacheModule.cached(fakeStore, 'traffic-custom', 'one', async () => { externalCalls++; return { count: 42 } })
await Promise.all([cached(), cached(), cached()])
assert.equal(externalCalls, 1)
const changed = await cacheModule.cached(fakeStore, 'traffic-custom', 'two', async () => { throw new Error('Should not call within cooldown') })
assert.equal(changed.data, null, 'A cached range must never be labeled as a different range.')
const doc = docs.get('traffic-custom'); doc.value.retryAt = '2000-01-01';
const stale = await cacheModule.cached(fakeStore, 'traffic-custom', 'one', async () => { throw new Error('HTTP 403') })
assert.equal(stale.data.count, 42)
assert.equal(stale.stale, true)
assert(stale.note.includes('403'))
const reconfigured = await cacheModule.cached(fakeStore, 'traffic-custom', 'one', async () => ({ count: 84 }), 3600000, 'changed-credentials')
assert.equal(reconfigured.data.count, 84, 'New credentials must invalidate an unconfigured/error cache without waiting for its TTL.')

// Provider boundaries: mocks are test-only and never become product metrics.
const providers = loader({ './google': { hasGoogle: () => false, fetchJSON: async url => {
  if (String(url).includes('cloudinary')) return { plan: 'Contract plan', last_updated: '2026-11-29', credits: { usage: 18, limit: 25 }, storage: { usage: 100 } }
  throw new Error('Unexpected provider')
} } })('lib/analytics/server/providers.ts')
const serviceResults = await providers.loadServices({ CLOUDINARY_CLOUD_NAME: 'test', CLOUDINARY_API_KEY: 'test', CLOUDINARY_API_SECRET: 'test' }, null)
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[0].limit, 25)
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[1].used, null, 'Absent consumption is unknown, never zero.')
assert.equal(serviceResults.find(item => item.id === 'firebase').connection, 'unconfigured')
assert.equal(serviceResults.find(item => item.id === 'vercel').resources.length, 0)
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[0].observedAt, '2026-11-29', 'A date-only provider observation must not acquire an invented midnight timestamp.')
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[0].start, null, 'A rolling-window boundary must not acquire an invented timezone.')
const confirmed = providers.applySettings(serviceResults, { contracts: [contract], imports: [] })
assert.equal(confirmed.find(item => item.id === 'firebase').resources.length, 0, 'A plan is not evidence of measured usage.')

// API rechecks authorization, validates dates, enforces Origin and stale-write protection.
const apiStore = { value: null }
const api = loader({
  '@/lib/analytics/server/store': { boundedHistory: cacheModule.boundedHistory, AnalyticsStore: class { async read() { return { value: apiStore.value } } async write(id, value) { apiStore.value = value; return 'v1' } }, cached: async () => ({ data: { services: [], history: [] }, syncedAt: null, nextSyncAt: null, stale: false, note: null }) },
  '@/lib/analytics/server/google': { hasGoogle: () => false },
  '@/lib/analytics/server/providers': { applySettings: value => value },
})('src/pages/api/analytics.ts')
const context = (body, origin = 'http://localhost:4321', role = 'admin', revision = createHash('sha256').update(JSON.stringify({ contracts: [], imports: [] })).digest('hex')) => ({ locals: { session: { role } }, request: new Request('http://localhost:4321/api/analytics', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'If-Match': revision }, body: JSON.stringify(body) }), url: new URL('http://localhost:4321/api/analytics'), cookies: { get: () => ({ value: 'test' }) } })
assert.equal((await api.GET({ ...context({}), locals: {} })).status, 403)
assert.equal((await api.POST(context({}, 'https://untrusted.invalid'))).status, 403)
assert.equal((await api.POST(context({}, undefined, 'editor'))).status, 403)
assert.equal((await api.POST(context({ contracts: [], imports: [] }, undefined, undefined, 'old'))).status, 409)
assert.equal((await api.POST(context({ contracts: [], imports: [] }))).status, 200)
assert.equal((await api.POST(context({ contracts: [], imports: [], padding: 'x'.repeat(41000) }))).status, 413)
const { renderToStaticMarkup } = require('react-dom/server')
const ui = loader({ '@/lib/workspace-controls': { workspaceButtonClass: () => '', workspaceInputClass: () => '' } })('components/analytics-dashboard.tsx')
const html = renderToStaticMarkup(require('react').createElement(ui.default))
assert(html.includes('Analítica y recursos'))
assert(!html.includes('1,234'))

const billing = load('lib/analytics/server/vercel-billing.ts')
const charge = { SkuId: 'transfer', ServiceName: 'Transfer', ConsumedQuantity: 10, ConsumedUnit: 'GB', ChargeCategory: 'Usage', BilledCost: 2, EffectiveCost: 1, BillingCurrency: 'USD', Tags: { ProjectId: 'prj-this' } }
const focus = billing.aggregateBilling([charge, { ...charge, Tags: { ProjectId: 'prj-other' }, BilledCost: 999, ConsumedQuantity: 9999 }, { ...charge, Tags: {} }, { ...charge, ChargeCategory: 'Purchase', ConsumedQuantity: null, BilledCost: 5, EffectiveCost: 4 }], 'prj-this', '2026-10-01', '2026-10-31', '2026-11-01')
assert.equal(focus.billing.billed, 7)
assert.equal(focus.billing.effective, 5)
assert.equal(focus.excludedRows, 2)
assert.equal(focus.resources[0].used, 10)
assert.equal(focus.resources[0].period, 'report', 'A report interval is not a contracted rolling quota.')
assert.equal(focus.resources[0].limit, null)
assert.equal(billing.aggregateBilling([{ ...charge, Tags: {} }], 'prj-this', '', '', '').billing, undefined, 'Missing project attribution must not become a zero cost.')
const stream = loader({}, { fetch: async () => new Response(JSON.stringify(charge) + '\n' + JSON.stringify(charge)) })('lib/analytics/server/vercel-billing.ts')
assert.equal((await stream.billingRows({ ANALYTICS_VERCEL_TEAM_ID: 'test' }, '2026-10-01', '2026-10-31')).length, 2)

// Exercise the real GA4 request/response mapper, including direct period totals.
const batchSizes = []
const reportLoader = loader({ './google': { googleToken: async () => 'read-only-test', fetchJSON: async (url, init) => {
  const { requests } = JSON.parse(init.body)
  batchSizes.push(requests.length)
  return { reports: requests.map(request => ({ metadata: { timeZone: 'America/Lima' }, rows: request.dimensions.length ? [{ dimensionValues: request.dimensions.map(dimension => ({ value: dimension.name === 'date' ? '20261101' : 'test' })), metricValues: request.metrics.map(() => ({ value: '2' })) }] : [{ metricValues: request.metrics.map((metric, index) => ({ value: String(index === 0 ? 99 : 10) })) }] })) }
} } })('lib/analytics/server/traffic.ts')
const report = await reportLoader.loadTraffic({ ANALYTICS_GA4_PROPERTY_ID: '1234' }, { start: '2026-11-01', end: '2026-11-07' })
assert.equal(report.summary.visitors, 99, 'Period uniques come from the provider summary, never the sum of daily uniques.')
assert.equal(report.daily.length, 7)
assert.equal(report.daily[0].visitors, 2)
assert.equal(report.baseline.days, 1, 'One observed date must not be represented as a full measured month.')
assert.equal(report.audience, null)
assert(batchSizes.every(size => size <= 5))

const metadata = loader({ './google': { googleToken: async () => 'read-only-metadata', fetchJSON: async url => String(url).includes('billingInfo') ? { billingEnabled: false } : String(url).includes('timeSeries') ? { timeSeries: [{ points: [{ interval: { endTime: '2026-11-29T20:00:00Z' }, value: { int64Value: '1000' } }, { interval: { endTime: '2026-11-29T19:00:00Z' }, value: { int64Value: '2000' } }] }] } : { freeTier: true, locationId: 'test-region' } } })('lib/analytics/server/firebase-metadata.ts')
const metadataResult = await metadata.firebaseMetadata({})
assert.equal(metadataResult.info.freeTier, true)
assert.equal(metadataResult.info.billingEnabled, false)
assert.equal(metadata.applyFreeAllowance([{ ...resource, limit: null }], metadataResult.info)[0].limit, 50000)
assert.equal(metadata.applyFreeAllowance([{ ...resource, limit: null }], { ...metadataResult.info, freeTier: null })[0].limit, null, 'Unknown eligibility cannot acquire a guessed free quota.')
assert.equal((await metadata.firestoreStorage('test')).used, 1000, 'Storage is the latest gauge, never the sum of historical sizes.')

// No visitor tag or request before consent; sanitized URLs after consent and disabled in workspace.
const storage = new Map()
const listeners = new Map()
const banner = { hidden: true }
const tagScripts = []
const navHandlers = new Map()
const cookieWrites = []
const consentRoot = { dataset: { measurementId: 'G-TEST' }, querySelector: selector => selector === '[data-analytics-banner]' ? banner : { addEventListener: (type, callback) => listeners.set(selector, callback) } }
const testLocation = { origin: 'https://example.invalid', hostname: 'example.invalid', pathname: '/curso/01/test', search: '?email=private', hash: '#secret', reload: () => { testLocation.reloaded = true } }
const consentWindow = {}
const consentDocument = { title: 'Public topic', referrer: 'https://search.invalid/private?email=private', querySelector: () => consentRoot, createElement: () => ({ dataset: {} }), head: { append: tag => tagScripts.push(tag) }, addEventListener: (name, callback) => navHandlers.set(name, callback) }
Object.defineProperty(consentDocument, 'cookie', { get: () => '_ga=identifier; workspace_audience=colaborador', set: value => cookieWrites.push(value) })
const consent = loader({}, { document: consentDocument, window: consentWindow, localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) }, location: testLocation })('lib/analytics/consent.ts')
consent.bindAnalyticsConsent()
assert.equal(tagScripts.length, 0)
assert.equal(banner.hidden, false)
listeners.get('[data-analytics-accept]')()
assert.equal(tagScripts.length, 1)
const events = consentWindow.dataLayer.map(args => Array.from(args))
const pageView = events.find(args => args[0] === 'event')
assert.equal(pageView[2].page_location, 'https://example.invalid/curso/01/test')
assert.equal(pageView[2].page_referrer, 'https://search.invalid')
assert.equal(pageView[2].workspace_audience, 'colaborador')
assert(!JSON.stringify(events).includes('email=private'))
testLocation.pathname = '/workspace-mc361/content/chapters'
navHandlers.get('astro:page-load')()
assert.equal(consentWindow['ga-disable-G-TEST'], true)
listeners.get('[data-analytics-reject]')()
assert(cookieWrites.some(cookie => cookie.startsWith('_ga=;')))
assert.equal(testLocation.reloaded, true)
delete consentRoot.dataset.bound
testLocation.hostname = 'localhost'
consent.bindAnalyticsConsent()
assert.equal(consentRoot.hidden, true, 'Local browser QA must never send events to the real GA4 property.')
assert.equal(tagScripts.length, 1)

// Render each module with honest empty states; no live auth, provider, or database.
const React = require('react')
const empty = { data: null, syncedAt: null, nextSyncAt: null, stale: false, note: null }
const response = { revision: 'test', traffic: empty, resources: { ...empty, data: { services: ['firebase', 'cloudinary', 'vercel'].map(id => ({ id, name: id, plan: null, syncedAt: null, connection: 'unconfigured', availability: 'Sin comprobar', resources: [], notes: [] })), history: [] } }, settings: { contracts: [], imports: [] }, configured: { google: false, traffic: false, cloudinary: false, vercel: false } }
const moduleText = ['Costo actual de funcionamiento', 'Conecta GA4', 'Historial de consumo', 'Simulador de crecimiento', 'Sin cuotas verificadas']
for (let tab = 0; tab < 5; tab++) {
  let hook = 0
  const Dashboard = loader({ react: { ...React, useState: initial => { const index = hook++; return React.useState(index === 1 ? response : index === 2 ? tab : initial) } } })('components/analytics-dashboard.tsx').default
  const markup = renderToStaticMarkup(React.createElement(Dashboard))
  assert(markup.includes(moduleText[tab]))
  assert.equal((markup.match(/role="tab"/g) || []).length, 5)
  assert(markup.includes('Conexiones, planes y registros'))
  if (process.argv.includes('--preview')) {
    const cssRoot = path.join(root, '.vercel/output/static/_astro')
    const styles = fs.readdirSync(cssRoot).filter(file => file.endsWith('.css')).map(file => `<link rel="stylesheet" href="/_astro/${file}">`).join('')
    fs.mkdirSync(path.join(root, '.tmp/analytics-preview'), { recursive: true })
    const navigation = ['General', 'Contenido', 'Servicios', 'Proyecciones', 'Alertas'].map((label, index) => `<a href="/${index}.html" style="margin-right:16px">${label}</a>`).join('')
    fs.writeFileSync(path.join(root, `.tmp/analytics-preview/${tab}.html`), `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styles}<body style="background:#f8f5f4;font-family:Inter,Arial,sans-serif"><header style="padding:12px 24px;background:white;border-bottom:1px solid #eadada;color:#6a2022">MC361 · Revisión visual aislada · Sin conexiones ni datos ficticios<nav>${navigation}</nav></header><main style="max-width:1152px;margin:auto;padding:24px">${markup}</main></body></html>`)
  }
}
console.log('PASS: analytics periods/DST, quota windows, baselines, projections/costs, alerts, validation, cache/CAS, provider and GA4 mapping, FOCUS streaming/project scope, API authorization, consent/privacy and five UI modules.')
if (process.argv.includes('--build')) {
  const staticRoot = path.join(root, '.vercel/output/static')
  assert(!fs.existsSync(path.join(staticRoot, 'workspace-mc361/management/analytics/index.html')), 'The private dashboard must not be prerendered.')
  assert(!fs.existsSync(path.join(staticRoot, 'api/analytics/index.html')))
  const privateEnv = fs.existsSync(path.join(root, '.env.local')) ? parseEnv(fs.readFileSync(path.join(root, '.env.local'), 'utf8')) : {}
  const secretValues = Object.entries(privateEnv).filter(([key, value]) => /PRIVATE_KEY|SECRET|TOKEN|CLOUDINARY_API_KEY/.test(key) && value.length >= 8).map(([, value]) => value)
  for (const file of fs.readdirSync(path.join(staticRoot, '_astro')).filter(file => /\.(js|map)$/.test(file))) {
    const code = fs.readFileSync(path.join(staticRoot, '_astro', file), 'utf8')
    assert(!/CLOUDINARY_API_SECRET|ANALYTICS_GOOGLE_PRIVATE_KEY|oauth2\.googleapis\.com\/token/.test(code), `Server credential code leaked into ${file}`)
    assert(!secretValues.some(value => code.includes(value)), `A configured private credential leaked into ${file}`)
  }
  console.log('PASS: private analytics routes stay server-rendered and provider credential code is absent from public JS.')
}
if (process.argv.includes('--preview')) {
  const { createServer } = await import('node:http')
  createServer((request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname
    const file = pathname.startsWith('/_astro/') ? path.join(root, '.vercel/output/static', pathname) : /^\/[0-4]\.html$/.test(pathname) ? path.join(root, '.tmp/analytics-preview', pathname) : null
    if (!file || !fs.existsSync(file)) { response.writeHead(404); response.end(); return }
    response.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8')
    response.end(fs.readFileSync(file))
  }).listen(4455, '127.0.0.1', () => console.log('Analytics isolated visual preview: http://127.0.0.1:4455/0.html'))
}
