import { dailyQuota } from '../model'
import type { Contract, ProviderId, Resource, Service, Settings, Traffic } from '../types'
import { fetchJSON, googleToken, hasGoogle, type AnalyticsEnv } from './google'
import { loadFirestoreUsage } from './firestore-metrics'
import { loadGa4Quota } from './ga4-quota'
import { loadVercelBilling } from './vercel-billing'
import { applyFreeAllowance, firebaseMetadata } from './firebase-metadata'
import { runtimeVercelUsage } from './vercel-runtime'

declare const __MC361_ANALYTICS_DEV__: boolean
const localMonitoring = __MC361_ANALYTICS_DEV__ ? import('./local-firestore-usage') : undefined
const localVercel = __MC361_ANALYTICS_DEV__ ? import('./local-vercel-usage') : undefined

const names: Record<ProviderId, string> = { firebase: 'Firebase', cloudinary: 'Cloudinary', vercel: 'Vercel', ga4: 'Google Analytics' }
export const emptyService = (id: ProviderId): Service => ({ id, name: names[id], plan: null, syncedAt: null, connection: 'unconfigured', availability: 'Disponibilidad no verificada', notes: [], resources: [] })
const numberOrNull = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

async function firebase(env: AnalyticsEnv, traffic: Traffic | null, previous?: Service): Promise<Service> {
  const service = emptyService('firebase')
  service.notes = ['Se monitorizan operaciones y almacenamiento de datos e índices de la base predeterminada. Authentication, Cloud Storage, transferencia y copias requieren adaptadores propios o datos oficiales adicionales.', 'Monitoring puede tener retraso y no sustituye la factura. Los límites diarios gratuitos se renuevan en horario del Pacífico. Solo se aplican automáticamente si la API confirma freeTier.']
  if (!hasGoogle(env)) return service
  try {
    const metadata = await firebaseMetadata(env, previous?.firebaseInfo)
    service.firebaseInfo = metadata.info
    service.notes.push(...metadata.notes)
    if (metadata.info.billingEnabled !== null) service.notes.push(metadata.info.billingEnabled ? 'La API confirma facturación habilitada; esto no confirma por sí solo el nombre comercial del plan ni su factura.' : 'La API confirma facturación deshabilitada en el proyecto.')
  } catch { service.notes.push('No se pudo comprobar la elegibilidad gratuita ni el estado de facturación; no se asignan límites por suposición.') }
  if (env.VERCEL_ENV === 'production') {
    const direct = await googleToken(env, 'monitoring')
    const usage = await loadFirestoreUsage(direct, env.GCP_PROJECT_ID!, traffic, previous)
    service.notes.push(...usage.notes, 'Monitoring usa OIDC → STS con acceso directo del subject de producción. Requiere monitoring.timeSeries.list en el proyecto; no utiliza sesiones de usuario ni una clave permanente.')
    if (!usage.connected) service.notes.push('La identidad federada aún no entregó métricas. Comprueba la asignación mínima al subject de producción y el error de la API; no se recomienda activar facturación ni ampliar a Owner/Editor.')
    return { ...service, plan: service.firebaseInfo?.billingEnabled === false ? 'Spark' : null, resources: applyFreeAllowance(usage.resources, service.firebaseInfo), notes: service.notes, connection: usage.connected ? 'connected' : 'limited', syncedAt: usage.syncedAt, availability: usage.connected ? 'Monitoring mediante identidad temporal de producción.' : 'Acceso directo WIF pendiente de una lectura válida.' }
  }
  if (service.firebaseInfo?.billingEnabled === false) {
    if (localMonitoring) {
      try {
        const usage = await (await localMonitoring).localFirestoreUsage(env.GCP_PROJECT_ID!, traffic)
        if (usage.connected) return { ...service, plan: 'Spark', resources: applyFreeAllowance(usage.resources, service.firebaseInfo), notes: [...service.notes, ...usage.notes, 'Consulta automática local con la sesión existente de Firebase CLI. Facturación deshabilitada; esta credencial no se incorpora a producción.'], connection: 'connected', syncedAt: usage.syncedAt, availability: 'Métricas de Monitoring mediante Firebase CLI local; revisa la hora de corte.' }
        service.notes.push(...usage.notes)
      } catch { service.notes.push('La sesión local de Firebase CLI no permitió leer las métricas. No se solicita iniciar sesión automáticamente ni se cambia facturación.') }
    }
    // The billing requirement was verified against this project's Monitoring API.
    // Do not keep issuing four rejected requests for a voluntary Spark setup.
    const now = new Date(), window = dailyQuota(now)
    service.notes.push('Cloud Monitoring exige facturación con la identidad de servicio actual. La sesión de usuario de Firebase CLI sí permitió lecturas locales sin activarla; no se deduce que todas las identidades estén bloqueadas. Producción conserva el consumo desconocido hasta conectar una identidad de lectura compatible.')
    const resources: Resource[] = ['read', 'write', 'delete', 'storage'].map((id, i) => ({ id, label: ['Lecturas de documentos', 'Escrituras de documentos', 'Eliminaciones de documentos', 'Datos e índices de Firestore'][i], unit: id === 'storage' ? 'bytes' : 'operaciones', used: null, limit: null, limitOrigin: null, period: id === 'storage' ? 'stock' : 'day', start: id === 'storage' ? null : window.start, end: id === 'storage' ? null : window.end, observedAt: service.firebaseInfo!.checkedAt, origin: 'api' }))
    return { ...service, plan: 'Spark', resources: applyFreeAllowance(resources, service.firebaseInfo), connection: 'limited', syncedAt: now.toISOString(), availability: 'Metadatos accesibles; la identidad de servicio no permite medir el consumo.' }
  }
  const token = await googleToken(env)
  const usage = await loadFirestoreUsage(token, env.GCP_PROJECT_ID!, traffic, previous)
  return { ...service, plan: null, resources: applyFreeAllowance(usage.resources, service.firebaseInfo), notes: [...service.notes, ...usage.notes], connection: usage.connected ? 'connected' : 'error', syncedAt: usage.syncedAt, availability: 'Acceso a Monitoring; no mide disponibilidad continua de la web' }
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
  const start = new Date(Date.now() - 30 * 86_400_000).toISOString()
  url.search = new URLSearchParams({ projectId: env.ANALYTICS_VERCEL_PROJECT_ID, limit: '100', since: String(Date.parse(start)), target: 'production', ...(env.ANALYTICS_VERCEL_TEAM_ID ? { teamId: env.ANALYTICS_VERCEL_TEAM_ID } : {}) }).toString()
  const [deploymentResult, teamResult] = await Promise.allSettled([fetchJSON(url, { headers }), env.ANALYTICS_VERCEL_TEAM_ID ? fetchJSON(`https://api.vercel.com/v2/teams/${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_ID)}`, { headers }) : Promise.resolve(null)])
  if (deploymentResult.status === 'rejected') throw deploymentResult.reason
  const deployment = deploymentResult.value
  const team = teamResult.status === 'fulfilled' ? teamResult.value : null
  if (teamResult.status === 'rejected') service.notes.push('El token permite consultar el proyecto, pero no el plan del equipo. Los datos de despliegue se conservan; el plan queda sin confirmar.')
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
  if ((localVercel || env.VERCEL_ENV === 'production') && team?.billing?.plan === 'hobby') {
    try {
      const recent = env.VERCEL_ENV === 'production' ? await runtimeVercelUsage(env) : await (await localVercel!).localVercelUsage(env)
      service.resources.push(...recent.resources)
      service.notes.push('Telemetría reciente mediante Vercel CLI oficial con token API del servidor; en producción no depende de una sesión CLI personal ni de otra computadora. Cada recurso conserva su intervalo: no equivale al consumo mensual del equipo. La caché horaria puede dejar huecos y no se extrapola su cuota.')
    } catch { service.notes.push('La CLI oficial no permitió consultar la telemetría reciente. Revisa el token API, el binario incluido y los permisos de lectura del equipo; no se intenta contratar Observability Plus.') }
  }
  const deployments = Array.isArray(deployment.deployments) ? deployment.deployments : []
  const buildMs = deployments.reduce((sum: number, item: any) => {
    const startMs = Number(item?.buildingAt ?? item?.createdAt)
    const endMs = Number(item?.ready)
    return Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs ? sum + (endMs - startMs) : sum
  }, 0)
  const lastAt = Number(deployments[0]?.createdAt ?? deployments[0]?.ready)
  return { ...service, plan: typeof team?.billing?.plan === 'string' ? team.billing.plan : null, syncedAt: new Date().toISOString(), connection: 'connected', activity: Array.isArray(deployment.deployments) ? { deployments: deployments.length, complete: !deployment.pagination?.next && deployments.length < 100, start, end: new Date().toISOString(), buildMinutes: Math.round(buildMs / 60_000 * 10) / 10, lastDeploymentAt: Number.isFinite(lastAt) ? new Date(lastAt).toISOString() : null, lastDeploymentState: typeof status === 'string' ? status.slice(0, 40) : null } : undefined, consoleUrl: env.ANALYTICS_VERCEL_TEAM_SLUG ? `https://vercel.com/${encodeURIComponent(env.ANALYTICS_VERCEL_TEAM_SLUG)}/~/usage` : undefined, availability: `Último despliegue en 30 días: ${String(status).slice(0, 40)}. La disponibilidad continua no está medida.` }
}
// New providers implement this contract; no browser credentials or arbitrary proxy URLs.
const adapters: Record<ProviderId, (env: AnalyticsEnv, traffic: Traffic | null, previous?: Service) => Promise<Service>> = { firebase, cloudinary, vercel, ga4: loadGa4Quota }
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
    const service: Service = { ...original, detectedPlan: original.plan, resources: original.resources.map(resource => ({ ...resource })) }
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
        if (original.plan && original.plan.toLowerCase() !== contract.plan.toLowerCase()) continue
        const limit = contract.limits.find(item => item.resource === resource.id && item.period === resource.period)
        if (resource.limitOrigin !== 'api' && limit) { resource.limit = limit.limit; resource.limitOrigin = 'manual' }
      }
    }
    return service
  })
}
