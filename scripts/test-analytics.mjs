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
    vm.runInNewContext(code, { exports, __MC361_ANALYTICS_DEV__: false, require: name => {
      if (Object.hasOwn(overrides, name)) return overrides[name]
      if (name.startsWith('@/') || name.startsWith('.')) {
        const base = name.startsWith('@/') ? name.slice(2) : path.relative(root, path.resolve(path.dirname(absolute), name))
        return load(base + (fs.existsSync(path.resolve(root, base + '.ts')) ? '.ts' : '.tsx'))
      }
      return require(name)
    }, URL, URLSearchParams, Date, Intl, Error, Buffer, Response, Request, Headers, TextEncoder, TextDecoder, AbortSignal, process: { env: {} }, fetch: () => { throw new Error('Unexpected network call in isolated tests.') }, ...globals }, { filename: absolute })
    return exports
  }
}
// Astro's private env differs from process.env: reproduce the real dev-server
// failure and verify file-location bootstrap plus serialized local CLI renewal.
const localProcess = { env: {}, execPath: 'node-test-only', cwd: () => root }
let localExpiry = Math.floor(Date.now()/1000)+3600, renewals = 0
const renewalCallbacks = []
const localOidc = loader({
  'node:fs/promises': {readFile:async()=> 'fixture.'+Buffer.from(JSON.stringify({exp:localExpiry})).toString('base64url')+'.fixture'},
  'node:child_process': {execFile:(executable,args,options,callback)=>{renewals++;assert.equal(executable,'node-test-only');assert(!args.some(arg=>arg.includes('secret-fixture')));renewalCallbacks.push(callback)}},
}, {process:localProcess})('lib/analytics/server/local-oidc.ts')
localOidc.initializeLocalOidc({DEV:false,VERCEL_OIDC_TOKEN_FILE:'ignored-token-file'})
assert.equal(localProcess.env.VERCEL_OIDC_TOKEN_FILE,undefined)
localOidc.initializeLocalOidc({DEV:true,VERCEL_OIDC_TOKEN_FILE:'local-token-file'})
assert.equal(localProcess.env.VERCEL_OIDC_TOKEN_FILE,'local-token-file')
localOidc.initializeLocalOidc({DEV:true,VERCEL_OIDC_TOKEN_FILE:'another-file'})
assert.equal(localProcess.env.VERCEL_OIDC_TOKEN_FILE,'local-token-file','Existing process configuration takes priority.')
const localEnv={VERCEL_OIDC_TOKEN_FILE:'local-token-file',ANALYTICS_VERCEL_TOKEN:'secret-fixture'}
await localOidc.ensureLocalOidc(localEnv);assert.equal(renewals,0)
localExpiry=1
const renewalOne=localOidc.ensureLocalOidc(localEnv), renewalTwo=localOidc.ensureLocalOidc(localEnv)
await new Promise(resolve=>setTimeout(resolve,0))
assert.equal(renewals,1,'Expired identity must trigger only one official CLI refresh.')
renewalCallbacks.shift()(null)
await Promise.all([renewalOne,renewalTwo])
const renewalFailure=localOidc.ensureLocalOidc(localEnv)
await new Promise(resolve=>setTimeout(resolve,0))
renewalCallbacks.shift()(new Error('private CLI output must not escape'))
await assert.rejects(renewalFailure,/No se pudo renovar/)
await assert.rejects(localOidc.ensureLocalOidc(localEnv),/en espera/)
assert.equal(renewals,2,'A failed renewal must back off rather than spawning repeated CLI calls.')
console.log('PASS: Astro development OIDC bootstrap, production isolation, fresh files, serialized renewal and error backoff.')
// Official WIF client: scopes, trusted endpoints, fresh subject supply, concurrency
// and error redaction. These are isolated fixtures, never sent to any provider.
const oidcEnv = { GCP_PROJECT_ID: 'demo-analytics', GCP_PROJECT_NUMBER: '123456789', GCP_SERVICE_ACCOUNT_EMAIL: 'reader@demo-analytics.iam.gserviceaccount.com', GCP_WORKLOAD_IDENTITY_POOL_ID: 'pool', GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: 'vercel', ANALYTICS_VERCEL_TEAM_SLUG: 'test-team', ANALYTICS_VERCEL_PROJECT_NAME: 'test-project', ANALYTICS_VERCEL_TEAM_ID: 'team_test', ANALYTICS_VERCEL_PROJECT_ID: 'prj_test' }
const claim = { iss: 'https://oidc.vercel.com/test-team', aud: 'https://vercel.com/test-team', owner: 'test-team', project: 'test-project', environment: 'development', sub: 'owner:test-team:project:test-project:environment:development', exp: Math.floor(Date.now()/1000)+3600 }
const jwt = payload => 'fixture.' + Buffer.from(JSON.stringify(payload)).toString('base64url') + '.fixture'
let subject = jwt(claim), supplierCalls = 0, accessCalls = 0
const clients = []
const google = loader({
  '@vercel/oidc': { getVercelOidcToken: async options => { supplierCalls++; assert.equal(options.audience, undefined, 'STS audience must not replace the Vercel token aud.'); return subject } },
  'google-auth-library': { IdentityPoolClient: class {
    constructor(options) { this.options=options; this.transporter={defaults:{}}; clients.push(this) }
    async getAccessToken() { accessCalls++; await this.options.subject_token_supplier.getSubjectToken(); return {token:'temporary-fixture'} }
  } },
})('lib/analytics/server/google.ts')
assert.equal(google.hasGoogle(oidcEnv), true)
assert.equal(google.hasGoogle({ANALYTICS_GOOGLE_PRIVATE_KEY:'obsolete'}), false)
await assert.rejects(google.googleToken({...oidcEnv, VERCEL_ENV:'preview'}), /Preview/)
await assert.rejects(google.googleToken({...oidcEnv, GCP_SERVICE_ACCOUNT_EMAIL:'bad/endpoint'}), /inválidos/)
const simultaneous = await Promise.all([google.googleToken(oidcEnv),google.googleToken(oidcEnv)])
assert.deepEqual(simultaneous,['temporary-fixture','temporary-fixture'])
assert.equal(accessCalls,1, 'Concurrent calls must share one exchange.')
assert.equal(clients.length,1)
assert.equal(clients[0].options.audience,'//iam.googleapis.com/projects/123456789/locations/global/workloadIdentityPools/pool/providers/vercel')
assert.equal(clients[0].options.token_url,'https://sts.googleapis.com/v1/token')
assert(clients[0].options.service_account_impersonation_url.startsWith('https://iamcredentials.googleapis.com/'))
assert(clients[0].scopes.includes('https://www.googleapis.com/auth/analytics.readonly'))
assert(clients[0].scopes.includes('https://www.googleapis.com/auth/monitoring.read'))
await google.googleToken(oidcEnv)
assert.equal(clients.length,1, 'Reuse the official client so its access-token expiration cache remains effective.')
assert.equal(supplierCalls,2, 'A renewed subject must be read from the live source, not captured at client creation.')
await google.googleToken(oidcEnv,'metadata')
assert(clients[1].scopes.includes('https://www.googleapis.com/auth/cloud-billing.readonly'))
await google.googleToken(oidcEnv,'monitoring')
assert.equal(clients[2].options.service_account_impersonation_url, undefined, 'Monitoring must use direct WIF; never exchange a personal Google refresh token or impersonate the reader.')
assert.deepEqual(Array.from(clients[2].scopes), ['https://www.googleapis.com/auth/monitoring.read'])
for (const patch of [{environment:'preview'}, {iss:'https://invalid.test'}, {aud:'//iam.googleapis.com/wrong'}, {owner:'another-team'}, {project:'another-project'}, {exp:1}]) {
  subject=jwt({...claim,...patch})
  await assert.rejects(google.googleToken(oidcEnv), /Identidad OIDC inválida/)
}
const brokenGoogle=loader({
 '@vercel/oidc': {getVercelOidcToken:async()=>jwt(claim)},
 'google-auth-library': {IdentityPoolClient:class {transporter={defaults:{}}; async getAccessToken(){const error=new Error('SECRET-assertion-credentials');error.response={status:403,data:{token:'SECRET'}};throw error}}},
})('lib/analytics/server/google.ts')
await assert.rejects(brokenGoogle.googleToken(oidcEnv),error=>error.message.includes('HTTP 403')&&!error.message.includes('SECRET'))
const billingGoogle=loader({}, {fetch:async()=>Response.json({error:{message:'This API method requires billing to be enabled. Sensitive project details'}},{status:403})})('lib/analytics/server/google.ts')
await assert.rejects(billingGoogle.fetchJSON('https://monitoring.googleapis.com/v3/projects/demo/timeSeries'), error => /HTTP 403.*exige facturación/.test(error.message) && !error.message.includes('Sensitive'))
assert.throws(()=>google.validateOidcClaims(jwt(claim),{...oidcEnv,VERCEL_ENV:'production'}),/Identidad OIDC/,'Production must reject a development identity even when the pool accepts development.')
const failures=loader()('lib/analytics/server/diagnostics.ts')
const sanitized=failures.googleFailure('monitoring.googleapis.com',403,{error:{status:'PERMISSION_DENIED',message:'PRIVATE TOKEN EMAIL',details:[{reason:'IAM_PERMISSION_DENIED',metadata:{permission:'monitoring.timeSeries.list',secret:'PRIVATE'}}]}})
assert.equal(sanitized.reason,'IAM_PERMISSION_DENIED');assert.equal(sanitized.permission,'monitoring.timeSeries.list');assert(!JSON.stringify(sanitized).includes('PRIVATE'))
const cliDenied=failures.cliFailure({code:2,message:'token-SECRET'},JSON.stringify({reason:'payment_required',message:'token-SECRET',data:{httpStatus:402,code:'payment_required'}}))
assert.equal(cliDenied.http,402);assert.equal(cliDenied.reason,'payment_required');assert(!JSON.stringify(cliDenied).includes('SECRET'))
assert.equal(failures.cliFailure({code:'ENOENT'},'SECRET').exit,'ENOENT')
console.log('PASS: OIDC/STS scopes, trusted configuration, Preview exclusion, rotating subject supplier, exchange deduplication and safe errors.')
const load = loader()
// QuotaStatus.consumed is a charge for ONE request. Capacity cannot be inferred
// from consumed + remaining after previous calls have reduced the same bucket.
const quotaModule = load('lib/analytics/server/ga4-quota.ts')
const quotaFixture = { tokensPerDay: { consumed: 1, remaining: 199932 }, tokensPerHour: { consumed: 1, remaining: 39995 }, tokensPerProjectPerHour: { consumed: 1, remaining: 13998 } }
const unknownQuota = quotaModule.quotaResources(quotaFixture, 'core')
assert.equal(unknownQuota[0].used, null)
assert.equal(unknownQuota[0].limit, null)
assert.equal(unknownQuota[0].remaining, 199932)
assert.equal(unknownQuota[0].requestConsumed, 1)
const standardQuota = quotaModule.quotaResources(quotaFixture, 'core', 'GOOGLE_ANALYTICS_STANDARD')
assert.equal(standardQuota[0].limit, 200000)
assert.equal(standardQuota[0].limitOrigin, 'documented')
assert.equal(standardQuota[0].used, 68, 'Cumulative day usage must be verified capacity minus balance, not the request charge.')
assert.equal(standardQuota[1].used, 5)
assert.equal(standardQuota[2].used, 2, 'Project/hour is distinct from property/hour.')
assert.equal(quotaModule.quotaResources({ tokensPerDay: { remaining: 1995000 } }, 'realtime', 'GOOGLE_ANALYTICS_360')[0].used, 5000)
assert.equal(quotaModule.quotaResources({ tokensPerDay: {} }, 'core', 'GOOGLE_ANALYTICS_STANDARD')[0].used, 200000, 'An explicit zero protobuf bucket is exhausted.')
assert.equal(quotaModule.quotaResources({}, 'core').length, 0, 'An absent bucket is unknown.')
for (const status of [{ remaining: -1 }, { remaining: '1' }, { remaining: null }, { remaining: 1, consumed: -1 }]) assert.equal(quotaModule.quotaResources({ tokensPerDay: status }, 'core').length, 0)
assert.equal(quotaModule.quotaResources({ tokensPerDay: { remaining: 200001 } }, 'core', 'GOOGLE_ANALYTICS_STANDARD')[0].used, null, 'Unexpected capacities cannot create negative usage.')
let quotaMetadata = false, quotaSnapshotFails = false
const quotaAdapter = loader({ './google': { hasGoogle: () => true, googleToken: async () => 'fixture', fetchJSON: async url => {
  if (String(url).includes('analyticsadmin')) { if (!quotaMetadata) throw new Error('HTTP 403'); return { serviceLevel: 'GOOGLE_ANALYTICS_STANDARD' } }
  if (quotaSnapshotFails) throw new Error('HTTP 429')
  return { corePropertyQuota: quotaFixture, realtimePropertyQuota: { tokensPerDay: { consumed: 25, remaining: 195014 } } }
} } })('lib/analytics/server/ga4-quota.ts')
const quotaEnv = { ANALYTICS_GA4_PROPERTY_ID: '123' }
const liveBalances = await quotaAdapter.loadGa4Quota(quotaEnv, null)
assert.equal(liveBalances.plan, null)
assert.equal(liveBalances.resources.find(r => r.quotaCategory === 'realtime').remaining, 195014)
assert(liveBalances.resources.every(r => r.used === null))
quotaMetadata = true
const verifiedQuota = await quotaAdapter.loadGa4Quota(quotaEnv, null)
assert.equal(verifiedQuota.plan, 'Estándar')
assert.equal(verifiedQuota.resources.find(r => r.quotaCategory === 'realtime').used, 4986)
assert.equal(verifiedQuota.resources.find(r => r.quotaCategory === 'core').used, 68, 'Core and Realtime never share a counter.')
quotaSnapshotFails = true
const quotaFallback = await quotaAdapter.loadGa4Quota(quotaEnv, { apiQuota: unknownQuota, syncedAt: '2026-11-30T12:00:00Z' })
assert(quotaFallback.resources.every(r => r.quotaCategory === 'core'))
assert.equal(quotaFallback.syncedAt, '2026-11-30T12:00:00Z')
console.log('PASS: GA4 per-request charges, independent Core/Realtime/project quotas, official snapshot, verified capacity, protobuf zeros, unknown tier and safe fallback.')
const recentVercel = load('lib/analytics/server/vercel-metrics.ts')
const vercelRecentFixture = { query: { scope: { projectIds: ['prj-test'] }, timeRange: { start: '2026-12-01T00:21:52Z', end: '2026-12-01T00:36:53Z' } }, summary: [{ invocations: 74, cpuMs: 9951.666666666668, originBytes: 1155011 }], meta: { outputs: { invocations: { metric: 'vercel.function_invocation.count', aggregation: 'count', unit: 'count' }, cpuMs: { metric: 'vercel.function_invocation.function_cpu_time_ms', aggregation: 'sum', unit: 'milliseconds' }, originBytes: { metric: 'vercel.function_invocation.fot_total_bytes', aggregation: 'sum', unit: 'bytes' } } } }
const recentResources = recentVercel.recentVercelMetrics(vercelRecentFixture, '2026-12-01T00:37:00Z', 'prj-test')
assert.equal(recentResources.length, 3)
assert.equal(recentResources[0].used, 74)
assert.equal(recentResources[1].used, 9951.666666666668 / 3600000)
assert(recentResources.every(r => r.period === 'report' && r.limit === null && r.id.startsWith('recent_')), 'Recent telemetry must never acquire monthly team quota percentages.')
assert.throws(() => recentVercel.recentVercelMetrics(vercelRecentFixture, undefined, 'prj-other'), /ámbito/)
assert.throws(() => recentVercel.recentVercelMetrics({ ...vercelRecentFixture, summary: [] }), /total verificable/)
assert.throws(() => recentVercel.recentVercelMetrics({ ...vercelRecentFixture, summary: [{ invocations: -1 }] }), /no válida/)
assert.throws(() => recentVercel.recentVercelMetrics({ ...vercelRecentFixture, meta: { outputs: {} } }), /unidad/)
assert.equal(recentVercel.recentVercelMetrics({ ...vercelRecentFixture, summary: [{ invocations: 0 }] })[0].used, 0, 'An explicit telemetry zero is valid; missing values are not zeros.')
const recentRequestFixture = { query: { metric: 'vercel.request.count', aggregation: 'count', groupBy: [], startTime: '2026-12-01T00:21:00Z', endTime: '2026-12-01T00:37:00Z' }, summary: [{ vercel_request_count_count: 102 }] }
assert.equal(recentVercel.recentVercelRequests(recentRequestFixture)[0].used, 102)
assert.throws(() => recentVercel.recentVercelRequests({ ...recentRequestFixture, query: { ...recentRequestFixture.query, aggregation: 'sum' } }), /agregado/)
console.log('PASS: Vercel recent telemetry, verified project/metric/units, CPU conversion, explicit zeros and no monthly extrapolation.')
let runtimeCalls = 0, runtimeCleanups = 0, runtimeFailure = false
const runtime = loader({
  'node:fs/promises': { mkdtemp: async prefix => prefix + 'isolated-test', rm: async () => { runtimeCleanups++ } },
  'node:child_process': { execFile: (binary, args, options, callback) => {
    runtimeCalls++
    assert(binary.endsWith('vercel'))
    assert(args.includes('--token') && args.includes('--global-config'))
    assert.equal(options.env.GCP_PRIVATE_KEY, undefined, 'Do not forward Google or other credentials into the metrics process.')
    assert.equal(options.env.VERCEL_OIDC_TOKEN, undefined)
    assert.equal(options.cwd, args[args.indexOf('--global-config') + 1], 'Use an isolated working/config directory rather than a personal CLI session.')
    assert(!args.includes('login') && !args.includes('buy'))
    if (runtimeFailure) return callback(new Error('SECRET-api-token in child error argv'), '', 'SECRET-API-token')
    callback(null, JSON.stringify(args.includes('--data') ? vercelRecentFixture : recentRequestFixture), '')
  } },
}, { process: { env: { PATH: 'test', GCP_PRIVATE_KEY: 'SECRET', VERCEL_OIDC_TOKEN: 'SECRET' }, platform: 'linux' } })('lib/analytics/server/vercel-runtime.ts')
const runtimeEnv = { ANALYTICS_VERCEL_TOKEN: 'fixture-secret', ANALYTICS_VERCEL_PROJECT_ID: 'prj-test', ANALYTICS_VERCEL_TEAM_SLUG: 'test-team' }
assert.equal((await runtime.runtimeVercelUsage(runtimeEnv)).resources.length, 4)
assert.equal(runtimeCalls, 2)
assert.equal(runtimeCleanups, 1)
runtimeFailure = true
await assert.rejects(runtime.runtimeVercelUsage(runtimeEnv), error => !error.message.includes('SECRET') && !error.message.includes('fixture-secret'))
assert.equal(runtimeCleanups, 2, 'Temporary directories are removed even on failure.')
const missingBinary=loader({
 'node:fs/promises':{stat:async()=>{throw new Error('missing')}},
 'node:child_process':{execFile:()=>{throw new Error('Must not spawn a missing binary')}},
},{process:{env:{},platform:'linux',arch:'x64'}})('lib/analytics/server/vercel-runtime.ts')
assert.equal((await missingBinary.runtimeVercelStatus()).executable,false)
const binaryStatus=loader({
 'node:fs/promises':{stat:async()=>({isFile:()=>true}),access:async()=>{},mkdtemp:async prefix=>prefix+'version-test',rm:async()=>{}},
 'node:child_process':{execFile:(binary,args,options,callback)=>{assert(args.includes('--version'));assert(!args.includes('--token'));assert.equal(options.env.VERCEL_OIDC_TOKEN,undefined);callback(null,'Vercel CLI 68.0.0','')}},
},{process:{env:{},platform:'linux',arch:'x64'}})('lib/analytics/server/vercel-runtime.ts')
assert.equal((await binaryStatus.runtimeVercelStatus()).version,'68.0.0')
console.log('PASS: production Vercel CLI uses only the configured API token, fixed read commands, isolated configuration, filtered environment, redacted errors and guaranteed cleanup.')
// Realtime is a separate GA4 schema, with independent totals and no Firestore I/O.
let realtimeMode = 'ok', realtimeCalls = 0, realtimeClock = Date.now()
const realtimeProvider = loader({ './google': {
  googleConfigKeys: ['GCP_PROJECT_ID'], googleToken: async () => 'fixture-only',
  fetchJSON: async (url, init) => {
    realtimeCalls++
    assert(String(url).endsWith(':runRealtimeReport'))
    const query = JSON.parse(init.body)
    assert.deepEqual(query.minuteRanges, [{startMinutesAgo:29,endMinutesAgo:0}])
    assert(!JSON.stringify(query).includes('pagePath') && !JSON.stringify(query).includes('customEvent:'))
    if (realtimeMode === 'failed' || realtimeMode === 'partial' && !query.dimensions.length) throw new Error('provider failed')
    if (realtimeMode === 'empty') return {kind:'analyticsData#runRealtimeReport',propertyQuota:{}}
    if (realtimeMode === 'malformed') return {}
    const totals = !query.dimensions.length
    return {metricHeaders:query.metrics.map(metric=>({name:metric.name})), rows:totals ? [{metricValues:[{value:'11'},{value:'15'},{value:'20'}]}] : [{dimensionValues:[{value:'test-title'}],metricValues:[{value:'7'}]}]}
  },
} }, {Date: class extends Date {static now(){return realtimeClock}}})('lib/analytics/server/realtime.ts')
const realtimeEnv = {GCP_PROJECT_ID:'demo-analytics',ANALYTICS_GA4_PROPERTY_ID:'123'}
const currentRealtime = await realtimeProvider.loadRealtime(realtimeEnv)
assert.equal(currentRealtime.activeUsers,11, 'Distinct users must come from the total, not a sum by page.')
assert.equal(currentRealtime.pages[0].value,7)
assert.equal(currentRealtime.byMinute.length,30)
assert.equal(currentRealtime.countries[0].value,7)
realtimeMode='partial'
assert.equal((await realtimeProvider.loadRealtime(realtimeEnv)).activeUsers,null)
realtimeMode='empty'
assert.equal((await realtimeProvider.loadRealtime(realtimeEnv)).activeUsers,0, 'A successful GA4 empty envelope is an observed zero.')
realtimeMode='malformed'
await assert.rejects(realtimeProvider.loadRealtime(realtimeEnv),/No se pudo/)
realtimeMode='ok';realtimeCalls=0
await Promise.all([realtimeProvider.cachedRealtime(realtimeEnv),realtimeProvider.cachedRealtime(realtimeEnv)])
assert.equal(realtimeCalls,5, 'Concurrent refreshes share five GA4 requests, without Firestore writes.')
await realtimeProvider.cachedRealtime(realtimeEnv);assert.equal(realtimeCalls,5)
realtimeClock+=60001;realtimeMode='failed'
const outdatedRealtime = await realtimeProvider.cachedRealtime(realtimeEnv)
assert.equal(outdatedRealtime.stale,true)
assert.equal(outdatedRealtime.data.activeUsers,11)
await realtimeProvider.cachedRealtime(realtimeEnv);assert.equal(realtimeCalls,10, 'Failed refresh has a short backoff.')
assert.equal(Date.parse(outdatedRealtime.nextSyncAt)-realtimeClock,10000)
realtimeClock+=10001;realtimeMode='ok'
assert.equal((await realtimeProvider.cachedRealtime(realtimeEnv)).stale,false)
assert.equal(realtimeCalls,15,'Retry succeeds after an error without waiting for the successful-report cache TTL.')
const realtimeAPI = loader({ '@/lib/analytics/server/google': {hasGoogle:()=>false} })('src/pages/api/analytics-realtime.ts')
assert.equal((await realtimeAPI.GET({locals:{session:{role:'editor'}}})).status,403)
assert.equal((await realtimeAPI.GET({locals:{}})).status,403)
assert.equal((await (await realtimeAPI.GET({locals:{session:{role:'admin'}}})).json()).data,null)
const diagnosticAPI=loader({'@/lib/analytics/server/production-diagnostics':{productionDiagnostics:async()=>{throw new Error('Unexpected diagnostic call')}}})('src/pages/api/analytics-diagnostics.ts')
for(const session of [undefined,{role:'editor'}]) assert.equal((await diagnosticAPI.GET({locals:{session}})).status,403)
let monitoringChecks=0
const productionChecks=loader({
 './google':{googleIdentityStatus:async()=>({environment:'production',expectedSubjectMatches:true}),googleToken:async(_env,purpose)=>{assert.equal(purpose,'monitoring');return 'short-lived-fixture'}},
 './firestore-metrics':{monitoring:async()=>{monitoringChecks++;throw new Error('Diagnóstico: HTTP 403 PERMISSION_DENIED / IAM_PERMISSION_DENIED.')}},
 './firebase-metadata':{firestoreStorage:async()=>({used:null,observedAt:'2026-11-30T00:00:00Z'})},
 './vercel-runtime':{runtimeVercelStatus:async()=>({platform:'linux',exists:false,executable:false,version:null}),runtimeVercelUsage:async()=>{throw new Error('Missing binary must not run metrics')}},
},{process:{env:{VERCEL_ENV:'production'},version:'v22.fixture'}})('lib/analytics/server/production-diagnostics.ts')
await assert.rejects(productionChecks.productionDiagnostics({VERCEL_ENV:'preview'}),/producción/)
const [diagnosed,duplicateDiagnosis]=await Promise.all([productionChecks.productionDiagnostics({VERCEL_ENV:'production'}),productionChecks.productionDiagnostics({VERCEL_ENV:'production'})])
assert.equal(monitoringChecks,2,'Concurrent diagnostics share the two fixed Monitoring queries.')
assert.equal(diagnosed,duplicateDiagnosis)
assert.equal(diagnosed.google.result.quota.ok,false)
assert(diagnosed.google.result.quota.error.includes('HTTP 403'))
assert.equal(diagnosed.vercel.result.metrics.ok,false)
assert(!JSON.stringify(diagnosed).includes('short-lived-fixture'))
await productionChecks.productionDiagnostics({VERCEL_ENV:'production'});assert.equal(monitoringChecks,2,'Warm diagnostics are cached for one minute.')
console.log('PASS: GA4 realtime schema, independent totals, partial failures, honest empty envelopes, in-memory cache/backoff and admin-only route.')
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
const catalog = load('lib/analytics/catalog.ts')
const scenario = load('lib/analytics/scenario.ts')
const defaults = catalog.presentedServices([], {contracts:[],imports:[]})
assert.equal(defaults.length,4)
assert(defaults.every(service=>catalog.planFor(service,{contracts:[],imports:[]}).cost===0),'The administrator confirmed all four current subscriptions are free.')
assert(defaults.flatMap(service=>service.resources).every(resource=>resource.used===null),'Documented quotas must never manufacture usage.')
const paidDetected={...defaults[1],plan:'Plus',detectedPlan:'Plus',connection:'connected'}
assert.equal(catalog.planFor(paidDetected,{contracts:[],imports:[]}).cost,null,'A detected paid plan must not inherit the previous free cost.')
const registered={...contract,provider:'cloudinary',plan:'Plus',monthlyCost:99,limits:[{resource:'credits',limit:225,period:'rolling30'}]}
const freeApi={...defaults[1],plan:'Free',detectedPlan:'Free',connection:'connected',resources:[{...resource,id:'credits',used:4,limit:25,period:'rolling30',limitOrigin:'api'}]}
const mismatchSettings={contracts:[registered],imports:[]}
assert.equal(catalog.planFor(freeApi,mismatchSettings).cost,0)
assert.equal(catalog.planFor(freeApi,mismatchSettings).mismatch,true)
assert.equal(catalog.presentedServices([freeApi],mismatchSettings)[1].resources[0].limit,25,'Detected API quotas outrank recorded plan alternatives.')
assert.equal(validation.validateSettings({contracts:catalog.PROVIDERS.map(provider=>({...contract,provider})),imports:[]}).contracts.length,4)
const hypInput={rate:2,fixedDaily:10,initial:100,resetDay:null}
assert.equal(scenario.hypothetical({...resource,limit:1000},100,0,7,hypInput).total,1470)
assert.equal(scenario.hypothetical({...resource,period:'stock',limit:1000},100,0,7,hypInput).peakQuota,1570)
assert.equal(scenario.hypothetical({...resource,period:'month'},1,0,30,hypInput),null,'Unknown monthly renewal must not be invented.')
const month=scenario.hypothetical({...resource,period:'month',limit:100},1,0,4,{rate:2,fixedDaily:0,initial:99,resetDay:31},'2026-02-27')
assert.deepEqual(Array.from(month.rows,row=>row.value),[101,2,4,6],'Renewal day 31 clamps to the last day of February.')
assert.equal(scenario.hypotheticalCapacity({...resource,limit:1000},0,30,{rate:2,fixedDaily:0,initial:0,resetDay:null}),499)
assert.equal(scenario.hypothetical({...resource,period:'rolling30',limit:1000},10,0,60,{rate:2,fixedDaily:0,initial:0,resetDay:null}).peakQuota,600)
console.log('PASS: four confirmed free plans, unknown paid costs, API/contract quota precedence and explicit daily/rolling/monthly/stock hypotheses.')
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
const changed = await cacheModule.cached(fakeStore, 'traffic-custom', 'two', async () => ({ count: 99 }))
assert.equal(changed.data.count, 99, 'Changing range key must not be blocked by the 15-minute cooldown.')
const cooldownBlocked = await cacheModule.cached(fakeStore, 'traffic-custom', 'two', async () => ({ count: 100 }), 900000, 'default', { forceRefresh: true, refreshCooldownMs: 60000 })
assert.equal(cooldownBlocked.data.count, 99, 'Manual refresh within 60s cooldown must reuse cached data.')
const doc = docs.get('traffic-custom'); doc.value.retryAt = '2000-01-01'; doc.value.key = 'one'; doc.value.data = { count: 42 };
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
const scopedProviders = loader({ './google': { hasGoogle: () => false, fetchJSON: async url => {
  if (String(url).includes('/deployments')) return { deployments: [{ state: 'READY' }] }
  throw new Error('HTTP 403')
} }, './vercel-billing': { loadVercelBilling: async () => ({ resources: [], matched: 0, excludedRows: 0 }) } })('lib/analytics/server/providers.ts')
const scopedVercel = (await scopedProviders.loadServices({ ANALYTICS_VERCEL_TOKEN: 'test', ANALYTICS_VERCEL_PROJECT_ID: 'test-project', ANALYTICS_VERCEL_TEAM_ID: 'test-team' }, null)).find(service => service.id === 'vercel')
assert.equal(scopedVercel.connection, 'connected', 'Missing team permissions must not discard authorized deployment data.')
assert.equal(scopedVercel.plan, null, 'A forbidden plan must remain unknown.')
assert(scopedVercel.availability.includes('READY'))
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[0].observedAt, '2026-11-29', 'A date-only provider observation must not acquire an invented midnight timestamp.')
assert.equal(serviceResults.find(item => item.id === 'cloudinary').resources[0].start, null, 'A rolling-window boundary must not acquire an invented timezone.')
const confirmed = providers.applySettings(serviceResults, { contracts: [contract], imports: [] })
assert.equal(confirmed.find(item => item.id === 'firebase').resources.length, 0, 'A plan is not evidence of measured usage.')

