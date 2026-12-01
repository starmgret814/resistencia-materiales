import { quotaResources } from './ga4-quota'
import { createHash } from 'node:crypto'
import type { Cached, DimensionRow, RealtimeTraffic } from '../types'
import { fetchJSON, googleToken, googleConfigKeys, type AnalyticsEnv } from './google'

const TTL = 60_000
type Entry = { data: RealtimeTraffic | null; retryAt: number; error: string | null; pending?: Promise<void> }
const cache = new Map<string, Entry>()
function value(row: any, index: number) {
  const raw = row?.metricValues?.[index]?.value
  if (typeof raw !== 'string' || !/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error('GA4 devolvió una métrica de tiempo real no válida.')
  return Number(raw)
}
function validateReport(report: any, metricCount: number) {
  // GA4 can omit headers as well as rows in a successful, empty realtime total.
  // Accept only its explicit report kind and quota envelope, never arbitrary {}.
  if (report?.kind === 'analyticsData#runRealtimeReport' && report.propertyQuota && report.metricHeaders === undefined && report.rows === undefined && !report.rowCount) return report
  if (!Array.isArray(report?.metricHeaders) || report.metricHeaders.length !== metricCount || (report.rows !== undefined && !Array.isArray(report.rows))) throw new Error('GA4 devolvió un informe de tiempo real incompleto.')
  return report
}
function rows(report: any): DimensionRow[] {
  return (report.rows || []).map((row: any) => {
    const name = row.dimensionValues?.[0]?.value
    if (typeof name !== 'string') throw new Error('GA4 devolvió una dimensión no válida.')
    return { name, value: value(row, 0) }
  })
}
export async function loadRealtime(env: AnalyticsEnv): Promise<RealtimeTraffic> {
  if (!/^\d+$/.test(env.ANALYTICS_GA4_PROPERTY_ID || '')) throw new Error('Configura la propiedad numérica GA4 para consultar tiempo real.')
  const token = await googleToken(env)
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${env.ANALYTICS_GA4_PROPERTY_ID}:runRealtimeReport`
  let latestQuota: ReturnType<typeof quotaResources> = []
  const query = async (dimensions: string[], metrics: string[], limit = 1) => {
    const report = validateReport(await fetchJSON(endpoint, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ dimensions: dimensions.map(name => ({ name })), metrics: metrics.map(name => ({ name })), minuteRanges: [{ startMinutesAgo: 29, endMinutesAgo: 0 }], limit: String(limit), returnPropertyQuota: true, ...(dimensions.length ? { orderBys: [{ metric: { metricName: metrics[0] }, desc: true }] } : {}) }),
    }), metrics.length)
    latestQuota = quotaResources(report.propertyQuota, 'realtime')
    return report
  }
  const results = await Promise.allSettled([
    query([], ['activeUsers', 'screenPageViews', 'eventCount']).then(report => report.rows?.length ? [value(report.rows[0], 0), value(report.rows[0], 1), value(report.rows[0], 2)] : [0, 0, 0]),
    query(['unifiedScreenName'], ['screenPageViews'], 100).then(rows),
    query(['eventName'], ['eventCount'], 50).then(rows),
    query(['minutesAgo'], ['activeUsers'], 30).then(rows),
    query(['country'], ['activeUsers'], 20).then(rows),
  ])
  if (results.every(result => result.status === 'rejected')) throw new Error('No se pudo consultar tiempo real en GA4. Comprueba acceso, cuota y disponibilidad; no se interpreta como cero.')
  const totals = results[0].status === 'fulfilled' ? results[0].value : null
  const byMinute = results[3].status === 'fulfilled'
    ? (() => {
        const map = new Map(results[3].value.map(r => [Number(r.name), r.value]))
        return Array.from({ length: 30 }, (_, i) => {
          const ago = 29 - i
          return { name: ago === 0 ? 'Ahora' : `-${ago}m`, value: map.get(ago) ?? 0 }
        })
      })()
    : null
  const notes = ['Ventana móvil de 30 minutos de GA4, con retraso de procesamiento; no es presencia instantánea ni un conteo de personas conectadas.', 'Páginas por título (unifiedScreenName), hasta 100; la API en tiempo real no admite pagePath. Eventos por nombre, hasta 50.', 'La dimensión de evento workspace_audience no es compatible con tiempo real; la separación público/colaboradores permanece en los informes históricos.', 'Solo incluye actividad registrada con consentimiento o medición agregada. No sumes usuarios por página o evento para obtener únicos.']
  results.forEach((result, index) => { if (result.status === 'rejected') notes.push(`Sin datos disponibles para ${['los totales', 'las páginas', 'los eventos', 'la actividad por minuto', 'los países'][index]}; falló esa consulta, no significa cero.`) })
  return {
    apiQuota: latestQuota,
    syncedAt: new Date().toISOString(),
    windowMinutes: 30,
    activeUsers: totals?.[0] ?? null,
    views: totals?.[1] ?? null,
    eventCount: totals?.[2] ?? null,
    pages: results[1].status === 'fulfilled' ? results[1].value : null,
    events: results[2].status === 'fulfilled' ? results[2].value : null,
    byMinute,
    countries: results[4].status === 'fulfilled' ? results[4].value : null,
    notes,
  }
}
export async function cachedRealtime(env: AnalyticsEnv): Promise<Cached<RealtimeTraffic>> {
  // In-memory only: no Firestore operations, persisted event history or per-visitor writes.
  // Each warm function may refresh once/minute; this is not a distributed rate limit.
  const key = createHash('sha256').update(JSON.stringify([...googleConfigKeys, 'ANALYTICS_GA4_PROPERTY_ID', 'VERCEL_ENV'].map(name => env[name]))).digest('hex')
  let entry = cache.get(key)
  if (!entry) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value!)
    entry = { data: null, retryAt: 0, error: null }; cache.set(key, entry)
  }
  if (entry.pending) await entry.pending
  else if (entry.retryAt <= Date.now()) {
    const current = entry
    current.pending = (async () => {
      try { current.data = await loadRealtime(env); current.error = null }
      catch { current.error = 'No se pudo actualizar GA4 en tiempo real. Revisa conexión, identidad y cuota; no se interpreta como cero.' }
      finally { current.retryAt = Date.now() + (current.error ? 10_000 : TTL); current.pending = undefined }
    })()
    await current.pending
  }
  return { data: entry.data, syncedAt: entry.data?.syncedAt ?? null, nextSyncAt: new Date(entry.retryAt).toISOString(), stale: !!entry.error && !!entry.data, note: entry.error }
}
