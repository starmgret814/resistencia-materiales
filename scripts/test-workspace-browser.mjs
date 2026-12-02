// Isolated browser fixture: real editor/header/components, in-memory persistence, no production requests.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'

const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, '.tmp/workspace-validation')
fs.mkdirSync(output, { recursive: true })
const require = createRequire(import.meta.url)
const astroRequire = createRequire(require.resolve('astro/package.json'))
const { build } = astroRequire('esbuild')
const { transform } = astroRequire('@astrojs/compiler')
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib/chapters.json'), 'utf8'))
const markdown = fs.readFileSync(path.join(root, 'src/content/resistencia/01-esfuerzos-falla/subtema-inicial/index.mdx'), 'utf8')
let record = { schemaVersion: 2, chapterId: '01', slug: 'subtema-inicial', title: 'Concepto de esfuerzo', contentMarkdown: markdown, authorEmail: 'editor@example.invalid', status: 'draft' }
let notes = [], noteWrites = 0, draftWrites = 0, failure = false
const session = { email: 'ana.perez.l@uni.edu.pe', role: 'admin', assignedChapters: [], displayName: 'Ana Pérez López' }
const fixtures = {
  firebase: `export const db={};export const auth={authStateReady:async()=>{},currentUser:{email:'ana.perez.l@uni.edu.pe',getIdToken:async()=> 'isolated-token'}};`,
  firestore: `export const doc=(_, ...parts)=>parts.join('/');export const collection=()=>({});export const query=value=>value;export const where=()=>({});export const limit=()=>({});export function onSnapshot(_,options,callback){let active=true;Promise.resolve().then(()=>{if(active)callback({size:0,docs:[],metadata:{fromCache:false}})});return()=>{active=false}};export const getDocs=async()=>({docs:[],forEach(){}});export const setDoc=async()=>{throw Error('Fixture writes disabled')};export const deleteDoc=setDoc;export async function getDoc(ref){const data=await(await fetch('/fixture-draft')).json();return {exists:()=>true,data:()=>ref==='course/chapters'?{list:${JSON.stringify(catalog)}}:data}};export const getDocFromServer=getDoc;export async function runTransaction(_,task){let pending;await task({get:getDoc,set:(_,data)=>{pending=data}});if(pending)await fetch('/fixture-draft',{method:'POST',body:JSON.stringify(pending)});}`,
  fireauth: `export const onAuthStateChanged=(auth,callback)=>{let active=true;Promise.resolve().then(()=>{if(active)callback(auth.currentUser)});return()=>{active=false}};`,
  image: `export async function uploadCourseImage(){throw Error('Uploads disabled in isolated fixture')}`,
  monaco: `import React from 'react';export default function Editor(){return React.createElement('div',{'data-isolated-monaco':true},'Editor de código omitido en la prueba sin red')}export const DiffEditor=Editor;`,
}
await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import Editor from './components/content-editor';import Dashboard from './components/dashboard';import Users from './components/user-management';import Requests from './components/requests-dashboard';import Exams from './components/exam-management';const session={...${JSON.stringify(session)},...(new URLSearchParams(location.search).get('role')==='editor'?{role:'editor',assignedChapters:['01']}:{})};createRoot(document.getElementById('app')).render(location.pathname.includes('/edit')?<Editor session={session} initialChapter="01" initialSlug="subtema-inicial"/>:location.pathname.endsWith('/collaborators')?<Users currentUserEmail={session.email}/>:location.pathname.endsWith('/requests')?<Requests/>:location.pathname.endsWith('/exams')?<Exams/>:<Dashboard session={session}/>);`, resolveDir: root, loader: 'tsx' }, outfile: path.join(output, 'fixture.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', define: { 'process.env.NODE_ENV': '"production"' }, plugins: [{ name: 'isolated-persistence', setup(builder) {
  builder.onResolve({ filter: /^(firebase\/firestore|firebase\/auth|@\/lib\/firebase|\.\/firebase|@\/lib\/image-upload|@monaco-editor\/react)$/ }, args => ({ path: args.path === 'firebase/firestore' ? 'firestore' : args.path === 'firebase/auth' ? 'fireauth' : args.path.includes('image-upload') ? 'image' : args.path === '@monaco-editor/react' ? 'monaco' : 'firebase', namespace: 'fixture' }))
  builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: fixtures[args.path], loader: 'js', resolveDir: root }))
} }], logLevel: 'silent' })
const headerSource = fs.readFileSync(path.join(root, 'src/components/WorkspaceHeader.astro'), 'utf8').replace(/<script>[\s\S]*?<\/script>/g, '')
const compiledHeader = await transform(headerSource, { filename: path.join(root, 'src/components/WorkspaceHeader.astro') })
// Astro's Vite plugin removes compiler metadata; reproduce that step for this standalone fixture.
const headerCode = compiledHeader.code.replace(/createMetadata as \$\$createMetadata,?/, '') + '\nfunction $$createMetadata(){return {}}'
await build({ stdin: { contents: headerCode, resolveDir: root, loader: 'ts' }, outfile: path.join(output, 'header.mjs'), bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent' })
const Header = (await import(pathToFileURL(path.join(output, 'header.mjs')).href)).default
const container = await AstroContainer.create()
const header = await container.renderToString(Header, { props: { session }, request: new Request('http://localhost/workspace-mc361/content/chapters/01/edit?slug=subtema-inicial') })
const moduleHeaders = new Map()
for (const module of ['exams', 'collaborators', 'requests', 'analytics']) {
  const markup = await container.renderToString(Header, { props: { session }, request: new Request(`http://localhost/workspace-mc361/management/${module}`) })
  moduleHeaders.set(module, markup)
  assert(markup.includes(`href="/workspace-mc361/management/${module}" data-astro-reload aria-current="page"`), `Active navigation missing for ${module}`)
}
const editorHeader = await container.renderToString(Header, { props: { session: { ...session, role: 'editor', assignedChapters: ['01'] } }, request: new Request('http://localhost/workspace-mc361/content/chapters/01/edit') })
assert(!editorHeader.includes('href="/workspace-mc361/management/'), 'Editor navigation must not expose administration modules.')
const assets = path.join(root, '.vercel/output/static/_astro')
const styles = fs.readdirSync(assets).filter(name => name.endsWith('.css')).map(name => `<link rel="stylesheet" href="/_astro/${name}">`).join('')
const server = createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost')
  response.setHeader('Cache-Control', 'no-store')
  if (url.pathname === '/fixture.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(fs.readFileSync(path.join(output, 'fixture.js'))); return }
  if (url.pathname.startsWith('/_astro/')) { const file = path.join(assets, path.basename(url.pathname)); if (!fs.existsSync(file)) { response.writeHead(404); response.end(); return } response.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'application/octet-stream'); response.end(fs.readFileSync(file)); return }
  if (url.pathname.startsWith('/api/') || url.pathname === '/fixture-draft') {
    response.setHeader('Content-Type', 'application/json')
    let raw = ''; for await (const chunk of request) raw += chunk
    const body = raw ? JSON.parse(raw) : null
    if (url.pathname === '/fixture-draft') { if (body) { draftWrites++; record = { ...record, ...body } } response.end(JSON.stringify(record)); return }
    if (url.pathname === '/api/problem-offset') { response.end('{"offset":0}'); return }
    if (url.pathname === '/api/mdx') { response.end(JSON.stringify({ content: markdown })); return }
    if (url.pathname === '/api/content-review') { response.end(JSON.stringify({ chapterId: '01', slug: 'subtema-inicial', fullSlug: catalog[0].sections[0].slug, sectionTitle: record.title, revision: 'a'.repeat(64), headingPrefix: '1.1', problemOffset: 0, published: { ...record, contentMarkdown: markdown.replace('Las cargas aplicadas', 'Las cargas externas aplicadas') }, draft: record })); return }
    if (url.pathname === '/api/review-observations') {
      if (request.method !== 'GET' && failure) { response.writeHead(503); response.end(JSON.stringify({ error: 'Isolated connection failure' })); return }
      if (request.method === 'POST') { noteWrites++; const item = { ...body, id: crypto.randomUUID(), status: 'pending', events: [], author: session.email, createdAt: new Date().toISOString() }; notes.unshift(item); response.end(JSON.stringify(item)); return }
      if (request.method === 'PATCH') { noteWrites++; const item = notes.find(item => item.id === body.id); item.events.push({ ...body, id: crypto.randomUUID(), author: session.email, at: new Date().toISOString() }); if (body.kind !== 'reply') item.status = body.kind === 'resolve' ? 'resolved' : 'pending'; response.end(JSON.stringify(item)); return }
      if (request.method === 'DELETE') { noteWrites++; const item = notes.find(item => item.id === body.id); if (!body.eventId) { notes = notes.filter(note => note.id !== body.id); response.end(JSON.stringify({ deletedId: body.id })); return } item.events = [...item.events.filter(event => event.id !== body.eventId), { id: crypto.randomUUID(), kind: 'delete-reply', text: '', author: session.email, at: new Date().toISOString(), targetId: body.eventId }]; response.end(JSON.stringify(item)); return }
      response.end(JSON.stringify({ observations: notes, nextPage: '' })); return
    }
    response.end('{}'); return
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(`<!doctype html><html lang="es" class="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<body data-workspace="true">${url.searchParams.get('role') === 'editor' ? editorHeader : moduleHeaders.get(url.pathname.split('/').at(-1)) || header}${url.pathname.includes('/edit') ? '<div id="app"></div>' : url.pathname.endsWith('/exams') ? '<main class="mx-auto max-w-6xl px-4 py-6 sm:px-6"><div id="app"></div></main>' : '<main><div id="app"></div></main>'}<script src="/fixture.js"></script></body></html>`)
})
const browserPath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(file => fs.existsSync(file))
assert(browserPath, 'Chromium is required for visual verification.')
const profile = fs.mkdtempSync(path.join(output, 'browser-profile-'))
let browser, socket
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  browser = spawn(browserPath, ['--headless=new', '--no-first-run', '--disable-gpu', '--disable-background-networking', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await delay(100)
  assert(fs.existsSync(portFile), 'Browser startup failed.')
  const pages = await (await fetch(`http://127.0.0.1:${fs.readFileSync(portFile, 'utf8').split('\n')[0]}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }))
  let counter = 0; const pending = new Map(), errors = []
  socket.addEventListener('message', event => { const data = JSON.parse(event.data); if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text); const task = pending.get(data.id); if (!task) return; clearTimeout(task.timeout); pending.delete(data.id); data.error ? task.reject(new Error(data.error.message)) : task.resolve(data.result) })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++counter; const timeout = setTimeout(() => reject(new Error(`Browser timeout: ${method}`)), 15000); pending.set(id, { resolve, reject, timeout }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => { const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value }
  const waitFor = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await delay(100) } throw new Error(`UI condition failed: ${expression}\n${errors.join('\n')}`) }
  const pointerClick = async expression => {
    const point = await evaluate(`(()=>{const element=${expression};if(!element)throw Error('Visible click target not found');let rect=element.getBoundingClientRect();const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);if(rect.top<0||rect.bottom>innerHeight||!hit||!element.contains(hit))element.scrollIntoView({block:'center'});rect=element.getBoundingClientRect();return{x:rect.x+rect.width/2,y:rect.y+rect.height/2};})()`)
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point })
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point })
  }
  const click = text => pointerClick(`[...(document.querySelector('dialog[open]')||document).querySelectorAll('button')].find(button=>button.textContent.trim()===${JSON.stringify(text)}&&button.getClientRects().length&&!button.disabled)`)
  const clickSelector = selector => pointerClick(`[...document.querySelectorAll(${JSON.stringify(selector)})].find(element=>element.getClientRects().length&&!element.disabled)`)
  const type = async (selector, text) => {
    await waitFor(`document.querySelector(${JSON.stringify(selector)}) instanceof HTMLTextAreaElement`)
    return evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  }
  const screenshot = async name => { const result = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(output, name), Buffer.from(result.data, 'base64')) }
  await command('Page.enable'); await command('Runtime.enable'); await command('Network.enable'); await command('Network.setBlockedURLs', { urls: ['https://*'] })
  await command('Emulation.setDeviceMetricsOverride', { width: 1800, height: 1000, deviceScaleFactor: 1, mobile: false })
  const fixtureUrl = `http://127.0.0.1:${server.address().port}/workspace-mc361/content/chapters/01/edit?slug=subtema-inicial`
  await command('Page.navigate', { url: fixtureUrl })
  await waitFor('document.querySelector(".editor-preview-content h1") !== null')
  assert.equal(await evaluate('document.querySelectorAll(".workspace-section-nav a").length'), 5)
  assert.equal(await evaluate('document.querySelector(".workspace-section-nav [aria-current=page]").textContent.trim()'), 'Contenido')
  assert.equal(await evaluate('document.querySelector("#editor-course-panel").hidden'), false)
  assert.equal(await evaluate('document.querySelector("#editor-notes-panel").hidden'), false)
  const panels = '["#editor-course-panel","#editor-notes-panel"].map(selector => document.querySelector(selector).hidden)'
  for (const mode of ['Vista dividida', 'Editar']) {
    await click(mode)
    await waitFor(`(${panels}).every(Boolean)`)
    await click('Lectura')
    await waitFor(`(${panels}).every(hidden => !hidden)`)
  }
  await clickSelector('[aria-controls="editor-notes-panel"]')
  await click('Vista dividida')
  await click('Lectura')
  assert.deepEqual(await evaluate(panels), [false, true], 'Reading respects an explicitly closed panel.')
  await clickSelector('[aria-controls="editor-notes-panel"]')
  await waitFor(`(${panels}).every(hidden => !hidden)`)
  await clickSelector('[data-workspace-account] > summary')
  assert(await evaluate('(()=>{const button=document.querySelector("[data-workspace-logout]");const rect=button.getBoundingClientRect();return button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))})()'), 'The account menu must remain above the document toolbar.')
  await clickSelector('[data-workspace-account] > summary')
  assert(await evaluate('document.querySelector(".editor-canvas").getBoundingClientRect().top <= 110'), 'The desktop editor must use just the global band and document bar.')
  const treeBefore = await evaluate('document.querySelector("#editor-course-panel").getBoundingClientRect().width')
  const handle = await evaluate(`(()=>{const rect=document.querySelector('[role="separator"][aria-controls="editor-course-panel"]').getBoundingClientRect();return{x:rect.x+rect.width/2,y:rect.y+100}})()`)
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: handle.x, y: handle.y })
  await command('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...handle })
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', button: 'left', buttons: 1, x: handle.x + 32, y: handle.y })
  await command('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, x: handle.x + 32, y: handle.y })
  await evaluate('new Promise(requestAnimationFrame)')
  fs.writeFileSync(path.join(output, 'resize-results.json'), JSON.stringify(await evaluate(`({before:${treeBefore},after:document.querySelector('#editor-course-panel').getBoundingClientRect().width,storedWidth:document.querySelector('[role="separator"]').getAttribute('aria-valuenow')})`), null, 2))
  await waitFor(`document.querySelector('#editor-course-panel').getBoundingClientRect().width >= ${treeBefore + 24}`)
  await evaluate(`document.querySelector('[role="separator"][aria-controls="editor-notes-panel"]').focus()`)
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 })
  await waitFor(`document.querySelector('[role="separator"][aria-controls="editor-notes-panel"]').getAttribute('aria-valuenow') === '336'`)
  await evaluate('document.querySelector(".editor-preview-content h2").focus()')
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77, modifiers: 3 })
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'm', code: 'KeyM', windowsVirtualKeyCode: 77, modifiers: 3 })
  await waitFor('document.querySelector(".observation-composer") !== null')
  await click('Cancelar')
  await clickSelector('[aria-label="Agregar nota"]'); await type('.observation-composer textarea', 'Revisar la claridad de la explicación.'); await click('Guardar nota')
  await waitFor('document.querySelectorAll(".observation-card").length===1')
  assert.equal(await evaluate('document.querySelector(".observation-card strong").textContent'), 'Ana Pérez López')
  assert.equal(draftWrites, 0, 'Commenting must not save or publish academic content.')
  await evaluate('document.querySelector(".observation-card > details > summary").click()')
  await click('Responder'); await type('.observation-card textarea', 'He revisado el párrafo.'); await click('Enviar respuesta')
  await waitFor('document.querySelectorAll(".observation-history li").length===1')
  await clickSelector('.observation-card .workspace-secondary-actions > summary'); await click('Resolver observación'); await waitFor('document.querySelector(".observation-card").dataset.status==="resolved"')
  await evaluate('document.querySelectorAll(".observation-filters button")[1].click()')
  await waitFor('document.querySelectorAll(".observation-card").length===0')
  await evaluate('document.querySelectorAll(".observation-filters button")[2].click()')
  await waitFor('document.querySelectorAll(".observation-card").length===1')
  await evaluate('document.querySelectorAll(".observation-filters button")[0].click()')
  await clickSelector('.observation-card .workspace-secondary-actions > summary'); await click('Reabrir observación'); await waitFor('document.querySelector(".observation-card").dataset.status==="pending"')
  await evaluate('document.querySelector(".observation-element-picker summary").click()')
  await waitFor('document.querySelectorAll(".observation-element-picker > div button").length > 0')
  assert(await evaluate('[...document.querySelectorAll(".observation-element-picker > div button")].some(button=>button.textContent.includes("Ecuación"))'))
  await evaluate('document.querySelector(".observation-element-picker summary").click()')
  await evaluate(`(()=>{const p=document.querySelector('.editor-preview-content p:not(.chapter-context-label):not(.chapter-context-name)');const range=document.createRange();range.selectNodeContents(p);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);p.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));})()`)
  await waitFor('document.querySelector(".observation-context-action") !== null')
  await click('Comentar selección'); await type('.observation-composer textarea', 'Aclarar este fragmento.'); failure = true; await click('Guardar nota')
  await waitFor('document.querySelector(".workspace-panel-error") !== null')
  assert.equal(await evaluate('document.querySelector(".observation-composer textarea").value'), 'Aclarar este fragmento.')
  failure = false; await click('Guardar nota'); await waitFor('document.querySelectorAll(".observation-card").length===2')
  await evaluate('document.querySelector(".observation-anchor").click()')
  await waitFor('document.querySelector("[data-observation-highlight]") !== null')
  const savedQuote = notes[0].anchor.quote
  notes[0].anchor.quote = 'Referencia ausente en la lectura actual'
  await clickSelector('[aria-label="Actualizar observaciones"]')
  await waitFor('document.querySelector(".observation-anchor")?.textContent.includes("Referencia ausente")')
  await clickSelector('.observation-anchor')
  await waitFor('document.querySelector(".editor-format-notice")?.textContent.includes("ya no coincide")')
  notes[0].anchor.quote = savedQuote
  await clickSelector('[aria-label="Actualizar observaciones"]')
  await waitFor('!document.querySelector(".observation-anchor")?.textContent.includes("Referencia ausente")')
  await clickSelector('.observation-anchor')
  await waitFor('document.querySelector("[data-observation-highlight]") !== null')
  await screenshot('1800-editor-anchored.png')
  await waitFor('document.querySelector("[data-observation-highlight]") === null')
  await screenshot('1800-editor.png')
  const dimensions = []
  for (const width of [1440, 1280, 768, 390]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 500 })
    if (width <= 1100) await clickSelector('.editor-mobile-view > summary')
    await click('Lectura')
    if (!await evaluate('document.querySelector("#editor-notes-panel").hidden')) await evaluate(`document.querySelector('[aria-label="Contraer observaciones"]').click()`)
    const dimension = await evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth,canvas:document.querySelector(".editor-canvas").getBoundingClientRect().width})')
    dimensions.push(dimension)
    await screenshot(`${width}-editor.png`)
    assert(dimension.scroll <= width + 1, `Document overflow at ${width}: ${dimension.scroll}`)
    assert(dimension.canvas >= Math.min(600, width - 24), `Reading canvas too narrow at ${width}`)
    await evaluate('document.querySelector("[aria-controls=editor-notes-panel]").click()')
    await waitFor('!document.querySelector("#editor-notes-panel").hidden')
    await screenshot(`${width}-notes.png`)
    assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true)
  }
  await waitFor('document.querySelector("[data-observation-highlight]") === null')
  await evaluate(`document.querySelector('[aria-label="Contraer observaciones"]').click()`)
  await clickSelector('.observation-element-picker > summary')
  await clickSelector('.observation-element-picker > div button')
  await waitFor('document.querySelector(".observation-composer") !== null')
  await click('Cancelar')
  await evaluate(`document.querySelector('[aria-label="Contraer observaciones"]').click()`)
  await evaluate('window.__workspaceReloadSentinel = true')
  await command('Page.reload')
  await waitFor('!window.__workspaceReloadSentinel && document.querySelector(".editor-preview-content h1") !== null && document.querySelector("#editor-notes-panel") !== null')
  assert.equal(await evaluate('document.querySelector("#editor-notes-panel").hidden'), true, 'Panel preference should survive a reload.')
  assert.equal(await evaluate(`document.querySelector('.editor-layout').style.getPropertyValue('--editor-tree-width')`), '264px', 'Panel width should survive a reload.')
  assert.equal(noteWrites, 5)
  notes[1].events.push(...Array.from({ length: 16 }, (_, index) => ({ id: crypto.randomUUID(), kind: 'reply', text: `Contexto de prueba ${index + 1}`, author: session.email, at: new Date().toISOString() })))
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await evaluate('document.querySelector("[aria-controls=editor-notes-panel]").click()')
  await waitFor('!document.querySelector("#editor-notes-panel").hidden && document.querySelectorAll(".observation-card").length===2')
  await clickSelector('[aria-label="Actualizar observaciones"]')
  await waitFor('document.querySelectorAll(".observation-history li").length===19')
  await evaluate('document.querySelectorAll(".observation-card")[1].querySelector(":scope > details > summary").click()')
  await clickSelector('.observation-history .workspace-secondary-actions > summary')
  await clickSelector('.observation-delete-reply')
  await waitFor('document.querySelector(".observation-delete-dialog[open]") !== null')
  assert(await evaluate('(()=>{const rect=document.querySelector("dialog[open]").getBoundingClientRect();return rect.top>=0&&rect.bottom<=innerHeight})()'), 'Deletion confirmation must be visible even with a long history.')
  await screenshot('delete-reply-confirmation.png')
  failure = true; await click('Eliminar')
  await waitFor('document.querySelector("dialog[open] [role=alert]") !== null')
  await screenshot('delete-reply-error.png')
  failure = false; await click('Eliminar'); await waitFor('document.querySelector("dialog[open]") === null')
  await waitFor('document.activeElement?.classList.contains("observation-reply-action")')
  assert(!JSON.stringify(notes).includes('He revisado el párrafo.'), 'Removed reply text must no longer exist in persistence.')
  await clickSelector('.observation-card .workspace-secondary-actions summary')
  await waitFor('document.querySelector(".observation-card .workspace-secondary-actions").open')
  const menuAlignment = await evaluate(`(()=>{const button=document.querySelector('.observation-card [title="Eliminar observación"]');const icon=button.querySelector('svg').getBoundingClientRect();const label=button.querySelector('span').getBoundingClientRect();return Math.abs(icon.top+icon.height/2-label.top-label.height/2)})()`)
  assert(menuAlignment <= 2, 'Delete icon and label should align in one row.')
  await screenshot('observation-delete-menu.png')
  await clickSelector('.observation-card [title="Eliminar observación"]')
  await waitFor('document.querySelector("dialog[open]") !== null')
  await click('Eliminar'); await waitFor('document.querySelectorAll(".observation-card").length===1')
  assert.equal(noteWrites, 7)
  await click('Revisar cambios')
  await waitFor('document.querySelectorAll(".content-review .course-preview-frame").length===2')
  assert(await evaluate('document.querySelector(".content-review-header").getBoundingClientRect().bottom <= 115'), 'Comparison should share the compact command band.')
  await clickSelector('[aria-label="Opciones de comparación"]')
  assert(await evaluate('document.querySelector(".content-review .workspace-switch") !== null'))
  await clickSelector('[aria-label="Opciones de comparación"]')
  assert(!await evaluate('[...document.querySelectorAll(".content-review button")].some(button=>button.textContent.includes("Leer propuesta"))'))
  await screenshot('1440-comparison.png')
  await click('Editar contenido'); await waitFor('document.querySelector(".editor-canvas-writing") !== null && !document.querySelector(".content-review")')
  await clickSelector('.editor-more-actions > summary')
  await click('Renombrar subtema')
  await waitFor(`document.activeElement === document.querySelector('[aria-label="Nombre del subtema"]')`)
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor('document.querySelector(".editor-pane-heading").hidden')
  assert.equal(draftWrites, 0, 'Canceling a title edit must not save or publish content.')
  await command('Page.navigate', { url: fixtureUrl + '&role=editor' })
  await waitFor('document.querySelector("[data-editor-role=editor] .editor-canvas-split") !== null')
  assert.equal(await evaluate('document.querySelector("#editor-course-panel")'), null)
  assert.equal(await evaluate('document.querySelector("#editor-notes-panel").hidden'), true)
  await screenshot('1440-collaborator.png')
  const canvasWidth = await evaluate('document.querySelector(".editor-canvas").getBoundingClientRect().width')
  await evaluate('document.querySelector("[aria-controls=editor-notes-panel]").click()')
  await waitFor('!document.querySelector("#editor-notes-panel").hidden')
  assert(!await evaluate('[...document.querySelectorAll("button")].some(button=>button.textContent.trim()==="Agregar nota")'))
  assert.equal(await evaluate('document.querySelector(".observation-resolve")'), null)
  assert.equal(await evaluate('document.querySelector(".observation-element-picker")'), null)
  assert.equal(await evaluate('document.querySelector(".editor-canvas").getBoundingClientRect().width'), canvasWidth, 'Optional collaborator notes must not shrink the writing canvas.')
  await screenshot('1440-collaborator-notes.png')
  await evaluate(`document.querySelector('[aria-label="Contraer observaciones"]').click()`)
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-controls")'), 'editor-notes-panel')
  await evaluate('document.querySelector(".editor-document-picker > summary").click()')
  await waitFor('document.activeElement === document.querySelector(".editor-document-search input")')
  const focus = await evaluate('({outline:getComputedStyle(document.activeElement).outlineStyle,shadow:getComputedStyle(document.activeElement).boxShadow,border:getComputedStyle(document.querySelector(".editor-document-search")).borderColor})')
  assert.equal(focus.outline, 'none'); assert.equal(focus.shadow, 'none'); assert.equal(focus.border, 'rgb(139, 0, 0)')
  await screenshot('1440-collaborator-picker-focus.png')
  await evaluate('document.querySelector(".editor-document-picker > summary").click()')
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true })
  await screenshot('390-collaborator.png')
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true)
  await command('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true })
  await clickSelector('.editor-document-picker > summary')
  await waitFor('document.querySelector(".editor-document-picker").open')
  assert(await evaluate('(()=>{const rect=document.querySelector(".editor-document-picker-panel").getBoundingClientRect();return rect.top>=0&&rect.bottom<=innerHeight})()'), 'The topic picker must remain inside a short landscape viewport.')
  await screenshot('844-landscape-picker.png')
  await click('Cerrar')
  await waitFor('!document.querySelector(".editor-document-picker").open')
  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false })
  await command('Page.navigate', { url: fixtureUrl.replace('/01/edit?slug=subtema-inicial', '') })
  await waitFor(`document.querySelector('.workspace-chapter-card') !== null && document.querySelector('[title="Crear capítulo"]')?.disabled === false`)
  await evaluate('document.querySelector(".workspace-secondary-actions summary").click();document.querySelector(".workspace-secondary-actions summary").focus()')
  await screenshot('1440-chapter-menu.png')
  assert.equal(await evaluate('document.querySelector(".workspace-chapter-card").style.overflow'), '')
  assert.notEqual(await evaluate('getComputedStyle(document.querySelector(".workspace-chapter-card")).overflow'), 'hidden', 'Chapter menus must not be clipped by their card.')
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor('!document.querySelector(".workspace-secondary-actions").open')
  for (const module of ['collaborators', 'requests', 'exams']) {
    await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/workspace-mc361/management/${module}` })
    await waitFor('document.querySelector("[data-workspace-module]") !== null')
    await waitFor('![...document.querySelectorAll("[role=status]")].some(element=>element.textContent.includes("Cargando"))')
    for (const width of [1440, 390]) {
      await command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 500 })
      await screenshot(`${width}-${module}.png`)
      assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), true, `Module overflow: ${module} at ${width}`)
    }
  }
  assert.equal(errors.length, 0, errors.join('\n'))
  fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify({ fixture: 'isolated persistence; actual course Markdown, editor shell, panels and header markup; remote Monaco and header account scripts excluded', dimensions, noteWrites, draftWrites, errors }, null, 2))
  console.log('PASS: both roles in Chromium at 1800/1440/1280/768/390px, private notes, institutional names, author/admin deletion, comparison exits, optional collaborator drawer, selector and field-border focus. No production writes. Screenshots in .tmp/workspace-validation/.')
} finally { socket?.close(); browser?.kill(); await new Promise(resolve => server.close(resolve)) }
