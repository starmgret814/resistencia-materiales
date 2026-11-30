import type { Cached } from '../types'

const ROOT = 'https://firestore.googleapis.com/v1/projects/resistencia-materiales/databases/(default)/documents/platformAnalytics/'
interface Document<T> { value: T | null; version?: string }
interface CacheRecord<T> { data: T | null; syncedAt: string | null; retryAt: string; lockUntil: string; note: string | null; key: string; namespace?: string }
export class AnalyticsStore {
  constructor(private token: string) {}
  async read<T>(id: string): Promise<Document<T>> {
    const response = await fetch(ROOT + encodeURIComponent(id), { headers: { Authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(10_000), cache: 'no-store' })
    if (response.status === 404) return { value: null }
    if (!response.ok) {
      // Diagnostic status only: never log bearer tokens, document IDs or payloads.
      console.warn('[analytics] firestore cache read rejected', { status: response.status })
      throw new Error('No se pudo leer la caché privada. Comprueba las reglas de analítica en Firebase.')
    }
    const data = await response.json()
    return { value: JSON.parse(data.fields.payload.stringValue) as T, version: data.updateTime }
  }
  async write<T>(id: string, value: T, version?: string | null) {
    const payload = JSON.stringify(value)
    if (Buffer.byteLength(payload) > 800_000) throw new Error('El agregado supera el tamaño permitido.')
    // A structured commit keeps the precondition with the write, including nanosecond timestamps.
    const name = `projects/resistencia-materiales/databases/(default)/documents/platformAnalytics/${id}`
    const currentDocument = version === null ? { exists: false } : version ? { updateTime: version } : undefined
    const response = await fetch('https://firestore.googleapis.com/v1/projects/resistencia-materiales/databases/(default)/documents:commit', { method: 'POST', headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name, fields: { payload: { stringValue: payload } } }, ...(currentDocument ? { currentDocument } : {}) }] }), signal: AbortSignal.timeout(10_000) })
    if ([409, 412].includes(response.status)) return null
    if (response.status === 400) {
      const body = await response.json().catch(() => null)
      if (body?.error?.status === 'FAILED_PRECONDITION') return null
    }
    if (!response.ok) throw new Error('No se pudo guardar el agregado privado en Firebase.')
    const updateTime = (await response.json()).writeResults?.[0]?.updateTime
    if (typeof updateTime !== 'string') throw new Error('Firestore no confirmó la versión del agregado.')
    return updateTime
  }
}
const inFlight = new Map<string, Promise<Cached<any>>>()
export function boundedHistory<T>(entries: T[], maximum: number) {
  const result = entries.slice(-maximum)
  while (result.length > 1 && Buffer.byteLength(JSON.stringify(result)) > 500_000) result.shift()
  if (Buffer.byteLength(JSON.stringify(result)) > 500_000) throw new Error('Una observación supera el tamaño permitido del historial.')
  return result
}
export async function cached<T>(
  store: AnalyticsStore,
  id: string,
  key: string,
  load: (previous: T | null) => Promise<T>,
  ttlMs = 60 * 60_000,
  namespace = 'default',
  options: { forceRefresh?: boolean; refreshCooldownMs?: number } = {},
): Promise<Cached<T>> {
  const active = inFlight.get(id)
  if (active) { await active; return cached(store, id, key, load, ttlMs, namespace, options) }
  const task = run()
  inFlight.set(id, task)
  try { return await task } finally { inFlight.delete(id) }
  async function run(): Promise<Cached<T>> {
    const doc = await store.read<CacheRecord<T>>(id)
    const old = doc.value
    const sameConfiguration = (old?.namespace || 'default') === namespace
    const same = old?.key === key && sameConfiguration
    const result = (record: CacheRecord<T> | null, note = record?.note || null): Cached<T> => ({ data: same ? record?.data || null : null, syncedAt: same ? record?.syncedAt || null : null, nextSyncAt: record?.retryAt || null, stale: !!record?.note || !same || !record?.syncedAt || Date.now() - Date.parse(record.syncedAt) >= ttlMs, note })
    if (old && Date.parse(old.lockUntil) > Date.now()) return result(old, 'Sincronización en curso. Actualiza la vista en unos segundos.')
    if (old && same && Date.parse(old.retryAt) > Date.now()) {
      if (!options.forceRefresh) return result(old, old.note)
      const cooldownMs = options.refreshCooldownMs ?? 60_000
      const lastAttemptAt = old.syncedAt ? Date.parse(old.syncedAt) : Date.parse(old.retryAt) - 15 * 60_000
      if (Number.isFinite(lastAttemptAt) && Date.now() - lastAttemptAt < cooldownMs) {
        return { data: old.data, syncedAt: old.syncedAt, nextSyncAt: old.retryAt, stale: !!old.note, note: old.note }
      }
    }
    const lock: CacheRecord<T> = { data: same ? old?.data || null : null, syncedAt: same ? old?.syncedAt || null : null, key, namespace, retryAt: new Date(Date.now() + ttlMs).toISOString(), lockUntil: new Date(Date.now() + 120_000).toISOString(), note: null }
    const version = await store.write(id, lock, doc.version ?? null)
    if (!version) return result(old, 'Otra instancia está sincronizando estos datos. Actualiza la vista en unos segundos.')
    try {
      lock.data = await load(same ? old?.data || null : null)
      lock.syncedAt = new Date().toISOString()
    } catch (error) {
      lock.note = error instanceof Error ? error.message : 'No se pudo sincronizar.'
      lock.retryAt = new Date(Date.now() + 15 * 60_000).toISOString()
    }
    lock.lockUntil = new Date(0).toISOString()
    if (!await store.write(id, lock, version)) throw new Error('La caché cambió durante la sincronización. Actualiza la vista.')
    return { data: lock.data, syncedAt: lock.syncedAt, nextSyncAt: lock.retryAt, stale: !!lock.note, note: lock.note }
  }
}
