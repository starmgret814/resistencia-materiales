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
  return resources.map(resource => FREE_ALLOWANCE[resource.id] === undefined ? resource : { ...resource, limit: FREE_ALLOWANCE[resource.id], limitOrigin: 'documented' as const, sourceNote: [resource.sourceNote, 'Franquicia gratuita documentada por Firebase, con elegibilidad freeTier confirmada por API.', info.billingEnabled === false ? 'Facturación deshabilitada: no se habilita pago por excedentes.' : 'Superarla puede generar cargos si la facturación está habilitada.'].filter(Boolean).join(' ') })
}
export async function firestoreStorage(token: string, project: string): Promise<Resource> {
  const now = new Date()
  const url = new URL(`https://monitoring.googleapis.com/v3/projects/${encodeURIComponent(project)}/timeSeries`)
  url.search = new URLSearchParams({ filter: `metric.type="firestore.googleapis.com/storage/data_and_index_storage_bytes" AND resource.type="firestore.googleapis.com/Database" AND resource.labels.database_id="(default)" AND resource.labels.project_id="${project}"`, 'interval.startTime': new Date(now.getTime() - 48 * 3_600_000).toISOString(), 'interval.endTime': now.toISOString(), view: 'FULL', pageSize: '4000' }).toString()
  const data = await fetchJSON(url, { headers: { Authorization: `Bearer ${token}` } })
  if (data.nextPageToken) throw new Error('La serie de almacenamiento está incompleta.')
  // Latest raw gauge per series; never sum historical storage or invent freshness
  // by using the end of an alignment bucket as the original sample timestamp.
  const latest = (data.timeSeries || []).map((series: any) => [...(series.points || [])].sort((a: any, b: any) => Date.parse(b.interval.endTime) - Date.parse(a.interval.endTime))[0]).filter(Boolean)
  const values = latest.map((point: any) => Number(point.value?.int64Value ?? point.value?.doubleValue))
  const timestamps = latest.map((point: any) => Date.parse(point.interval?.endTime))
  if (values.some((value: number) => !Number.isFinite(value) || value < 0) || timestamps.some((value: number) => !Number.isFinite(value))) throw new Error('Monitoring devolvió una muestra de almacenamiento no válida.')
  const used = latest.length ? values.reduce((sum: number, value: number) => sum + value, 0) : null
  if (used !== null && (!Number.isFinite(used) || used < 0)) throw new Error('Monitoring devolvió un tamaño de almacenamiento no válido.')
  return { id: 'storage', label: 'Datos e índices de Firestore', unit: 'bytes', used, limit: null, limitOrigin: null, period: 'stock', start: null, end: null, observedAt: latest.length ? new Date(Math.min(...timestamps)).toISOString() : now.toISOString(), origin: 'api' }
}
