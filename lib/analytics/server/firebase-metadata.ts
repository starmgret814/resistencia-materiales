import type { Resource, Service } from '../types'
import { fetchJSON, googleToken, type AnalyticsEnv } from './google'

const FREE_ALLOWANCE: Record<string, number> = { read: 50_000, write: 20_000, delete: 20_000, storage: 1_073_741_824 }
export async function firebaseMetadata(env: AnalyticsEnv, previous?: Service['firebaseInfo']) {
  if (previous && Date.now() - Date.parse(previous.checkedAt) < 86_400_000) return { info: previous, notes: [] as string[] }
  const token = await googleToken(env, 'metadata')
  const headers = { Authorization: `Bearer ${token}` }
  const [database, billing] = await Promise.allSettled([
    fetchJSON(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID!)}/databases/(default)`, { headers }),
    fetchJSON(`https://cloudbilling.googleapis.com/v1/projects/${encodeURIComponent(env.GCP_PROJECT_ID!)}/billingInfo`, { headers }),
  ])
  const notes: string[] = []
  if (database.status === 'rejected') notes.push('No se pudo verificar freeTier: la cuenta necesita datastore.databases.get sobre los metadatos de la base; no necesita leer documentos.')
  if (billing.status === 'rejected') notes.push('No se pudo consultar el estado de facturación: comprueba Cloud Billing API y resourcemanager.projects.get. No se requiere administrar ni cambiar la facturación.')
  const info: NonNullable<Service['firebaseInfo']> = { checkedAt: new Date().toISOString(), freeTier: database.status === 'fulfilled' && typeof database.value.freeTier === 'boolean' ? database.value.freeTier : null, billingEnabled: billing.status === 'fulfilled' && typeof billing.value.billingEnabled === 'boolean' ? billing.value.billingEnabled : null, location: database.status === 'fulfilled' && typeof database.value.locationId === 'string' ? database.value.locationId : null }
  return { info, notes }
}
export function applyFreeAllowance(resources: Resource[], info: Service['firebaseInfo']) {
  if (info?.freeTier !== true) return resources
  return resources.map(resource => FREE_ALLOWANCE[resource.id] === undefined ? resource : { ...resource, limit: FREE_ALLOWANCE[resource.id], limitOrigin: 'documented' as const, sourceNote: 'Franquicia gratuita documentada por Firebase, con elegibilidad freeTier confirmada por API. Superarla puede generar cargos si la facturación está habilitada; no es un límite de capacidad técnica.' })
}
export async function firestoreStorage(token: string, project: string): Promise<Resource> {
  const now = new Date()
  const url = new URL(`https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(project)}/timeSeries`)
  url.search = new URLSearchParams({ filter: 'metric.type="firestore.googleapis.com/storage/data_and_index_storage_bytes" AND resource.type="firestore.googleapis.com/Database" AND resource.labels.database_id="(default)"', 'interval.startTime': new Date(now.getTime() - 48 * 3_600_000).toISOString(), 'interval.endTime': now.toISOString(), 'aggregation.alignmentPeriod': '3600s', 'aggregation.perSeriesAligner': 'ALIGN_NEXT_OLDER', 'aggregation.crossSeriesReducer': 'REDUCE_SUM', view: 'FULL', pageSize: '100' }).toString()
  const data = await fetchJSON(url, { headers: { Authorization: `Bearer ${token}` } })
  if (data.nextPageToken) throw new Error('La serie de almacenamiento está incompleta.')
  const points = (data.timeSeries || []).flatMap((series: any) => series.points || []).sort((a: any, b: any) => Date.parse(b.interval.endTime) - Date.parse(a.interval.endTime))
  const last = points[0]
  const used = last ? Number(last.value?.int64Value ?? last.value?.doubleValue) : null
  if (used !== null && (!Number.isFinite(used) || used < 0)) throw new Error('Monitoring devolvió un tamaño de almacenamiento no válido.')
  return { id: 'storage', label: 'Datos e índices de Firestore', unit: 'bytes', used, limit: null, limitOrigin: null, period: 'stock', start: null, end: null, observedAt: last?.interval.endTime || now.toISOString(), origin: 'api' }
}
