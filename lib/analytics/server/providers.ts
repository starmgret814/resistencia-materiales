import { dailyQuota, midnight, shiftDate } from '../model'
import type { Contract, ProviderId, Resource, Service, Settings, Traffic } from '../types'
import { fetchJSON, googleToken, hasGoogle, type AnalyticsEnv } from './google'
import { loadVercelBilling } from './vercel-billing'
import { applyFreeAllowance, firebaseMetadata, firestoreStorage } from './firebase-metadata'

const names: Record<ProviderId, string> = { firebase: 'Firebase', cloudinary: 'Cloudinary', vercel: 'Vercel' }
export const emptyService = (id: ProviderId): Service => ({ id, name: names[id], plan: null, syncedAt: null, connection: 'unconfigured', availability: 'Disponibilidad no verificada', notes: [], resources: [] })
const numberOrNull = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

async function monitoring(token: string, metric: string, start: string, end: string) {
  if (Date.parse(start) >= Date.parse(end)) return null
  const alignment = Date.parse(start) % 3_600_000 === 0 && Date.parse(end) % 3_600_000 === 0 ? 3600 : 900
  const url = new URL('https://monitoring.googleapis.com/v3/projects/resistencia-materiales/timeSeries')
  url.search = new URLSearchParams({ filter: `metric.type="firestore.googleapis.com/document/${metric}_ops_count" AND resource.type="firestore.googleapis.com/Database" AND resource.labels.database_id="(default)"`, 'interval.startTime': start, 'interval.endTime': end, 'aggregation.alignmentPeriod': `${alignment}s`, 'aggregation.perSeriesAligner': 'ALIGN_SUM', 'aggregation.crossSeriesReducer': 'REDUCE_SUM', view: 'FULL', pageSize: '4000' }).toString()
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
async function firebase(env: AnalyticsEnv, traffic: Traffic | null, previous?: Service): Promise<Service> {
  const service = emptyService('firebase')
  service.notes = ['Se monitorizan operaciones y almacenamiento de datos e índices de la base predeterminada. Authentication, Cloud Storage, transferencia y copias requieren adaptadores propios o datos oficiales adicionales.', 'Monitoring puede tener retraso y no sustituye la factura. Los límites diarios gratuitos se renuevan en horario del Pacífico. Solo se aplican automáticamente si la API confirma freeTier.']
  if (!hasGoogle(env)) return service
  const token = await googleToken(env)
  try {
    const metadata = await firebaseMetadata(env, previous?.firebaseInfo)
    service.firebaseInfo = metadata.info
    service.notes.push(...metadata.notes)
    if (metadata.info.billingEnabled !== null) service.notes.push(metadata.info.billingEnabled ? 'La API confirma facturación habilitada; esto no confirma por sí solo el nombre comercial del plan ni su factura.' : 'La API confirma facturación deshabilitada en el proyecto.')
  } catch { service.notes.push('No se pudo comprobar la elegibilidad gratuita ni el estado de facturación; no se asignan límites por suposición.') }
  const now = new Date()
  const period = dailyQuota(now)
  // Closed 15-minute buckets with five minutes of provider-latency margin.
  const cutoff = new Date(Math.floor((now.getTime() - 5 * 60_000) / 900_000) * 900_000).toISOString()
  service.notes.push(`Las operaciones se consultan hasta ${cutoff}; no se presentan los minutos todavía incompletos como consumo definitivo.`)
  const results = await Promise.allSettled(['read', 'write', 'delete'].map(async (metric) => {
    const used = await monitoring(token, metric, period.start, cutoff)
    const resource: Resource = { id: metric, label: ({ read: 'Lecturas de documentos', write: 'Escrituras de documentos', delete: 'Eliminaciones de documentos' } as Record<string, string>)[metric], unit: 'operaciones', used, limit: null, period: 'day', start: period.start, end: period.end, observedAt: cutoff, origin: 'api', limitOrigin: null }
    if (traffic) {
      const base = traffic.baseline
      const old = previous?.resources.find(resource => resource.id === metric)?.baseline
      if (old && old.range.start === base.range.start && old.range.end === base.range.end && old.timezone === base.timezone) resource.baseline = old
      else {
        const amount = await monitoring(token, metric, midnight(base.range.start, base.timezone).toISOString(), midnight(shiftDate(base.range.end, 1), base.timezone).toISOString())
        if (amount !== null) resource.baseline = { amount, range: base.range, timezone: base.timezone }
      }
    }
    return resource
  }))
  const resources = results.flatMap((result, index) => {
    if (result.status === 'fulfilled') return [result.value]
    service.notes.push(`No se pudo consultar ${['lecturas', 'escrituras', 'eliminaciones'][index]}; las demás mediciones permanecen disponibles.`)
    const old = previous?.resources.find(resource => resource.id === ['read', 'write', 'delete'][index])
    return old ? [old] : []
  })
  try { resources.push(await firestoreStorage(token)) } catch { service.notes.push('El almacenamiento no pudo consultarse; no se interpreta como cero.') }
  return { ...service, resources: applyFreeAllowance(resources, service.firebaseInfo), connection: results.some(result => result.status === 'fulfilled') ? 'connected' : 'error', syncedAt: now.toISOString(), availability: 'Acceso a Monitoring; no mide disponibilidad continua de la web' }
}
async function cloudinary(env: AnalyticsEnv): Promise<Service> {
  const service = emptyService('cloudinary')
  service.notes = ['Los créditos agrupan recursos: no sumes sus porcentajes con los de almacenamiento o transferencia. La ventana de créditos es móvil de 30 días; no tiene un reinicio mensual único.', 'Los importes monetarios no se deducen de los créditos. El consumo por visitante requiere una serie de consumo del mismo intervalo; la foto actual no basta.']
  if (!env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET || !env.CLOUDINARY_CLOUD_NAME) return service
  const data = await fetchJSON(`https://api.cloudinary.com/v1_1/${encodeURIComponent(env.CLOUDINARY_CLOUD_NAME)}/usage`, { headers: { Authorization: `Basic ${Buffer.from(`${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`).toString('base64')}` } })
  const now = new Date().toISOString()
  const dateOnly = typeof data.last_updated === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.last_updated)
  const observedAt = typeof data.last_updated === 'string' && Number.isFinite(Date.parse(data.last_updated)) ? dateOnly ? data.last_updated : new Date(data.last_updated).toISOString() : now
  if (dateOnly) service.notes.push('Cloudinary informa una fecha de actualización sin hora ni zona horaria. Se conserva esa precisión; la sincronización sí muestra la hora real de consulta.')
  const resources: Resource[] = [
    ['credits', 'Créditos compartidos', 'créditos', 'rolling30'],
    ['bandwidth', 'Transferencia de imágenes', 'bytes', 'rolling30'],
    ['transformations', 'Transformaciones', 'transformaciones', 'rolling30'],
    ['storage', 'Almacenamiento', 'bytes', 'stock'],
  ].map(([id, label, unit, period]) => ({ id, label, unit, used: numberOrNull(data[id]?.usage), limit: numberOrNull(data[id]?.limit), limitOrigin: numberOrNull(data[id]?.limit) !== null ? 'api' : null, period: period as Resource['period'], start: period === 'rolling30' && !dateOnly ? new Date(Date.parse(observedAt) - 30 * 86_400_000).toISOString() : null, end: null, observedAt, origin: 'api' }))
  return { ...service, plan: typeof data.plan === 'string' ? data.plan.slice(0, 100) : null, syncedAt: now, connection: 'connected', availability: 'Admin API accesible; no verifica entrega global de imágenes', resources }
}
async function vercel(env: AnalyticsEnv): Promise<Service> {
  const service = emptyService('vercel')
  service.notes = ['Se consulta el plan, el último despliegue y los consumos/cargos FOCUS de 30 días cerrados en UTC. Ese intervalo de informe no equivale al ciclo de cuota contratado.', 'Solo se incluyen cargos con ProjectId coincidente. Las suscripciones y filas sin proyecto no se atribuyen a esta plataforma. Confirma los límites y registra Usage manualmente si el plan, rol o respuesta no permite consultar consumos.']
  if (!env.ANALYTICS_VERCEL_TOKEN || !env.ANALYTICS_VERCEL_PROJECT_ID) return service
  const headers = { Authorization: `Bearer ${env.ANALYTICS_VERCEL_TOKEN}` }
  const url = new URL('https://api.vercel.com/v7/deployments')
  url.search = new URLSearchParams({ projectId: env.ANALYTICS_VERCEL_PROJECT_ID, limit: '1', target: 'production', ...(env.ANALYTICS_VERCEL_TEAM_ID ? { teamId: env.ANALYTICS_VERCEL_TEAM_ID } : {}) }).toString()
  const [deployment, team] = await Promise.all([fetchJSON(url, { headers }), env.ANALYTICS_VERCEL_TEAM_ID ? fetchJSON(`https://api.vercel.com/v2/teams/${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)}`, { headers }) : Promise.resolve(null)])
  const status = deployment.deployments?.[0]?.state || deployment.deployments?.[0]?.readyState || 'sin despliegues'
  if (env.ANALYTICS_VERCEL_TEAM_ID) {
    try {
      const result = await loadVercelBilling(env)
      service.resources = result.resources
      service.billing = result.billing
      if (!result.matched) service.notes.push('La API no devolvió cargos atribuibles al proyecto. No se interpreta como consumo cero; usa Usage para verificar la cobertura.')
      if (result.excludedRows) service.notes.push(`Se excluyeron ${result.excludedRows} filas de otros proyectos, sin proyecto o en otra moneda.`)
    } catch (error) { service.notes.push(error instanceof Error ? error.message : 'No se pudo consultar FOCUS; utiliza un registro manual.') }
  } else service.notes.push('Configura el equipo para consultar FOCUS; las cuotas y el consumo pueden registrarse manualmente.')
  return { ...service, plan: typeof team?.billing?.plan === 'string' ? team.billing.plan : null, syncedAt: new Date().toISOString(), connection: 'connected', availability: `Último despliegue: ${String(status).slice(0, 40)}. La disponibilidad continua no está medida.` }
}
// New providers implement this contract; no browser credentials or arbitrary proxy URLs.
const adapters: Record<ProviderId, (env: AnalyticsEnv, traffic: Traffic | null, previous?: Service) => Promise<Service>> = { firebase, cloudinary, vercel }
export async function loadServices(env: AnalyticsEnv, traffic: Traffic | null, previous: Service[] = []): Promise<Service[]> {
  return Promise.all((Object.keys(adapters) as ProviderId[]).map(async id => {
    try { return await adapters[id](env, traffic, previous.find(service => service.id === id)) }
    catch (error) {
      const old = previous.find(item => item.id === id)
      return { ...(old || emptyService(id)), connection: 'error' as const, notes: [...(old?.notes || []), error instanceof Error ? error.message : 'Fallo de sincronización.'], availability: 'No se pudo comprobar la conexión; no implica una caída' }
    }
  }))
}
export function applySettings(services: Service[], settings: Settings): Service[] {
  return services.map(original => {
    const service: Service = { ...original, resources: original.resources.map(resource => ({ ...resource })) }
    const imported = settings.imports.find(item => item.id === service.id)
    if (imported) {
      // Explicit manual provenance always survives an API sync; never overwrite fresh API values.
      for (const resource of imported.resources) {
        const index = service.resources.findIndex(item => item.id === resource.id)
        if (index < 0) service.resources.push(resource)
        else if (service.resources[index].used === null) service.resources[index] = resource
      }
      if (service.connection === 'unconfigured') service.connection = 'manual'
      service.plan ||= imported.plan
      service.notes = [...service.notes, ...imported.notes]
    }
    const contract: Contract | undefined = settings.contracts.find(item => item.provider === service.id)
    if (contract) {
      if (service.plan && service.plan.toLowerCase() !== contract.plan.toLowerCase()) service.notes.push('El plan registrado difiere del que devuelve la API. Revisa el contrato antes de decidir sobre costos.')
      service.plan ||= contract.plan
      for (const resource of service.resources) {
        const limit = contract.limits.find(item => item.resource === resource.id && item.period === resource.period)
        if (resource.limit === null && limit) { resource.limit = limit.limit; resource.limitOrigin = 'manual' }
      }
    }
    return service
  })
}
