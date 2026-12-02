import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { webcrypto } from 'node:crypto'

function load(file, dependencies = {}, globals = {}) {
  const exports = {}
  const source = ts.transpileModule(fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(source, { exports, require: name => dependencies[name], crypto: webcrypto, Response, URLSearchParams, AbortSignal, console, ...globals })
  return exports
}
const model = load('lib/review-observations.ts')
const names = load('lib/workspace-names.ts')
assert.equal(names.workspaceDisplayName('nombre.apellido.l@uni.pe'), 'Nombre Apellido L.')
assert.equal(names.workspaceDisplayName('NOMBRE.APELLIDO.L@UNI.EDU.PE'), 'Nombre Apellido L.')
assert.equal(names.workspaceDisplayName('ana.munoz.c@elsewhere.example'), 'ana.munoz.c')
assert.equal(names.workspaceDisplayName('20260001@uni.pe'), '20260001')
assert.equal(names.workspaceDisplayName('nombre.apellido.l@uni.pe', 'Nombre de Perfil'), 'Nombre de Perfil')
assert(model.validObservationAnchor(null))
assert(!model.validObservationAnchor({ kind: 'script', quote: 'x', targetId: '' }))
assert(!model.validObservationAnchor({ kind: 'text', quote: 'x'.repeat(1001), targetId: '' }))
const original = { id: 'note', text: 'Review', author: 'a@example.invalid', createdAt: new Date().toISOString(), status: 'pending', anchor: null, events: [] }
const replied = model.appendObservationEvent(original, 'reply', ' Response ', 'editor@example.invalid')
assert.equal(original.events.length, 0)
assert.equal(replied.events[0].text, 'Response')
assert.equal(replied.status, 'pending')
const deletedReply = model.deleteObservationReply(replied, replied.events[0].id, { email: 'editor@example.invalid', role: 'editor' })
assert.equal(deletedReply.events[0].kind, 'delete-reply')
assert(!JSON.stringify(deletedReply).includes('Response'), 'Deleting a reply must erase its text, not just hide it.')
assert.throws(() => model.deleteObservationReply(replied, replied.events[0].id, { email: 'other@example.invalid', role: 'editor' }))
assert.equal(model.deleteObservationReply(replied, replied.events[0].id, { email: 'admin@example.invalid', role: 'admin' }).events.length, 1)
const resolved = model.appendObservationEvent(replied, 'resolve', '', 'admin@example.invalid')
assert.equal(resolved.status, 'resolved')
assert.equal(model.appendObservationEvent(resolved, 'reopen', '', 'editor@example.invalid').status, 'pending')
assert.throws(() => model.appendObservationEvent(resolved, 'resolve', '', 'a'))
assert.throws(() => model.appendObservationEvent(original, 'reply', ' ', 'a'))
assert.throws(() => model.appendObservationEvent({ ...original, events: Array(200).fill({}) }, 'reply', 'x', 'a'))

let stored = null
let conflict = false
let fetches = 0
let profileReads = 0
let version = 1
let catalogFailure = false
const url = new URL('https://workspace.example.invalid/api/review-observations?chapter=01&slug=topic')
const session = { email: 'editor@example.invalid', uid: 'editor', role: 'editor', assignedChapters: ['01'] }
const api = load('src/pages/api/review-observations.ts', {
  '@/lib/server-session': { canEditChapter: (user, chapter) => user.role === 'admin' || user.assignedChapters.includes(chapter) },
  '@/lib/course-structure-store': { loadCourseCatalog: async () => { if (catalogFailure) throw Error('Unavailable'); return [{ number: '01', sections: [{ slug: 'topic' }] }] } },
  '@/lib/course-structure': { shortSectionSlug: section => section.slug },
  '@/lib/review-observations': model,
}, { fetch: async (target, options) => {
  fetches++
  assert.equal(options.headers.Authorization, 'Bearer isolated-token')
  if (target.includes('/users/')) { profileReads++; return Response.json({ fields: { displayName: { stringValue: 'Nombre de perfil disponible' } } }) }
  if (options.method === 'DELETE') {
    assert(target.includes('currentDocument.updateTime='))
    if (conflict) return Response.json({}, { status: 409 })
    stored = null; return new Response(null, { status: 204 })
  }
  if (options.method === 'POST') { stored = { ...JSON.parse(options.body), name: 'observations/note', updateTime: String(version) }; return Response.json(stored) }
  if (options.method === 'PATCH') {
    assert(target.includes('currentDocument.updateTime='), 'Updates must use concurrency preconditions')
    if (conflict) return Response.json({}, { status: 409 })
    stored = { ...stored, ...JSON.parse(options.body), updateTime: String(++version) }; return Response.json(stored)
  }
  return Response.json(target.includes('/observations?') ? { documents: stored ? [stored] : [] } : stored)
} })
async function call(method, body, user = session, extraHeaders = {}) {
  return api[method]({ url, locals: { session: user }, cookies: { get: () => undefined }, request: new Request(url, { method, headers: { Authorization: 'Bearer isolated-token', ...extraHeaders }, ...(method !== 'GET' ? { body: JSON.stringify(body) } : {}) }) })
}
assert.equal((await call('GET', null, null)).status, 401)
assert.equal((await call('GET', null, { ...session, assignedChapters: [] })).status, 403)
assert.equal(fetches, 0)
const administrator = { ...session, role: 'admin' }
assert.equal((await call('POST', { text: 'x', anchor: null }, session)).status, 403)
assert.equal(fetches, 0, 'An editor must be rejected before any Firestore write.')
assert.equal((await call('POST', { text: 'x', anchor: null }, administrator, { Origin: 'https://foreign.example.invalid' })).status, 403)
assert.equal((await call('POST', { text: 'x'.repeat(5001), anchor: null }, administrator)).status, 400)
const created = await call('POST', { text: 'Review', anchor: { kind: 'text', quote: 'Original', targetId: '' }, author: 'forged@example.invalid', status: 'resolved' }, administrator)
assert.equal(created.status, 201)
assert.equal(created.headers.get('Cache-Control'), 'private, no-store')
const item = await created.json()
assert.equal(item.author, session.email)
assert.equal(item.status, 'pending')
assert.equal((await (await call('GET')).json()).observations.length, 1)
assert.equal(profileReads, 0, 'Editor listing must not read other users profiles.')
const namedListing = await (await call('GET', null, administrator)).json()
assert.equal(namedListing.authorNames[session.email], 'Nombre de perfil disponible')
const replyResponse = await call('PATCH', { id: 'note', kind: 'reply', text: 'Response' })
assert.equal(replyResponse.status, 200)
const replyId = (await replyResponse.json()).events[0].id
assert.equal((await call('DELETE', { id: 'note', eventId: replyId }, { ...session, email: 'other@example.invalid' })).status, 403)
assert.equal((await call('DELETE', { id: 'note', eventId: replyId })).status, 200)
assert.equal((await call('DELETE', { id: 'note', eventId: replyId })).status, 409)
assert.equal((await call('DELETE', { id: 'note' }, { ...session, email: 'other@example.invalid' })).status, 403)
assert.equal((await call('PATCH', { id: 'note', kind: 'resolve' })).status, 403)
assert.equal((await call('PATCH', { id: 'note', kind: 'resolve' }, administrator)).status, 200)
assert.equal((await call('PATCH', { id: 'note', kind: 'reopen' })).status, 403)
assert.equal((await call('PATCH', { id: 'note', kind: 'reopen' }, administrator)).status, 200)
conflict = true
assert.equal((await call('PATCH', { id: 'note', kind: 'reply', text: 'Concurrent' })).status, 409)
assert.equal((await call('DELETE', { id: 'note' })).status, 409)
conflict = false
assert.equal((await call('DELETE', { id: 'note' }, { ...session, role: 'admin', email: 'admin@example.invalid' })).status, 200)
assert.equal((await call('PATCH', { id: '../other', kind: 'reply', text: 'x' })).status, 400)
catalogFailure = true
assert.equal((await call('GET')).status, 503)
console.log('PASS: private observation API, chapter access, author attribution, anchors, append-only model, replies, resolution, reopening and concurrent update protection (isolated storage).')
