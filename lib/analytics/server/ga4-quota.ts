import type { Resource, Service, Traffic } from '../types'
import { fetchJSON, googleToken, hasGoogle, type AnalyticsEnv } from './google'

export type QuotaCategory = 'core' | 'realtime'
export type ServiceLevel = 'GOOGLE_ANALYTICS_STANDARD' | 'GOOGLE_ANALYTICS_360'
// Official Data API quotas. Only use these after Admin API confirms serviceLevel.
const limits = {
  GOOGLE_ANALYTICS_STANDARD: [200_000, 40_000, 14_000, 10, 10, 120],
  GOOGLE_ANALYTICS_360: [2_000_000, 400_000, 140_000, 50, 50, 120],
} as const
const buckets = [
  ['tokensPerDay', 'tokens_day', 'Tokens / día', 'tokens'],
  ['tokensPerHour', 'tokens_hour', 'Tokens / hora', 'tokens'],
  ['tokensPerProjectPerHour', 'project_tokens_hour', 'Tokens del proyecto / hora', 'tokens'],
  ['concurrentRequests', 'concurrent', 'Consultas simultáneas', 'consultas'],
  ['serverErrorsPerProjectPerHour', 'server_errors_hour', 'Errores del proyecto / hora', 'errores'],
  ['potentiallyThresholdedRequestsPerHour', 'thresholded_hour', 'Consultas sujetas a umbral / hora', 'consultas'],
] as const

export function quotaResources(quota: any, category: QuotaCategory, level?: ServiceLevel, observedAt = new Date().toISOString()): Resource[] {
  return buckets.flatMap(([metric, id, label, unit], index) => {
    const status = quota?.[metric]
    // Protobuf omits zero-valued scalars; an absent bucket is NOT a zero bucket.
    if (!status || typeof status !== 'object' || Array.isArray(status)) return []
    const remaining = status.remaining === undefined ? 0 : status.remaining
    const requestConsumed = status.consumed === undefined ? 0 : status.consumed
    if (![remaining, requestConsumed].every(value => Number.isSafeInteger(value) && value >= 0)) return []
    const limit = level ? limits[level][index] : null
    // A balance outside the verified published capacity invalidates the derivation.
    const capacity = limit !== null && remaining <= limit ? limit : null
    return [{ id: `ga4_${category}_${id}`, label: `${category === 'core' ? 'Core' : 'Realtime'} · ${label}`, unit, used: capacity === null ? null : capacity - remaining, remaining, requestConsumed, quotaCategory: category, quotaMetric: metric, limit: capacity, limitOrigin: capacity === null ? null : 'documented', period: 'report', start: null, end: null, observedAt, origin: 'api', sourceNote: `Saldo posterior informado por Google: ${remaining}. Cargo de esta solicitud: ${requestConsumed}; no es consumo acumulado.${capacity === null ? ' Consumo acumulado y porcentaje pendientes de verificar el nivel de la propiedad con Analytics Admin API.' : ' Consumo del bucket = límite documentado del nivel verificado menos saldo de la API.'} Core y Realtime son independientes. Sin fecha de reinicio inventada.` } satisfies Resource]
  })
}

export async function loadGa4Quota(env: AnalyticsEnv, traffic: Traffic | null): Promise<Service> {
  const empty: Service = { id: 'ga4', name: 'Google Analytics', plan: null, syncedAt: null, connection: 'unconfigured', availability: 'Consulta de cuotas pendiente.', notes: [], resources: [] }
  if (!hasGoogle(env) || !/^\d+$/.test(env.ANALYTICS_GA4_PROPERTY_ID || '')) return empty
  const token = await googleToken(env)
  const headers = { Authorization: `Bearer ${token}` }
  const property = env.ANALYTICS_GA4_PROPERTY_ID
  const [snapshot, metadata] = await Promise.allSettled([
    fetchJSON(`https://analyticsdata.googleapis.com/v1alpha/properties/${property}/propertyQuotasSnapshot`, { headers }),
    fetchJSON(`https://analyticsadmin.googleapis.com/v1beta/properties/${property}`, { headers }),
  ])
  const candidate = metadata.status === 'fulfilled' ? metadata.value?.serviceLevel : undefined
  const level: ServiceLevel | undefined = candidate === 'GOOGLE_ANALYTICS_STANDARD' || candidate === 'GOOGLE_ANALYTICS_360' ? candidate : undefined
  const notes = ['Cuotas Core y Realtime independientes, no visitantes. La instantánea oficial v1alpha consume un token de la categoría con mayor saldo. Las cuotas diarias renuevan a medianoche PST; las horarias dentro de una hora. No se suman saldos ni cargos entre buckets.']
  if (!level) notes.push('Analytics Admin API no permitió verificar el nivel de la propiedad. Se muestran saldos reales y cargos por solicitud; el consumo acumulado, límite y porcentaje permanecen desconocidos.')
  if (snapshot.status === 'rejected') notes.push('Falló la instantánea de cuotas; se conservan únicamente las observaciones Core del informe de tráfico, si existen. Realtime no se deduce de Core.')
  const observedAt = new Date().toISOString()
  const resources = snapshot.status === 'fulfilled'
    ? [...quotaResources(snapshot.value.corePropertyQuota, 'core', level, observedAt), ...quotaResources(snapshot.value.realtimePropertyQuota, 'realtime', level, observedAt)]
    : (traffic?.apiQuota || []).filter(resource => resource.quotaCategory === 'core')
  return { ...empty, resources, plan: level === 'GOOGLE_ANALYTICS_STANDARD' ? 'Estándar' : level === 'GOOGLE_ANALYTICS_360' ? 'Analytics 360' : null, syncedAt: snapshot.status === 'fulfilled' ? observedAt : traffic?.syncedAt || null, connection: resources.length ? 'connected' : 'error', availability: resources.length ? 'Saldos reales de Data API; revisa categoría y fecha de lectura.' : 'No se pudo observar la cuota.', notes }
}
