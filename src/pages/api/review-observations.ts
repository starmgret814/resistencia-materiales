import type { APIRoute } from 'astro'
import { canEditChapter } from '@/lib/server-session'
import { loadCourseCatalog } from '@/lib/course-structure-store'
import { shortSectionSlug } from '@/lib/course-structure'
import { appendObservationEvent, canDeleteObservationMessage, deleteObservationReply, validObservationAnchor, type ReviewObservation } from '@/lib/review-observations'

const root = 'https://firestore.googleapis.com/v1/projects/resistencia-materiales/databases/(default)/documents'
const privateHeaders = { 'Cache-Control': 'private, no-store' }
// Use the caller's verified Firebase token. Firestore rules enforce the same chapter permissions.
function encode(value: any): any {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'number' && Number.isSafeInteger(value)) return { integerValue: String(value) }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } }
}
function decode(value: any): any {
  if ('nullValue' in value) return null
  if ('stringValue' in value) return value.stringValue
  if ('integerValue' in value) return Number(value.integerValue)
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode)
  return Object.fromEntries(Object.entries(value.mapValue?.fields || {}).map(([key, item]) => [key, decode(item)]))
}
const handle: APIRoute = async ({ request, locals, cookies, url }) => {
  const respond = (data: unknown, status = 200) => Response.json(data, { status, headers: privateHeaders })
  if (!locals.session) return respond({ error: 'Inicia sesión para continuar.' }, 401)
  if (request.method === 'POST' && locals.session.role !== 'admin') return respond({ error: 'Solo los administradores pueden crear observaciones de revisión.' }, 403)
  if (request.method !== 'GET' && request.headers.get('origin') && request.headers.get('origin') !== url.origin) return respond({ error: 'Origen no permitido.' }, 403)
  const chapter = url.searchParams.get('chapter') || ''
  const slug = url.searchParams.get('slug') || ''
  if (!canEditChapter(locals.session, chapter)) return respond({ error: 'No tienes acceso a este capítulo.' }, 403)
  if (!/^[\w-]{1,100}$/.test(chapter) || !/^[\w-]{1,200}$/.test(slug)) return respond({ error: 'Documento no válido.' }, 400)
  try {
    const catalog = await loadCourseCatalog(true)
    if (!catalog.some(item => item.number === chapter && !item.archived && item.sections.some(section => shortSectionSlug(section) === slug))) return respond({ error: 'El subtema no está disponible.' }, 404)
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1] || cookies.get('firebase_id_token')?.value
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    const path = `${root}/contentReviews/${encodeURIComponent(chapter)}/sections/${encodeURIComponent(slug)}/observations`
    if (request.method === 'GET') {
      const query = new URLSearchParams({ pageSize: '100' })
      const page = url.searchParams.get('page')
      if (page) query.set('pageToken', page)
      const response = await fetch(`${path}?${query}`, { headers, cache: 'no-store' })
      if (!response.ok) throw new Error('No se pudieron cargar las observaciones. Comprueba la conexión y las reglas privadas de Firestore.')
      const data = await response.json()
      const observations: ReviewObservation[] = (data.documents || []).map((item: any) => ({ ...decode({ mapValue: { fields: item.fields } }), id: item.name.split('/').pop() }))
      const authorNames: Record<string, string> = {}
      if (locals.session.displayName) authorNames[locals.session.email] = locals.session.displayName
      // Respect existing profile permissions. Never use privileged credentials to bypass them.
      if (locals.session.role === 'admin') {
        const authors = [...new Set(observations.flatMap(item => [item.author, ...item.events.map(event => event.author)]))].filter(email => !authorNames[email]).slice(0, 16)
        await Promise.allSettled(authors.map(async email => {
          const profile = await fetch(`${root}/users/${encodeURIComponent(email)}`, { headers, cache: 'no-store', signal: AbortSignal.timeout(2000) })
          if (!profile.ok) return
          const fields = (await profile.json()).fields
          const name = fields?.displayName?.stringValue || fields?.name?.stringValue
          if (typeof name === 'string' && name.trim()) authorNames[email] = name.trim().slice(0, 120)
        }))
      }
      return respond({ observations, authorNames, nextPage: data.nextPageToken || '' })
    }
    const raw = await request.text()
    if (raw.length > 32000) return respond({ error: 'La observación supera el tamaño permitido.' }, 400)
    let body
    try { body = JSON.parse(raw) } catch { return respond({ error: 'Solicitud no válida.' }, 400) }
    if (!body || typeof body !== 'object') return respond({ error: 'Solicitud no válida.' }, 400)
    if (request.method === 'PATCH' && ['resolve', 'reopen'].includes(body.kind) && locals.session.role !== 'admin') return respond({ error: 'Solo los administradores pueden resolver o reabrir observaciones.' }, 403)
    if (request.method === 'POST') {
      if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > 5000 || !validObservationAnchor(body.anchor)) return respond({ error: 'Escribe una observación de hasta 5000 caracteres y una referencia válida.' }, 400)
      const observation: ReviewObservation = { id: crypto.randomUUID(), text: body.text.trim(), anchor: body.anchor, author: locals.session.email, createdAt: new Date().toISOString(), status: 'pending', events: [] }
      const { id, ...fields } = observation
      const response = await fetch(`${path}?documentId=${id}`, { method: 'POST', headers, body: JSON.stringify({ fields: encode(fields).mapValue.fields }) })
      if (!response.ok) throw new Error('No se pudo guardar la observación. Comprueba la conexión y las reglas privadas de Firestore.')
      return respond(observation, 201)
    }
    if (typeof body.id !== 'string' || !/^[\w-]{1,100}$/.test(body.id)) return respond({ error: 'Observación no válida.' }, 400)
    const target = `${path}/${body.id}`
    const response = await fetch(target, { headers, cache: 'no-store' })
    if (response.status === 404) return respond({ error: 'La observación ya no está disponible.' }, 404)
    if (!response.ok) throw new Error('No se pudo leer la observación.')
    const current = await response.json()
    const observation: ReviewObservation = { ...decode({ mapValue: { fields: current.fields } }), id: body.id }
    const query = new URLSearchParams({ 'currentDocument.updateTime': current.updateTime })
    if (request.method === 'DELETE' && body.eventId === undefined) {
      if (!canDeleteObservationMessage(observation.author, locals.session)) return respond({ error: 'Solo el autor o un administrador puede eliminar esta observación.' }, 403)
      const removed = await fetch(`${target}?${query}`, { method: 'DELETE', headers })
      if (removed.status === 409 || removed.status === 400) return respond({ error: 'La conversación cambió. Actualiza antes de eliminarla.' }, 409)
      if (!removed.ok) throw new Error('No se pudo eliminar la observación.')
      return respond({ deletedId: body.id })
    }
    let next: ReviewObservation
    if (request.method === 'DELETE') {
      if (typeof body.eventId !== 'string' || !body.eventId || body.eventId.length > 100) return respond({ error: 'Respuesta no válida.' }, 400)
      const reply = observation.events.find(event => event.id === body.eventId && event.kind === 'reply')
      if (!reply) return respond({ error: 'La respuesta ya no está disponible. Actualiza la conversación.' }, 409)
      if (!canDeleteObservationMessage(reply.author, locals.session)) return respond({ error: 'Solo el autor o un administrador puede eliminar este mensaje.' }, 403)
    }
    try { next = request.method === 'DELETE' ? deleteObservationReply(observation, body.eventId, locals.session) : appendObservationEvent(observation, body.kind, typeof body.text === 'string' ? body.text : '', locals.session.email) }
    catch (error) { return respond({ error: (error as Error).message }, 409) }
    const { id, ...fields } = next
    const saved = await fetch(`${target}?${query}`, { method: 'PATCH', headers, body: JSON.stringify({ fields: encode(fields).mapValue.fields }) })
    if (saved.status === 409 || saved.status === 400) return respond({ error: 'Otra persona actualizó la conversación. Actualiza y vuelve a intentarlo.' }, 409)
    if (!saved.ok) throw new Error('No se pudo actualizar la observación.')
    return respond(next)
  } catch (error) { return respond({ error: error instanceof Error ? error.message : 'No se pudo completar la operación.' }, 503) }
}
export const GET = handle
export const POST = handle
export const PATCH = handle
export const DELETE = handle
