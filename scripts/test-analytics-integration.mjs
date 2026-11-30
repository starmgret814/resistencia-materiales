import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'

assert(process.env.FIRESTORE_EMULATOR_HOST, 'Run only inside Firebase emulators:exec with a demo project.')
const host = process.env.FIRESTORE_EMULATOR_HOST
assert(/^(127\.0\.0\.1|localhost):\d+$/.test(host), 'The integration test must only contact a loopback emulator.')
const destination = `http://${host}/v1/projects/demo-mc361-permissions/databases/(default)/documents/platformAnalytics/`
const source = fs.readFileSync(new URL('../lib/analytics/server/store.ts', import.meta.url), 'utf8')
function loadStore() {
  const exports = {}
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports, URL, Buffer, AbortSignal, Date, Error, fetch: (url, init) => {
    const original = String(url)
    const commit = original.endsWith('/documents:commit')
    assert(commit || original.startsWith('https://firestore.googleapis.com/v1/projects/resistencia-materiales/databases/(default)/documents/platformAnalytics/'))
    const suffix = original.split('/platformAnalytics/')[1]
    const target = commit ? `http://${host}/v1/projects/demo-mc361-permissions/databases/(default)/documents:commit` : destination + suffix
    const body = commit ? JSON.parse(init.body) : null
    if (body) for (const write of body.writes) write.update.name = write.update.name.replace('projects/resistencia-materiales/', 'projects/demo-mc361-permissions/')
    // Emulator owner is for REST/CAS behavior only. Role rules are tested separately with real test identities.
    return fetch(target, { ...init, ...(body ? { body: JSON.stringify(body) } : {}), headers: { ...init.headers, Authorization: 'Bearer owner' } }).then(async response => {
      if (!response.ok && ![409, 412].includes(response.status)) {
        const body = await response.clone().json()
        if (body.error?.status !== 'FAILED_PRECONDITION') console.log(JSON.stringify({ emulatorHTTP: response.status, errorCode: body.error?.status, message: body.error?.message?.slice(0, 200) }))
      }
      return response
    })
  } })
  return exports
}
const first = loadStore()
const second = loadStore()
const store = new first.AnalyticsStore('isolated-test')
const id = `test-${randomUUID()}`
const cacheId = `${id}-cache`
try {
  const version = await store.write(id, { data: null }, null)
  assert.equal(typeof version, 'string')
  assert.equal((await store.read(id)).version, version)
  assert.equal(await store.write(id, { lost: true }, null), null, 'Create-if-absent must reject an existing document.')
  const updated = await store.write(id, { changed: true }, version)
  assert.equal(typeof updated, 'string')
  assert.notEqual(updated, version)
  assert.equal(await store.write(id, { lost: true }, version), null, 'A stale updateTime must reject overwrites.')
  let externalReads = 0
  const load = async () => { externalReads++; await delay(150); return { observed: 42 } }
  const concurrent = await Promise.all([first.cached(store, cacheId, 'range', load), second.cached(new second.AnalyticsStore('test'), cacheId, 'range', load)])
  assert.equal(externalReads, 1, 'Independent server instances must share a Firestore lease.')
  assert(concurrent.some(result => result.data?.observed === 42))
  assert.equal((await second.cached(store, cacheId, 'range', load)).data.observed, 42)
  assert.equal(externalReads, 1, 'Reading a fresh cache must not call the external provider.')
  const changedCredentials = await first.cached(store, cacheId, 'range', async () => ({ observed: 84 }), 3600000, 'new-configuration')
  assert.equal(changedCredentials.data.observed, 84)
  console.log('PASS: actual Firestore REST persistence, create/update preconditions, two-instance lease, bounded external reads and credential-change cache invalidation in demo emulator only.')
} finally {
  await Promise.all([id, cacheId].map(item => fetch(destination + item, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })))
}
