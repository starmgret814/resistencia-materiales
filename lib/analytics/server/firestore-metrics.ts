import { dailyQuota, midnight, shiftDate } from '../model'
import type { Resource, Service, Traffic } from '../types'
import { fetchJSON } from './google'
import { firestoreStorage } from './firebase-metadata'
import { safeFailure } from './diagnostics'

export async function monitoring(token: string, project: string, metric: string, start: string, end: string, quota = false) {
  if (Date.parse(start) >= Date.parse(end)) return null
  const alignment = Date.parse(start) % 3_600_000 === 0 && Date.parse(end) % 3_600_000 === 0 ? 3600 : 900
  const url = new URL(`https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(project)}/timeSeries`)
  const filter = quota
    ? `metric.type="serviceruntime.googleapis.com/quota/rate/net_usage" AND resource.type="consumer_quota" AND resource.labels.service="firestore.googleapis.com" AND resource.labels.project_id="${project}" AND metric.labels.quota_metric="firestore.googleapis.com/${metric}_operations_per_project"`
    : `metric.type="firestore.googleapis.com/document/${metric}_ops_count" AND resource.type="firestore.googleapis.com/Database" AND resource.labels.database_id="(default)" AND resource.labels.project_id="${project}"`
  url.search = new URLSearchParams({ filter, 'interval.startTime': start, 'interval.endTime': end, 'aggregation.alignmentPeriod': `${alignment}s`, 'aggregation.perSeriesAligner': 'ALIGN_SUM', 'aggregation.crossSeriesReducer': 'REDUCE_SUM', view: 'FULL', pageSize: '4000' }).toString()
  const data = await fetchJSON(url, { headers: { Authorization: `Bearer ${token}` } })
  if (data.nextPageToken) throw new Error('Monitoring devolvió una serie incompleta; se requiere paginar antes de usarla.')
  const points = (data.timeSeries || []).flatMap((series: any) => series.points || [])
  if (!points.length) return null
  if (points.some((point: any) => Date.parse(point.interval?.startTime) < Date.parse(start) || Date.parse(point.interval?.endTime) > Date.parse(end))) throw new Error('Monitoring devolvió intervalos fuera del rango; no se sumarán cuotas de periodos diferentes.')
  return points.reduce((sum: number, point: any) => {
    const value = Number(point.value?.int64Value ?? point.value?.doubleValue)
    if (!Number.isFinite(value) || value < 0 || !Number.isFinite(Date.parse(point.interval?.startTime)) || !Number.isFinite(Date.parse(point.interval?.endTime))) throw new Error('Monitoring devolvió una observación no válida; no se sustituirá por cero.')
    return sum + value
  }, 0) as number
}

export async function loadFirestoreUsage(token: string, project: string, traffic: Pick<Traffic, 'baseline'> | null = null, previous?: Service) {
  const service = { notes: [] as string[] }
  const now = new Date()
  const period = dailyQuota(now)
  // Closed 15-minute buckets with five minutes of provider-latency margin.
  const cutoff = new Date(Math.floor((now.getTime() - 5 * 60_000) / 900_000) * 900_000).toISOString()
  service.notes.push(`Las operaciones se consultan hasta ${cutoff}; no se presentan los minutos todavía incompletos como consumo definitivo.`)
  const results = await Promise.allSettled(['read', 'write', 'delete'].map(async (metric) => {
    const quotaUsed = await monitoring(token, project, metric, period.start, cutoff, true).catch(error => { service.notes.push(`Contador de cuota ${metric}: ${safeFailure(error)}`); return null })
    const quota = quotaUsed !== null
    const used = quota ? quotaUsed : await monitoring(token, project, metric, period.start, cutoff)
    const resource: Resource = { id: metric, label: ({ read: 'Lecturas de documentos', write: 'Escrituras de documentos', delete: 'Eliminaciones de documentos' } as Record<string, string>)[metric], unit: 'operaciones', used, limit: null, period: 'day', start: period.start, end: period.end, observedAt: cutoff, origin: 'api', limitOrigin: null, quotaUsage: quota, ...(quota ? { quotaMetric: `firestore.googleapis.com/${metric}_operations_per_project` } : {}), sourceNote: quota ? 'Consumo de la cuota diaria gratuita informado por serviceruntime quota/rate/net_usage, agregado desde medianoche del Pacífico hasta la hora de corte. No se sustituye por el conteo menor de operaciones de documentos.' : 'Contador de operaciones de documentos; no se obtuvo el contador de cuota diaria. Puede subestimar el consumo gratuito (por ejemplo, consultas vacías y lecturas de índices). Es una observación operativa, no un saldo exacto de cuota.' }
    if (!quota) service.notes.push(`Sin contador de cuota diaria para ${metric}; se conserva la observación operativa si existe, sin tratarla como consumo exacto.`)
    if (traffic) {
      const base = traffic.baseline
      const old = previous?.resources.find(resource => resource.id === metric)?.baseline
      if (old && previous?.resources.find(resource => resource.id === metric)?.quotaMetric === resource.quotaMetric && old.range.start === base.range.start && old.range.end === base.range.end && old.timezone === base.timezone) resource.baseline = old
      else {
        try {
          const amount = await monitoring(token, project, metric, midnight(base.range.start, base.timezone).toISOString(), midnight(shiftDate(base.range.end, 1), base.timezone).toISOString(), quota)
          if (amount !== null) resource.baseline = { amount, range: base.range, timezone: base.timezone }
        } catch { service.notes.push(`La base histórica de ${metric} no pudo consultarse; se conserva su lectura diaria real.`) }
      }
    }
    return resource
  }))
  const resources = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return [result.value]
    service.notes.push(safeFailure(result.reason))
    service.notes.push(`No se pudo consultar ${['lecturas', 'escrituras', 'eliminaciones'][index]}; las demás mediciones permanecen disponibles.`)
    const old = previous?.resources.find(resource => resource.id === ['read', 'write', 'delete'][index])
    return old ? [old] : [{ id: ['read', 'write', 'delete'][index], label: ['Lecturas de documentos', 'Escrituras de documentos', 'Eliminaciones de documentos'][index], unit: 'operaciones', used: null, limit: null, period: 'day' as const, start: period.start, end: period.end, observedAt: cutoff, origin: 'api' as const, limitOrigin: null }]
  })
  let freshStorage = false
  try {
    const storage = await firestoreStorage(token, project)
    resources.push(storage)
    freshStorage = storage.used !== null
  } catch (error) {
    service.notes.push(safeFailure(error))
    service.notes.push('El almacenamiento no pudo consultarse; no se interpreta como cero.')
    const old = previous?.resources.find(resource => resource.id === 'storage')
    resources.push(old || { id: 'storage', label: 'Datos e índices de Firestore', unit: 'bytes', used: null, limit: null, period: 'stock', start: null, end: null, observedAt: now.toISOString(), origin: 'api', limitOrigin: null })
  }
  return { resources, notes: service.notes, connected: freshStorage || results.some(result => result.status === 'fulfilled' && result.value.used !== null), syncedAt: now.toISOString() }
}