// API rechecks authorization, validates dates, enforces Origin and stale-write protection.
const blockedMonitoring = loader({ './google': { hasGoogle: () => true, googleToken: async () => 'temporary-test-only', fetchJSON: async url => {
  assert(String(url).includes('/projects/demo-analytics/'), 'All Firebase queries must target the configured project.')
  if (String(url).includes('billingInfo')) return {billingEnabled:false}
  if (String(url).includes('firestore.googleapis.com/v1/')) return {freeTier:true,locationId:'test-region'}
  throw new Error('Cloud Monitoring exige facturación habilitada para esta consulta.')
} } })('lib/analytics/server/providers.ts')
const blockedFirebase = (await blockedMonitoring.loadServices({GCP_PROJECT_ID:'demo-analytics'},null)).find(service=>service.id==='firebase')
assert.equal(blockedFirebase.connection,'limited')
assert.equal(blockedFirebase.firebaseInfo.billingEnabled,false)
assert.equal(blockedFirebase.resources.length,4)
assert(blockedFirebase.resources.every(resource=>resource.used===null && resource.limitOrigin==='documented'))
assert.equal(blockedFirebase.resources.find(resource=>resource.id==='read').limit,50000)
assert.equal(blockedFirebase.notes.filter(note=>note.startsWith('Cloud Monitoring exige')).length,1)
let localMetricCalls = 0
const localFirebase = loader({
  './google': { hasGoogle: () => true, googleToken: async () => 'fixture' },
  './firebase-metadata': { firebaseMetadata: async () => ({ info: { freeTier: true, billingEnabled: false, checkedAt: new Date().toISOString() }, notes: [] }), applyFreeAllowance: rows => rows },
  './local-firestore-usage': { localFirestoreUsage: async project => { localMetricCalls++; assert.equal(project, 'demo-analytics'); return { resources: [{ ...resource, used: 2343 }], notes: [], connected: true, syncedAt: new Date().toISOString() } } },
}, { __MC361_ANALYTICS_DEV__: true })('lib/analytics/server/providers.ts')
const localFirebaseResult = (await localFirebase.loadServices({ GCP_PROJECT_ID: 'demo-analytics' }, null)).find(s => s.id === 'firebase')
assert.equal(localMetricCalls, 1)
assert.equal(localFirebaseResult.connection, 'connected')
assert.equal(localFirebaseResult.resources[0].used, 2343)
assert.equal(localFirebaseResult.firebaseInfo.billingEnabled, false, 'Reading local metrics must not change billing.')
let productionPurpose = null, productionCliCalls = 0
const productionFirebase = loader({
  './google': { hasGoogle: () => true, googleToken: async (_env, purpose) => { productionPurpose = purpose; return 'direct-temporary' } },
  './firebase-metadata': { firebaseMetadata: async () => ({ info: { freeTier: true, billingEnabled: false }, notes: [] }), applyFreeAllowance: rows => rows },
  './firestore-metrics': { loadFirestoreUsage: async token => { assert.equal(token, 'direct-temporary'); return { resources: [{ ...resource, used: 3082 }], notes: [], connected: true, syncedAt: new Date().toISOString() } } },
  './local-firestore-usage': { localFirestoreUsage: async () => { productionCliCalls++; throw new Error('No personal CLI in production') } },
})('lib/analytics/server/providers.ts')
const productionResult = (await productionFirebase.loadServices({ VERCEL_ENV: 'production', GCP_PROJECT_ID: 'demo-analytics' }, null)).find(s => s.id === 'firebase')
assert.equal(productionResult.connection, 'connected')
assert.equal(productionPurpose, 'monitoring')
assert.equal(productionCliCalls, 0)
assert(!fs.readFileSync(path.join(root, 'scripts/read-firestore-usage.mjs'), 'utf8').includes('generateAccessToken'), 'The local reader must only reuse existing CLI credentials.')
let quotaAvailable = true, operationsReads = 0
const firestoreMetrics = loader({ './google': { fetchJSON: async input => {
  const url = new URL(input), filter = url.searchParams.get('filter')
  assert(filter.includes('resource.labels.project_id="demo-analytics"'))
  if (filter.includes('storage/data_and_index_storage_bytes')) return { timeSeries: [{ points: [{ interval: { endTime: '2026-11-30T18:00:00Z' }, value: { int64Value: '2065584' } }] }] }
  const quota = filter.includes('quota/rate/net_usage')
  if (filter.includes('delete') || quota && !quotaAvailable) return {}
  if (!quota && filter.includes('read')) operationsReads++
  const value = filter.includes('read') ? quota ? '3082' : '2688' : '88'
  return { timeSeries: [{ points: [{ interval: { startTime: url.searchParams.get('interval.startTime'), endTime: url.searchParams.get('interval.endTime') }, value: { int64Value: value } }] }] }
} } })('lib/analytics/server/firestore-metrics.ts')
const actualQuotaUsage = await firestoreMetrics.loadFirestoreUsage('fixture', 'demo-analytics')
assert.equal(actualQuotaUsage.resources[0].used, 3082)
assert.equal(actualQuotaUsage.resources[0].quotaUsage, true)
assert.equal(operationsReads, 0, 'A smaller operational counter must never replace an available quota counter.')
assert.equal(actualQuotaUsage.resources[2].used, null)
assert.equal(actualQuotaUsage.resources[3].observedAt, '2026-11-30T18:00:00.000Z', 'Storage retains its original sample time, not the request time.')
quotaAvailable = false
const operationalUsage = await firestoreMetrics.loadFirestoreUsage('fixture', 'demo-analytics')
assert.equal(operationalUsage.resources[0].used, 2688)
assert.equal(operationalUsage.resources[0].quotaUsage, false)
assert.equal(model.utilization({ ...operationalUsage.resources[0], limit: 50000 }), null, 'Operational fallback must not become exact quota utilization.')
const forbiddenMetrics = loader({ './google': { fetchJSON: async () => { throw new Error('HTTP 403') } } })('lib/analytics/server/firestore-metrics.ts')
const keptMetrics = await forbiddenMetrics.loadFirestoreUsage('fixture', 'demo-analytics', null, { resources: [{ ...resource, used: 3082 }] })
assert.equal(keptMetrics.connected, false, 'Keeping old usage must never pretend the new production identity passed its permission check.')
assert.equal(keptMetrics.resources[0].used, 3082)
console.log('PASS: Firebase quota counters outrank document operations; partial failures, absent series, original gauge timestamps and operational fallback remain honest.')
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
const metadataResult = await metadata.firebaseMetadata({GCP_PROJECT_ID:'demo-analytics'})
assert.equal(metadataResult.info.freeTier, true)
assert.equal(metadataResult.info.billingEnabled, false)
assert.equal(metadata.applyFreeAllowance([{ ...resource, limit: null }], metadataResult.info)[0].limit, 50000)
assert.equal(metadata.applyFreeAllowance([{ ...resource, limit: null }], { ...metadataResult.info, freeTier: null })[0].limit, null, 'Unknown eligibility cannot acquire a guessed free quota.')
assert.equal((await metadata.firestoreStorage('test', 'demo-analytics')).used, 1000, 'Storage is the latest gauge, never the sum of historical sizes.')

