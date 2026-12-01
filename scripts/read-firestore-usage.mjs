// Read Google-owned Firestore metrics with an existing LOCAL Firebase CLI session.
// Never export its token, read Firestore documents, enable APIs or change billing.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
const root = path.resolve(import.meta.dirname, '..')
const project = process.argv[2]
if (!/^[a-z][a-z0-9-]{4,61}[a-z0-9]$/.test(project || '')) throw new Error('Invalid project ID')
const require = createRequire(import.meta.url)
try {
  const auth = require('firebase-tools/lib/auth')
  const account = auth.getGlobalDefaultAccount()
  if (!account?.tokens?.refresh_token) throw new Error('No existing Firebase CLI session')
  const credentials = await auth.getAccessToken(account.tokens.refresh_token, account.tokens.scopes || [])
  if (!credentials.access_token) throw new Error('No CLI access token')
  const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
  const directory = path.join(root, '.tmp/analytics-firestore-reader')
  fs.mkdirSync(directory, { recursive: true })
  const outfile = path.join(directory, 'metrics.mjs')
  await build({ entryPoints: [path.join(root, 'lib/analytics/server/firestore-metrics.ts')], outfile, bundle: true, platform: 'node', format: 'esm', packages: 'external', define: { __MC361_ANALYTICS_DEV__: 'false' }, target: 'node22', logLevel: 'silent' })
  const { loadFirestoreUsage } = await import(pathToFileURL(outfile).href)
  const traffic = process.argv[3] && !process.argv[3].startsWith('--') ? { baseline: JSON.parse(process.argv[3]) } : null
  const result = await loadFirestoreUsage(credentials.access_token, project, traffic)
  if (process.argv.includes('--quota-diagnostics')) {
    result.quotaDiagnostics = []
    for (const quotaMetric of ['read_operations_per_project', 'write_operations_per_project', 'delete_operations_per_project']) {
      const url = new URL(`https://monitoring.googleapis.com/v3/projects/${project}/timeSeries`)
      url.search = new URLSearchParams({ filter: `metric.type="serviceruntime.googleapis.com/quota/rate/net_usage" AND resource.type="consumer_quota" AND resource.labels.service="firestore.googleapis.com" AND metric.labels.quota_metric="firestore.googleapis.com/${quotaMetric}"`, 'interval.startTime': result.resources[0].start, 'interval.endTime': result.resources[0].observedAt, pageSize: '4000' }).toString()
      const response = await fetch(url, { headers: { Authorization: `Bearer ${credentials.access_token}` }, signal: AbortSignal.timeout(12_000) })
      const data = await response.json()
      const points = response.ok ? (data.timeSeries || []).flatMap(series => series.points || []) : []
      const values = points.map(point => Number(point.value?.int64Value ?? point.value?.doubleValue))
      result.quotaDiagnostics.push({ quotaMetric, http: response.status, series: response.ok ? data.timeSeries?.length || 0 : null, paginated: !!data.nextPageToken, used: points.length && !data.nextPageToken && values.every(value => Number.isSafeInteger(value) && value >= 0) ? values.reduce((a, b) => a + b, 0) : null })
    }
  }
  process.stdout.write(JSON.stringify(result))
} catch {
  // Error objects from credential libraries may contain request headers and PII.
  process.stderr.write('No se pudieron leer las métricas con la sesión local existente de Firebase CLI. Revisa su vigencia y los permisos de Monitoring; no se modificó facturación.\n')
  process.exitCode = 1
}
