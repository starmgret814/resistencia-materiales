// Real renderer and popover in an isolated browser. No production services are used.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, '.tmp/equation-validation')
fs.mkdirSync(output, { recursive: true })
const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
const markdown = 'Consulta la <EqRef href="/curso/04/teoria#eq-axial" /> y la <EqRef href="/curso/04/teoria#eq-larga" />.\n\nDesde otro capítulo: <EqRef href="/curso/08/teoria#eq-8.2" />.\n\nReferencia ausente: <EqRef href="/curso/04/teoria#eq-ausente" />.'
const extra = '\n\nTambién: <EqRef section="1.1" eq="axial" /> y <EqRef section="Concepto de esfuerzo" eq="axial" />.\n\n[ecuación local]\\(#eq-axial) y [esfuerzo axial](/curso/04/teoria#eq-axial).\n\n<Formula id="eq-axial" number="4.5.1">$$x=1$$</Formula>\n\n<Formula id="eq-8.2" number="3.1.2">$$E=mc^2$$</Formula>'
const custom = '\n\n<EqRef section="1.1" eq="axial" text="la relación axial" /> y <EqRef eq="4.5.1" />.'
const figureReference = '\n\n<FigRef fig="3" /> y <FigRef section="04/teoria" fig="4" />.\n\n<Image src="/preview.svg" alt="Planos principales" number="3" />'
await build({ stdin: { contents: `import React from 'react';import{createRoot}from'react-dom/client';import ContentRenderer from './components/content-renderer';createRoot(document.getElementById('app')).render(React.createElement(ContentRenderer,{document:{contentMarkdown:${JSON.stringify(markdown + extra + custom + figureReference)}}}));`, resolveDir: root, loader: 'tsx' }, bundle: true, format: 'esm', outfile: path.join(output, 'fixture.js'), logLevel: 'silent' })
const assets = path.join(root, '.vercel/output/static/_astro')
const styles = fs.readdirSync(assets).filter(name => name.endsWith('.css')).map(name => `<link rel="stylesheet" href="/_astro/${name}">`).join('')
let requests = 0
const server = createServer((request, response) => {
 const url = new URL(request.url, 'http://localhost')
 if (url.pathname === '/fixture.js') { response.setHeader('Content-Type', 'text/javascript');response.end(fs.readFileSync(path.join(output,'fixture.js')));return }
 if (url.pathname.startsWith('/_astro/')) { const file=path.join(assets,path.basename(url.pathname));response.setHeader('Content-Type',file.endsWith('.css')?'text/css':'application/octet-stream');response.end(fs.readFileSync(file));return }
 if (url.pathname === '/preview.svg') {response.setHeader('Content-Type','image/svg+xml');response.end('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"><rect width="40" height="30" fill="black"/></svg>');return}
 if (url.pathname === '/api/course-equations') { requests++;response.setHeader('Content-Type','application/json');response.end(JSON.stringify({slug: ['1.1','Concepto de esfuerzo'].includes(url.searchParams.get('section')) ? '01-esfuerzos-falla/subtema-inicial' : url.searchParams.get('section'), figures:[{id:"fig-4",number:"4",src:"/preview.svg",alt:"Figura remota",caption:""}], equations:[{id:'eq-axial',number:'4.5.1',latex:String.raw`\sigma=\frac{N}{A}`,label:'Esfuerzo axial'},{id:'eq-larga',number:'4.5.2',latex:Array(30).fill('x_i').join('+'),label:''},{id:'eq-8.2',number:'8.2',latex:'E=mc^2',label:''}]}));return }
 response.setHeader('Content-Type','text/html; charset=utf-8')
 response.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<body style="padding:30px"><div id="app"></div><script src="/fixture.js"></script></body></html>`)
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
  await command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false })
  const fixtureUrl = `http://127.0.0.1:${server.address().port}/fixture`
  await command('Page.navigate', { url: fixtureUrl })
  await waitFor('document.querySelector(".course-reference")?.textContent === "ecuación (4.5.1)"')
  await waitFor('document.querySelectorAll("a.course-reference").length === 13')
  assert.equal(requests, 4, 'References with the same section key share a request across different IDs.')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[4].getAttribute("href")'), '/curso/01-esfuerzos-falla/subtema-inicial#eq-axial')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[5].getAttribute("href")'), '/curso/01-esfuerzos-falla/subtema-inicial#eq-axial')
  assert.equal(await evaluate('document.querySelectorAll(".course-reference")[2].textContent'), 'ecuación (8.2)')
  assert.equal(await evaluate('document.querySelectorAll(".course-reference")[3].textContent'), 'ecuación (ausente)')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[8].textContent'), 'la relación axial')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[8].getAttribute("href")'), '/curso/01-esfuerzos-falla/subtema-inicial#eq-axial')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[9].textContent'), 'ecuación (4.5.1)')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[9].getAttribute("href")'), '#eq-axial')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[10].getAttribute("href")'), '#fig-3')
  assert.equal(await evaluate('document.querySelectorAll("a.course-reference")[11].getAttribute("href")'), '/curso/04/teoria#fig-4')
  const figurePoint = await evaluate('(()=>{const r=document.querySelectorAll("a.course-reference")[11].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...figurePoint })
  await waitFor('document.querySelector(".course-reference-image")?.naturalWidth === 40')
  assert.equal(await evaluate('document.querySelector(".course-reference-image").alt'), 'Figura remota')
  const legacyPoint = await evaluate('(()=>{const r=document.querySelector(\'a.course-reference[href="#eq-axial"]\').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...legacyPoint })
  await waitFor('document.querySelector(".course-equation-preview .katex-html") !== null')
  assert.equal(await evaluate('document.querySelector(".course-equation-preview .katex-html").textContent.replace(/[^x=1]/g,"")'), 'x=1')
  await evaluate('[...document.querySelectorAll("a.course-reference")].find(link=>link.textContent==="esfuerzo axial").focus()')
  await waitFor('document.querySelector(".course-equation-preview")?.textContent.includes("Esfuerzo axial")')
  assert.equal(requests, 4, 'The local reference reads the current document, and the old cross-section link shares the published request.')
  await evaluate('document.activeElement.blur()')
  const linkPoint = await evaluate('(()=>{const r=document.querySelector(".course-reference").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...linkPoint })
  await waitFor('document.querySelector(".course-equation-preview .katex") !== null')
  assert.equal(await evaluate('document.querySelector(".katex-error")'), null)
  assert(await evaluate('document.querySelector(".course-equation-preview").textContent.includes("Esfuerzo axial")'))
  await screenshot('desktop-preview.png')
  assert.equal(await evaluate('document.querySelector(".equation-preview-trigger").getClientRects().length'), 0)
  const nextPoint = await evaluate('(()=>{const r=document.querySelectorAll("a.course-reference")[1].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...nextPoint })
  await waitFor('document.querySelector(".course-equation-preview strong")?.textContent.includes("4.5.2")')
  assert.equal(await evaluate('document.querySelectorAll(".course-equation-preview").length'), 1, 'Moving between adjacent references replaces the preview immediately.')
  await command('Input.dispatchKeyEvent', {type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27})
  await waitFor('document.querySelector(".course-equation-preview") === null')
  await evaluate('document.querySelector(".course-reference").focus()')
  await waitFor('document.querySelector(".course-equation-preview") !== null')
  await command('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true})
  await command('Emulation.setTouchEmulationEnabled', {enabled:true})
  await evaluate('document.documentElement.classList.add("dark");document.activeElement.blur()')
  await command('Input.dispatchMouseEvent', {type:'mouseMoved',x:1,y:1})
  await delay(250)
  // Tap preview control for a long equation; tap must not navigate.
  const tapPoint = await evaluate('(()=>{const r=document.querySelectorAll(".equation-preview-trigger")[1].getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()')
  await command('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[tapPoint]})
  await command('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]})
  await waitFor('document.querySelector(".course-equation-preview .katex") !== null')
  assert.equal(await evaluate('document.querySelector(".equation-preview-destination").getAttribute("href")'), '/curso/04/teoria#eq-larga')
  assert.equal(await evaluate('document.querySelector("a.course-reference").getClientRects().length'), 0)
  assert(await evaluate('(()=>{const r=document.querySelector(".course-equation-preview").getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight})()'), 'Popover stays inside mobile viewport.')
  assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'), 'Long equations do not widen the page.')
  assert(await evaluate('document.querySelector(".course-equation-preview .katex-display").scrollWidth>document.querySelector(".course-equation-preview .katex-display").clientWidth'), 'Long previews can scroll horizontally.')
  await screenshot('mobile-dark-preview.png')
  const outsidePoint={x:5,y:500}
  await command('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[outsidePoint]})
  await command('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]})
  await waitFor('document.querySelector(".course-equation-preview") === null')
  await command('Emulation.setTouchEmulationEnabled', {enabled:false})
  await clickSelector('.course-reference')
  await waitFor('location.pathname === "/curso/04/teoria" && location.hash === "#eq-axial"')
  await waitFor('document.querySelector("#eq-axial[data-equation-target]") !== null')
  await command('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',clickCount:1,x:5,y:5})
  await command('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',clickCount:1,x:5,y:5})
  await waitFor('document.querySelector("[data-equation-target]") === null')
  assert.equal(await evaluate('getComputedStyle(document.getElementById("eq-axial")).outlineStyle'), 'none', 'Hash no longer keeps the border permanently.')
  await command('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/curso/10/teoria#eq-8.2`})
  await waitFor('document.querySelector("#eq-8\\\\.2[data-equation-target]") !== null')
  await delay(4200)
  assert.equal(await evaluate('document.querySelector("[data-equation-target]")'),null,'All chapters use the same four-second highlight, independently of equation numbers.')
  assert.equal(errors.length,0,errors.join('\n'))
  console.log('PASS: automatic numbers, shared requests, cross-chapter references, hover, KaTeX, keyboard, Escape, mobile taps, outside dismissal, dark theme, scrollable preview and direct anchor navigation.')
} finally {
 socket?.close();browser?.kill();await new Promise(resolve=>server.close(resolve))
}