// No visitor tag or request before consent; full GA4 tracking after one-time accept, chapter SPA navigation and workspace exclusion.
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
assert.equal(banner.hidden, true)
assert.equal(storage.get('mc361-analytics-consent-v1'), 'granted')
assert.equal(tagScripts.length, 1)
const events = consentWindow.dataLayer.map(args => Array.from(args))
const consentDefault = events.find(args => args[0] === 'consent' && args[1] === 'default')
assert.equal(consentDefault[2].analytics_storage, 'granted')
assert.equal(consentDefault[2].ad_storage, 'denied')
const pageView = events.find(args => args[0] === 'event')
assert.equal(pageView[2].page_location, 'https://example.invalid/curso/01/test')
assert.equal(pageView[2].page_referrer, 'https://search.invalid')
assert.equal(pageView[2].page_title, 'Public topic')
assert.equal(pageView[2].workspace_audience, 'colaborador')
assert(!JSON.stringify(events).includes('email=private'))
navHandlers.get('astro:page-load')()
assert.equal(consentWindow.dataLayer.filter(args => args[0] === 'event').length, 1, 'Initial load and Astro page-load must not duplicate page_view.')
testLocation.pathname = '/curso/02/axial'
consentDocument.title = 'Capítulo 2: Carga axial'
navHandlers.get('astro:page-load')()
assert.equal(consentWindow.dataLayer.filter(args => args[0] === 'event').length, 2, 'Navigating to another chapter must emit a new page_view.')
assert.equal(consentWindow.dataLayer.filter(args => args[0] === 'event')[1][2].page_title, 'Capítulo 2: Carga axial')
testLocation.pathname = '/workspace-mc361/content/chapters'
navHandlers.get('astro:page-load')()
assert.equal(consentWindow['ga-disable-G-TEST'], true)
testLocation.pathname = '/curso/01/test'
navHandlers.get('astro:page-load')()
assert.equal(consentWindow.dataLayer.filter(args => args[0] === 'event').length, 3, 'Returning from the private workspace must record the new public visit once.')
// Re-binding on a new page after accept must keep the banner hidden.
delete consentRoot.dataset.bound
banner.hidden = false
consent.bindAnalyticsConsent()
assert.equal(banner.hidden, true, 'Accepted consent must stay hidden across the whole site.')
delete consentRoot.dataset.bound
testLocation.hostname = 'localhost'
consent.bindAnalyticsConsent()
assert.equal(consentRoot.hidden, true, 'Local browser QA must never send events to the real GA4 property.')
assert.equal(tagScripts.length, 1)

