import type { APIRoute } from 'astro'
import { createHash } from 'node:crypto'
import type { AnalyticsResponse, ServiceBundle, Settings } from '@/lib/analytics/types'
import { defaultRange, validateRange } from '@/lib/analytics/model'
import { validateSettings } from '@/lib/analytics/validation'
import { AnalyticsStore, boundedHistory, cached } from '@/lib/analytics/server/store'
import { hasGoogle, type AnalyticsEnv } from '@/lib/analytics/server/google'
import { loadTraffic } from '@/lib/analytics/server/traffic'
import { applySettings, loadServices } from '@/lib/analytics/server/providers'

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }
const blankSettings: Settings = { contracts: [], imports: [] }
function tokenFrom(request: Request, cookies: { get: (name: string) => { value: string } | undefined }) { return request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] || cookies.get('firebase_id_token')?.value || '' }
export const GET: APIRoute = async ({ locals, request, cookies, url }) => {
  if (locals.session?.role !== 'admin') return Response.json({ error: 'Solo administradores.' }, { status: 403, headers })
  let range
  try { const initial = defaultRange(); range = validateRange(url.searchParams.get('start') || initial.start, url.searchParams.get('end') || initial.end) }
  catch (error) { return Response.json({ error: (error as Error).message }, { status: 400, headers }) }
  try {
    const env = { ...import.meta.env, ...process.env } as unknown as AnalyticsEnv
    // Only a digest enters cache metadata; credentials themselves never leave this scope.
    const namespace = createHash('sha256').update(JSON.stringify(Object.entries(env).filter(([name]) => /^(ANALYTICS_|CLOUDINARY_|GCP_)/.test(name)).sort(([a], [b]) => a.localeCompare(b)))).digest('hex')
    const store = new AnalyticsStore(tokenFrom(request, cookies))
    const settings = (await store.read<Settings>('settings')).value || blankSettings
    const configured = { google: hasGoogle(env), traffic: hasGoogle(env) && !!env.ANALYTICS_GA4_PROPERTY_ID, cloudinary: !!(env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET && env.CLOUDINARY_CLOUD_NAME), vercel: !!(env.ANALYTICS_VERCEL_TOKEN && env.ANALYTICS_VERCEL_PROJECT_ID) }
    const forceRefresh = url.searchParams.get('refresh') === '1' || url.searchParams.get('refresh') === 'true'
    const slot = `${range.start}_${range.end}`
    const traffic = configured.traffic
      ? await cached(store, `traffic-${slot}`, slot, () => loadTraffic(env, range), 15 * 60_000, `${namespace}:traffic-quota-v2`, { forceRefresh, refreshCooldownMs: 60_000 })
      : { data: null, syncedAt: null, nextSyncAt: null, stale: false, note: 'Conecta GA4 para consultar tráfico real. Todavía no hay una fuente de tráfico configurada.' }
    const resources = await cached<ServiceBundle>(store, 'resources', 'v1', async previous => {
      const historyDoc = await store.read<ServiceBundle['history']>('history')
      const history = historyDoc.value || []
      const services = await loadServices(env, traffic.data, previous?.services || history.at(-1)?.services)
      const at = new Date().toISOString()
      const entry = { at, services: services.map(service => ({ ...service, notes: [], resources: service.resources.map(({ baseline, ...resource }) => resource) })) }
      const entries = boundedHistory([...history.filter(entry => entry.at.slice(0, 10) !== at.slice(0, 10)), entry], 60)
      // A single bounded daily series, never one document per visitor or event.
      if (!await store.write('history', entries, historyDoc.version ?? null)) throw new Error('El historial se actualizó en otra instancia; reintenta más tarde.')
      return { services, history: entries }
    }, 60 * 60_000, `${namespace}:resources-v5-diagnostics`, { forceRefresh, refreshCooldownMs: 60_000 })
    const combinedHistory = [...(resources.data?.history || []), ...(settings.manualHistory || [])].sort((a, b) => a.at.localeCompare(b.at))
    const result: AnalyticsResponse = { revision: createHash('sha256').update(JSON.stringify(settings)).digest('hex'), traffic, resources: { ...resources, data: resources.data ? { ...resources.data, services: applySettings(resources.data.services, settings), history: combinedHistory } : null }, settings, configured }
    return Response.json(result, { headers })
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'No se pudieron consultar los agregados.' }, { status: 503, headers })
  }
}
export const POST: APIRoute = async ({ locals, request, cookies, url }) => {
  if (locals.session?.role !== 'admin') return Response.json({ error: 'Solo administradores.' }, { status: 403, headers })
  if (request.headers.get('origin') !== url.origin) return Response.json({ error: 'Origen no permitido.' }, { status: 403, headers })
  if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'Se requiere JSON.' }, { status: 415, headers })
  try {
    const body = await request.text()
    if (new TextEncoder().encode(body).length > 40_000) return Response.json({ error: 'La configuración supera 40 KB.' }, { status: 413, headers })
    let settings: Settings
    try { settings = validateSettings(JSON.parse(body)) }
    catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Configuración no válida.' }, { status: 400, headers }) }
    const store = new AnalyticsStore(tokenFrom(request, cookies))
    // Optimistic concurrency prevents silent overwrites between administrators.
    const current = await store.read<Settings>('settings')
    const expected = request.headers.get('if-match')
    const revision = current.value ? JSON.stringify(current.value) : JSON.stringify(blankSettings)
    if (!expected || expected !== createHash('sha256').update(revision).digest('hex')) return Response.json({ error: 'La configuración cambió. Recarga los datos antes de guardarla.' }, { status: 409, headers })
    const samples = new Map((current.value?.manualHistory || []).map(entry => [`${entry.services[0]?.id}_${entry.at}`, entry]))
    for (const imported of settings.imports) if (imported.syncedAt) samples.set(`${imported.id}_${imported.syncedAt}`, { at: imported.syncedAt, services: [imported] })
    settings.manualHistory = boundedHistory([...samples.values()].sort((a, b) => a.at.localeCompare(b.at)), 180)
    if (!await store.write('settings', settings, current.version ?? null)) return Response.json({ error: 'Otra persona modificó la configuración; recarga.' }, { status: 409, headers })
    return Response.json({ ok: true }, { headers })
  } catch { return Response.json({ error: 'No se pudo guardar la configuración privada. Comprueba las reglas de Firebase.' }, { status: 503, headers }) }
}
