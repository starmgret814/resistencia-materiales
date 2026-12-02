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
const output = path.join(root, '.tmp/equation-picker-validation')
fs.mkdirSync(output, { recursive: true })
const require = createRequire(import.meta.url)
const astroRequire = createRequire(require.resolve('astro/package.json'))
const { build } = astroRequire('esbuild')
const { transform } = astroRequire('@astrojs/compiler')
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib/chapters.json'), 'utf8'))
catalog[3].sections.push({id:'4.98',title:'Sin ecuaciones',slug:'04/empty'},{id:'4.99',title:'Sin publicar',slug:'04/unpublished'})
const markdown = fs.readFileSync(path.join(root, 'src/content/resistencia/01-esfuerzos-falla/subtema-inicial/index.mdx'), 'utf8')
const storedMarkdown = markdown + '\n\nConsulta la [ecuación (4.1.9)](#eq-4.1.9) y la [ecuación (4.1.10)](#eq-4.1.10).\n\n<Formula number="4.1.9">$$x=1$$</Formula>\n\n<Formula number="4.1.10">$$y=2$$</Formula>'
let record = { schemaVersion: 2, chapterId: '01', slug: 'subtema-inicial', title: 'Concepto de esfuerzo', contentMarkdown: storedMarkdown, publishedContent: storedMarkdown, authorEmail: 'editor@example.invalid', status: 'draft' }
let notes = [], noteWrites = 0, draftWrites = 0, failure = false
const session = { email: 'ana.perez.l@uni.edu.pe', role: 'admin', assignedChapters: [], displayName: 'Ana Pérez López' }
const fixtures = {
  firebase: `export const db={};export const auth={authStateReady:async()=>{},currentUser:{email:'ana.perez.l@uni.edu.pe',getIdToken:async()=> 'isolated-token'}};`,
  firestore: `export const doc=(_, ...parts)=>parts.join('/');export const collection=()=>({});export const query=value=>value;export const where=()=>({});export const getDocs=async()=>({docs:[],forEach(){}});export const setDoc=async()=>{throw Error('Fixture writes disabled')};export const deleteDoc=setDoc;export async function getDoc(ref){const data=await(await fetch('/fixture-draft')).json();return {exists:()=>true,data:()=>ref==='course/chapters'?{list:${JSON.stringify(catalog)}}:data}};export const getDocFromServer=getDoc;export async function runTransaction(_,task){let pending;await task({get:getDoc,set:(_,data)=>{pending=data}});if(pending)await fetch('/fixture-draft',{method:'POST',body:JSON.stringify(pending)});}`,
  fireauth: `export const onAuthStateChanged=(auth,callback)=>{let active=true;Promise.resolve().then(()=>{if(active)callback(auth.currentUser)});return()=>{active=false}};`,
  image: `export async function uploadCourseImage(){throw Error('Uploads disabled in isolated fixture')}`,
  monaco: `import React,{useEffect,useRef}from'react';export default function Editor({defaultValue,onMount,onChange}){const area=useRef();useEffect(()=>{const el=area.current;const undo=[],redo=[];const model={getValue:()=>el.value,getValueInRange:range=>el.value.slice(range.startColumn-1,range.endColumn-1),getFullModelRange:()=>({startLineNumber:1,startColumn:1,endLineNumber:1,endColumn:el.value.length+1})};const editor={getModel:()=>model,getSelection:()=>({startLineNumber:1,startColumn:el.selectionStart+1,endLineNumber:1,endColumn:el.selectionEnd+1}),pushUndoStop(){},saveViewState:()=>null,restoreViewState(){},layout(){},focus:()=>el.focus(),executeEdits:(_,edits)=>{undo.push(el.value);redo.length=0;const {range,text}=edits[0];el.value=el.value.slice(0,range.startColumn-1)+text+el.value.slice(range.endColumn-1);onChange(el.value)},trigger:(_,cmd)=>{const from=cmd==='undo'?undo:redo;const to=cmd==='undo'?redo:undo;if(from.length){to.push(el.value);el.value=from.pop();onChange(el.value)}}};window.__fixtureEditor=editor;onMount(editor,{editor:{setTheme(){}}})},[]);return React.createElement('textarea',{'aria-label':'Fixture Markdown',ref:area,defaultValue,style:{width:'100%',height:'100%'}})}export const DiffEditor=Editor;`,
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
    if (url.pathname === '/api/course-equations') {
      const section=url.searchParams.get('section');
      if (section?.includes('unpublished')) {response.writeHead(404);response.end('{}');return}
      response.end(JSON.stringify({equations:section?.includes('empty')?[]:[{id:'eq-axial',number:'4.5.1',latex:String.raw`\sigma=\frac{N}{A}`,label:'Esfuerzo axial'}]}));return
    }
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
  await click('Editar')
  assert(await evaluate('document.querySelector("textarea").value.includes(\'<EqRef section="1.1" eq="4.1.9" /> y la <EqRef section="1.1" eq="4.1.10" />\')'))
  assert(await evaluate('document.querySelector(".editor-source-status").textContent.includes("Guarda el avance")'))
  assert(await evaluate('document.querySelector("textarea").value.includes(\'<Formula number="true" id="eq-4.1.9">\')'))
  await clickSelector('button[aria-label="Fórmula"]')
  assert(await evaluate('/<Formula number="true" label="" id="eq-f-[0-9a-f]+">/.test(document.querySelector("textarea").value)'))
  await clickSelector('button[aria-label="Deshacer"]')
  assert.equal(record.contentMarkdown, storedMarkdown, 'Opening the editor migrates its working copy without writing to storage.')
  await evaluate('document.querySelector(".editor-equation-reference-button").scrollIntoView({block:"center"});document.querySelector("textarea").setSelectionRange(7,7)')
  const original = await evaluate('document.querySelector("textarea").value')
  await clickSelector('.editor-equation-reference-button')
  await waitFor('document.querySelector(".equation-picker") !== null')
  assert(await evaluate('document.activeElement === document.querySelector(".equation-picker [role=combobox]")'))
  assert(await evaluate('document.querySelector(".content-editor").closest("[inert]") !== null'), 'The editor stays inert while selecting.')
  assert.equal(await evaluate('document.querySelector(".editor-equation-reference-button").textContent'), '', 'Toolbar access is an icon with an accessible name.')
  assert.equal(await evaluate('document.querySelector(".equation-picker select")'), null, 'The picker uses the platform controls, not native selects.')
  await clickSelector('.equation-picker [role=combobox]')
  await waitFor('document.querySelector(".equation-picker [role=listbox]") !== null')
  await screenshot('styled-chapter-menu.png')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor('document.querySelector(".equation-picker [role=combobox]")?.getAttribute("aria-expanded") === "false"')
  assert(await evaluate('document.querySelector(".equation-picker") !== null'), 'Escape closes the menu before the dialog.')
  const select = async (index,value) => {
    const label = index === 0 ? `${Number(value)}. ${catalog.find(chapter=>chapter.number===value).title}` : catalog.flatMap(chapter=>chapter.sections.map((section,i)=>({...section,label:`${Number(chapter.number)}.${i+1} ${section.title}`}))).find(section=>section.slug===value).label
    await pointerClick(`document.querySelectorAll('.equation-picker [role=combobox]')[${index}]`)
    await waitFor(`document.querySelectorAll('.equation-picker [role=combobox]')[${index}].getAttribute('aria-expanded')==='true'`)
    await waitFor('document.querySelector(".equation-picker [role=listbox]") !== null')
    await waitFor(`[...document.querySelectorAll('.equation-picker [role=option]')].some(e=>e.textContent===${JSON.stringify(label)})`)
    await pointerClick(`[...document.querySelectorAll('.equation-picker [role=option]')].find(e=>e.textContent===${JSON.stringify(label)})`)
    await waitFor(`document.querySelectorAll('.equation-picker [role=combobox]')[${index}].textContent===${JSON.stringify(label)} && document.querySelectorAll('.equation-picker [role=combobox]')[${index}].getAttribute('aria-expanded')==='false'`)
  }
  await select(0,'04')
  const target = catalog[3].sections.find(section=>section.slug && !section.slug.includes('empty')).slug
  await select(1,target)
  await waitFor('document.querySelector(".equation-picker .katex") !== null')
  assert.equal(await evaluate('document.querySelector(".equation-picker .katex-error")'),null)
  await screenshot('desktop-picker.png')
  await clickSelector('.equation-picker input[type=radio]')
  await evaluate('document.querySelector("textarea").setSelectionRange(0,0)')
  await clickSelector('.equation-picker-footer button:last-child')
  await waitFor('document.querySelector(".equation-picker") === null')
  const snippet = `<EqRef section="4.${catalog[3].sections.findIndex(section=>section.slug===target)+1}" eq="axial" />`
  assert.equal(await evaluate('document.querySelector("textarea").value'),original.slice(0,7)+snippet+original.slice(7),'Insertion uses saved cursor and public route.')
  await evaluate('window.__fixtureEditor.trigger("test","undo")')
  assert.equal(await evaluate('document.querySelector("textarea").value'),original)
  await evaluate('window.__fixtureEditor.trigger("test","redo")')
  assert(await evaluate('document.querySelector("textarea").value.includes("EqRef")'))
  await clickSelector('.editor-equation-reference-button')
  await waitFor('document.querySelector(".equation-picker") !== null')
  await select(0,'04'); await select(1,'04/empty')
  await waitFor('document.querySelector(".equation-picker [role=status]")?.textContent.includes("no tiene")')
  assert(await evaluate('document.querySelector(".equation-picker-footer button:last-child").disabled'))
  await select(1,'04/unpublished')
  await waitFor('document.querySelector(".equation-picker [role=alert]") !== null')
  await screenshot('unpublished-section.png')
  await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor('document.querySelector(".equation-picker") === null')
  // Editors have the same insertion flow, including on a narrow screen.
  await evaluate('window.__fixtureEditor.trigger("test","undo")')
  await delay(150)
  await evaluate('localStorage.clear()')
  const roleNavigation = command('Page.navigate',{url:fixtureUrl+'&role=editor'})
  await delay(200)
  await command('Page.handleJavaScriptDialog',{accept:true}).catch(() => {})
  await roleNavigation
  await waitFor('document.querySelector("[data-editor-role=editor] textarea") !== null')
  await waitFor('!document.querySelector(".editor-equation-reference-button").closest("fieldset").disabled || document.querySelector("section[aria-label^=Recuperar]") !== null')
  if (await evaluate('document.querySelector("section[aria-label^=Recuperar]") !== null')) await clickSelector('section[aria-label^=Recuperar] button')
  await waitFor('!document.querySelector(".editor-equation-reference-button").closest("fieldset").disabled')
  await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
  assert(await evaluate('(()=>{const bar=document.querySelector(".editor-toolbar [role=group]");return bar.contains(document.querySelector(".editor-equation-reference-button"))&&bar.scrollWidth<=bar.clientWidth})()'), 'All toolbar tools fit or wrap at mobile width.')
  await clickSelector('.editor-equation-reference-button')
  await waitFor('document.querySelector(".equation-picker") !== null')
  await select(0,'04');await select(1,target)
  await waitFor('document.querySelector(".equation-picker .katex") !== null')
  assert(await evaluate('(()=>{const r=document.querySelector(".equation-picker").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()'))
  assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'No mobile page overflow.')
  await screenshot('mobile-collaborator-picker.png')
  await clickSelector('.equation-picker input[type=radio]')
  await clickSelector('.equation-picker-footer button:last-child')
  await waitFor('document.querySelector(".equation-picker") === null')
  assert(await evaluate('document.querySelector("textarea").value.includes("EqRef")'))
  assert.equal(draftWrites,0,'Inserting a reference never saves or publishes automatically.')
  await evaluate('(()=>{const editor=window.__fixtureEditor;const end=editor.getModel().getFullModelRange().endColumn;editor.executeEdits("test",[{range:{startColumn:end,endColumn:end},text:"\\n\\n<Formula number=\\"true\\">$$q=27$$</Formula>"}])})()')
  await clickSelector('button[title^="Guardar progreso"]')
  await waitFor('document.body.textContent.includes("Borrador guardado exitosamente.")')
  await waitFor('!document.querySelector(".editor-source-status").textContent.includes("Guarda el avance")')
  assert.equal(draftWrites,1,'Saving the converted working copy writes one draft.')
  assert(record.contentMarkdown.includes('<EqRef section="1.1" eq="4.1.9" /> y la <EqRef section="1.1" eq="4.1.10" />'))
  assert.match(record.contentMarkdown, /<Formula number="true" id="eq-[^"]+">\$\$q=27\$\$<\/Formula>/)
  assert.equal(record.publishedContent,storedMarkdown,'Saving the migration does not replace the public snapshot.')
  assert.equal(errors.length,0,errors.join('\n'))
  console.log('PASS: actual editor integration for both roles, chapter/section choices, rendered formulas, saved cursor, public route insertion, undo/redo, empty/unpublished states, Escape and mobile dialog. Isolated Monaco and persistence; no production writes.')
} finally {socket?.close();browser?.kill();await new Promise(resolve=>server.close(resolve))}