// Render each module with honest empty states; no live auth, provider, or database.
const React = require('react')
const empty = { data: null, syncedAt: null, nextSyncAt: null, stale: false, note: null }
const response = { revision: 'test', traffic: empty, resources: { ...empty, data: { services: ['firebase', 'cloudinary', 'vercel'].map(id => ({ id, name: id, plan: null, syncedAt: null, connection: 'unconfigured', availability: 'Sin comprobar', resources: [], notes: [] })), history: [] } }, settings: { contracts: [], imports: [] }, configured: { google: false, traffic: false, cloudinary: false, vercel: false } }
const moduleText = ['Medición de tráfico sin configurar', 'Costo mensual base', 'Simulador de capacidad y costos']
for (let tab = 0; tab < 3; tab++) {
  let hook = 0
  const Dashboard = loader({ react: { ...React, useState: initial => { const index = hook++; return React.useState(index === 1 ? response : index === 2 ? tab : initial) } } })('components/analytics-dashboard.tsx').default
  const markup = renderToStaticMarkup(React.createElement(Dashboard))
  assert(markup.includes(moduleText[tab]))
  assert.equal((markup.match(/role="tab"/g) || []).length, 3)
  assert(markup.includes('Configuraci')); assert(!markup.includes('<form class="an-form"')); if(tab===1)assert(markup.includes('0 USD'))
  if (process.argv.includes('--preview')) {
    const cssRoot = path.join(root, '.vercel/output/static/_astro')
    const styles = fs.readdirSync(cssRoot).filter(file => file.endsWith('.css')).map(file => `<link rel="stylesheet" href="/_astro/${file}">`).join('')
    fs.mkdirSync(path.join(root, '.tmp/analytics-preview'), { recursive: true })
    const navigation = ['Tr?fico', 'Recursos', 'Proyecciones'].map((label, index) => `<a href="/${index}.html" style="margin-right:16px">${label}</a>`).join('')
    fs.writeFileSync(path.join(root, `.tmp/analytics-preview/${tab}.html`), `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${styles}<body style="background:#f8f5f4;font-family:Inter,Arial,sans-serif"><header style="padding:12px 24px;background:white;border-bottom:1px solid #eadada;color:#6a2022">MC361 · Revisión visual aislada · Sin conexiones ni datos ficticios<nav>${navigation}</nav></header><main style="max-width:1152px;margin:auto;padding:24px">${markup}</main></body></html>`)
  }
}
console.log('PASS: analytics periods/DST, quota windows, baselines, projections/costs, alerts, validation, cache/CAS, provider and GA4 mapping, FOCUS streaming/project scope, API authorization, consent/privacy and five UI modules.')
if (process.argv.includes('--build')) {
  const staticRoot = path.join(root, '.vercel/output/static')
  assert(!fs.existsSync(path.join(staticRoot, 'workspace-mc361/management/analytics/index.html')), 'The private dashboard must not be prerendered.')
  assert(!fs.existsSync(path.join(staticRoot, 'api/analytics/index.html')))
  assert(!fs.existsSync(path.join(staticRoot, 'api/analytics-realtime/index.html')))
  assert(!fs.existsSync(path.join(staticRoot, 'api/analytics-diagnostics/index.html')))
  assert(!fs.existsSync(path.join(root, '.vercel/output/functions/_render.func/scripts/refresh-analytics-oidc.mjs')), 'Local credential renewal CLI must not be copied into the production function.')
  for (const script of ['read-firestore-usage.mjs', 'read-vercel-usage.mjs']) assert(!fs.existsSync(path.join(root, '.vercel/output/functions/_render.func/scripts', script)), 'Local consumption readers must not ship with production.')
  const functionRoot = path.join(root, '.vercel/output/functions/_render.func')
  assert.equal(JSON.parse(fs.readFileSync(path.join(functionRoot,'.vc-config.json'),'utf8')).runtime,'nodejs22.x','Build with the declared Node 22 toolchain; do not deploy a fallback Node 18 artifact.')
  const executable = process.platform === 'win32' ? 'vercel.exe' : 'vercel'
  assert(fs.existsSync(path.join(functionRoot, '.tmp/analytics-runtime', executable)), 'The official metrics executable must be self-contained in the function package.')
  assert(!fs.existsSync(path.join(staticRoot, '.tmp/analytics-runtime')), 'Never expose the executable or temporary configuration as a public asset.')
  const privateEnv = fs.existsSync(path.join(root, '.env.local')) ? parseEnv(fs.readFileSync(path.join(root, '.env.local'), 'utf8')) : {}
  const secretValues = Object.entries(privateEnv).filter(([key, value]) => /PRIVATE_KEY|SECRET|TOKEN|CLOUDINARY_API_KEY/.test(key) && value.length >= 8).map(([, value]) => value)
  if (privateEnv.VERCEL_OIDC_TOKEN_FILE && fs.existsSync(privateEnv.VERCEL_OIDC_TOKEN_FILE)) secretValues.push(fs.readFileSync(privateEnv.VERCEL_OIDC_TOKEN_FILE, 'utf8').trim())
  for (const file of fs.readdirSync(path.join(staticRoot, '_astro')).filter(file => /\.(js|map)$/.test(file))) {
    const code = fs.readFileSync(path.join(staticRoot, '_astro', file), 'utf8')
    assert(!/CLOUDINARY_API_SECRET|ANALYTICS_GOOGLE_PRIVATE_KEY|sts\.googleapis\.com|iamcredentials\.googleapis\.com|VERCEL_OIDC_TOKEN|google-auth-library/.test(code), `Server credential code leaked into ${file}`)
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
