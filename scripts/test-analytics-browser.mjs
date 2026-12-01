import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

// Isolated local UI test. Uses the last read-only API snapshot, never writes production.
const root = path.resolve(import.meta.dirname, '..')
const output = path.join(root, '.tmp/analytics-validation')
fs.mkdirSync(output, { recursive: true })
const snapshotFile = path.join(output, 'live.json')
assert(fs.existsSync(snapshotFile), 'Run check:analytics -- --live first; do not manufacture live metrics.')
const snapshot = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'))
const require = createRequire(import.meta.url)
const astroRequire = createRequire(require.resolve('astro/package.json'))
const { build } = astroRequire('esbuild')
await build({ stdin: { contents: "import React from 'react'; import {createRoot} from 'react-dom/client'; import Dashboard from './components/analytics-dashboard'; createRoot(document.getElementById('app')).render(React.createElement(Dashboard));", resolveDir: root, loader: 'tsx' }, outfile: path.join(output, 'ui-test.js'), bundle: true, platform: 'browser', format: 'iife', target: 'chrome120', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' })
const assets = path.join(root, '.vercel/output/static/_astro')
const styles = fs.readdirSync(assets).filter(name => name.endsWith('.css')).map(name => `<link rel="stylesheet" href="/_astro/${name}">`).join('')
const empty = { data: null, syncedAt: null, nextSyncAt: null, stale: false, note: null }
let realtimeRequests = 0
let realtimeFailure = false
const settingsWrites = []
const payload = { revision: 'isolated-browser-test', traffic: { ...empty, data: snapshot.traffic, syncedAt: snapshot.traffic?.syncedAt || null }, resources: { ...empty, syncedAt: snapshot.checkedAt, data: { services: snapshot.services, history: [{ at: snapshot.checkedAt, services: snapshot.services }] } }, settings: { contracts: [], imports: [] }, configured: { google: snapshot.services.find(item => item.id === 'firebase')?.connection === 'connected', traffic: !!snapshot.traffic, cloudinary: snapshot.services.find(item => item.id === 'cloudinary')?.connection === 'connected', vercel: snapshot.services.find(item => item.id === 'vercel')?.connection === 'connected' } }
const server = createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost')
  response.setHeader('Cache-Control', 'no-store')
  if (url.pathname === '/api/analytics-realtime') { realtimeRequests++; setTimeout(() => { response.setHeader('Content-Type','application/json'); if (realtimeFailure) { response.writeHead(503); response.end('{}'); return } response.end(JSON.stringify({data:snapshot.realtime||null,syncedAt:snapshot.realtime?.syncedAt||null,nextSyncAt:new Date(Date.now()+2100).toISOString(),stale:false,note:snapshot.realtimeError||null})) }, 150); return }
  if (url.pathname === '/api/analytics') {
    response.setHeader('Content-Type', 'application/json')
    if (request.method === 'POST') { let body=''; request.on('data',chunk=>{body+=chunk}); request.on('end',()=>{if(request.headers['if-match']!==payload.revision){response.writeHead(409);response.end(JSON.stringify({error:'Revision conflict'}));return}const settings=JSON.parse(body);settingsWrites.push(settings);payload.settings=settings;payload.revision='isolated-'+settingsWrites.length;response.end(JSON.stringify({ok:true}));});return }
    response.end(JSON.stringify(payload)); return
  }
  if (url.pathname === '/ui-test.js') { response.setHeader('Content-Type', 'text/javascript'); response.end(fs.readFileSync(path.join(output, 'ui-test.js'))); return }
  if (url.pathname.startsWith('/_astro/')) {
    const file = path.join(assets, path.basename(url.pathname))
    if (!fs.existsSync(file)) { response.writeHead(404); response.end(); return }
    response.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'application/octet-stream')
    response.end(fs.readFileSync(file)); return
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${styles}<body style="background:#f8f5f4;font-family:Inter,Arial,sans-serif"><header style="background:white;padding:12px 24px;border-bottom:1px solid #eadada;color:#6a2022;font-size:14px">MC361 · Validación UI aislada · Instantánea de API real · Sin escrituras en producción</header><main style="max-width:1152px;margin:auto;padding:24px 16px"><div id="app"></div></main><script src="/ui-test.js"></script></body></html>`)
})
const browserPath = process.env.ANALYTICS_TEST_BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(file => fs.existsSync(file))
assert(browserPath, 'No local Chromium browser available.')
const profile = fs.mkdtempSync(path.join(output, 'browser-profile-'))
let browser
let socket
try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  browser = spawn(browserPath, ['--headless=new', '--no-first-run', '--disable-gpu', '--disable-background-networking', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await delay(100)
  assert(fs.existsSync(portFile), 'The isolated browser did not start its debug endpoint.')
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  let counter = 0
  const pending = new Map()
  const errors = []
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data)
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text)
    const task = pending.get(data.id)
    if (!task) return
    clearTimeout(task.timeout); pending.delete(data.id)
    data.error ? task.reject(new Error(data.error.message)) : task.resolve(data.result)
  })
  const command = (method, params = {}) => new Promise((resolve, reject) => { const id = ++counter; const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Browser timeout: ${method}`)) }, 12_000); pending.set(id, { resolve, reject, timeout }); socket.send(JSON.stringify({ id, method, params })) })
  const evaluate = async expression => {
    const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
    return result.result.value
  }
  const waitFor = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await delay(100) } throw new Error(`UI condition failed: ${expression}`) }
  await command('Page.enable')
  await command('Runtime.enable')
  await command('Network.enable')
  await command('Network.setBlockedURLs', { urls: ['https://*'] })
  const measurements = []
  for (const width of [1280, 768, 390]) {
    await command('Emulation.setDeviceMetricsOverride', { width, height: 1100, deviceScaleFactor: 1, mobile: width < 500 })
    await command('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` })
    await waitFor('document.querySelectorAll("[role=tab]").length === 3')
    assert.equal(await evaluate("document.querySelector('.an-rt-title')"), null, 'Realtime must not appear on Panoramico sub-view.')
    const dateWidths = await evaluate("[...document.querySelectorAll('.an-filters .an-drp-trigger')].map(el => ({ width: el.getBoundingClientRect().width, clipped: el.scrollWidth > el.clientWidth + 1 }))")
    if (dateWidths.length === 0 || dateWidths.some(item => item.width < 70 || item.clipped)) {
      const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      fs.writeFileSync(path.join(output, 'date-filter-failure.png'), Buffer.from(screenshot.data, 'base64'))
    }
    assert(dateWidths.length > 0 && dateWidths.every(item => item.width >= 70 && !item.clipped), `Date filters are clipped at ${width}px: ${JSON.stringify(dateWidths)}`)
    for (let tab = 0; tab < 3; tab++) {
      await evaluate(`document.querySelectorAll('[role=tab]')[${tab}].click()`)
      await waitFor(`document.querySelector('[role=tab][aria-selected=true]').id === 'an-tab-${tab}'`)
      const dimensions = await evaluate(`({width:innerWidth,body:document.documentElement.scrollWidth,panel:document.querySelector('[role=tabpanel]').getBoundingClientRect().width})`)
      assert(dimensions.body <= width + 1, `Horizontal document overflow at ${width}px, tab ${tab}: ${dimensions.body}`)
      assert(dimensions.panel <= width, 'The active panel must fit the viewport.')
      if (tab === 1 && snapshot.services.some(service => service.resources.some(resource => resource.used === null && resource.limit !== null))) {
        assert(await evaluate("document.querySelector('[role=tabpanel]').textContent.includes('50,000')"), 'Documented quotas must remain visible when usage is unmeasured.')
      }
      measurements.push({ viewport: width, tab, ...dimensions })
      if (tab === 1) {
        const cards = await evaluate("[...document.querySelectorAll('.an-provider')].map(el=>{const r=el.getBoundingClientRect();return {name:el.querySelector('h2').textContent,x:r.x,y:r.y,bottom:r.bottom,height:r.height,visibleMetrics:[...el.querySelectorAll('.an-resource')].filter(m=>m.checkVisibility()).map(m=>m.textContent)}})")
        for (const card of cards) {
          const next = cards.filter(other => Math.abs(other.x-card.x)<1 && other.y>card.y).sort((a,b)=>a.y-b.y)[0]
          if(next) assert(next.y-card.bottom<=17, `Unnecessary column gap: ${card.name} -> ${next.name}`)
        }
        const ga = cards.find(card=>card.name==='Google Analytics')
        if(ga) assert(ga.visibleMetrics.length<=2, 'GA4 must initially show only daily Core and Realtime.')
        measurements.push({viewport:width,providerCards:cards})
        const layout=await command('Page.getLayoutMetrics')
        const screenshot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height:Math.ceil(layout.cssContentSize.height),scale:1}})
        fs.writeFileSync(path.join(output, `${width}-resources-full.png`),Buffer.from(screenshot.data,'base64'))
      }
      if (width === 1280 || (width === 390 && [0, 1, 2].includes(tab))) {
        const screenshot = await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
        fs.writeFileSync(path.join(output, `${width}-${tab}.png`), Buffer.from(screenshot.data, 'base64'))
      }
    }
    await evaluate("document.querySelectorAll('[role=tab]')[0].click();document.querySelectorAll('[role=tab]')[0].focus()")
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 })
    await waitFor("document.activeElement.id === 'an-tab-1' && document.activeElement.getAttribute('aria-selected') === 'true'")
  }
  await evaluate("document.querySelectorAll('[role=tab]')[1].click()")
  for (const [index, paid] of ['Blaze', 'Plus', 'Pro', 'Analytics 360'].entries()) {
    await evaluate("document.querySelectorAll('.an-provider header button')[" + index + "].click()")
    await waitFor("document.querySelector('dialog[open]') !== null")
    assert(await evaluate("document.querySelector('dialog').scrollWidth <= innerWidth"), 'Settings dialog must fit the viewport.')
    await evaluate("(()=>{const select=document.querySelector('dialog form select');select.value=" + JSON.stringify(paid) + ";select.dispatchEvent(new Event('change',{bubbles:true}));})()")
    await waitFor("[...document.querySelectorAll('.an-settings-tabs button')].some(button=>button.textContent==='Tarifas')")
    await evaluate("document.querySelector('dialog form button[type=submit],dialog form footer button').click()")
    await waitFor("document.querySelector('dialog [role=status]')?.textContent.includes('Registro guardado')")
    assert.equal(settingsWrites.at(-1).contracts.find(contract => contract.provider === ['firebase', 'cloudinary', 'vercel', 'ga4'][index]).plan, paid)
    await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await waitFor("document.querySelector('dialog') === null")
  }
  await evaluate("document.querySelectorAll('[role=tab]')[2].click()")
  await waitFor("document.querySelector('[role=tabpanel] input[type=number]') !== null")
  await evaluate("(()=>{const field=document.querySelector('[role=tabpanel] input[type=number]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,'1000');field.dispatchEvent(new Event('input',{bubbles:true}));})()")
  await waitFor("document.querySelector('[role=tabpanel] input[type=number]').value === '1000'")
  assert.equal(realtimeRequests, 0, 'Realtime must not auto-poll when opening the dashboard.')
  // Test Tiempo real sub-tab inside Traffic
  await evaluate("document.querySelectorAll('[role=tab]')[0].click()")
  await waitFor("document.querySelector('.an-subtabs button:nth-child(2)') !== null")
  await evaluate("document.querySelector('.an-subtabs button:nth-child(2)').click()")
  await waitFor("document.querySelector('.an-rt-title') !== null")
  assert(realtimeRequests >= 1, 'Tiempo real sub-tab must fetch realtime once when opened.')
  await waitFor("document.querySelector('.an-rt-header button').textContent.includes('Actualizar en')")
  const countdown = await evaluate("document.querySelector('.an-rt-header button').textContent")
  await waitFor("!document.querySelector('.an-rt-header button').disabled")
  assert(await evaluate("!document.querySelector('.an-rt-header button').textContent.includes('Consultando')"), 'Loading must end when the request settles.')
  assert(await evaluate("document.querySelector('.an-rt-header').textContent.includes('Última lectura exitosa:')"))
  const beforeFailure = realtimeRequests
  realtimeFailure = true
  await evaluate("document.querySelector('.an-rt-header button').click();document.querySelector('.an-rt-header button').click()")
  await waitFor("document.querySelector('.an-rt-header button').textContent.includes('Consultando')")
  await waitFor("document.querySelector('.an-rt-empty')?.textContent.includes('No se pudo actualizar')")
  assert.equal(realtimeRequests, beforeFailure+1, 'Double manual click must not start simultaneous requests.')
  assert(await evaluate("document.querySelectorAll('.an-rt-big').length===1"), 'Failure must preserve the last successful realtime report.')
  await waitFor("!document.querySelector('.an-rt-header button').disabled")
  assert(await evaluate("document.querySelector('.an-rt-header button').textContent==='Reintentar'"))
  realtimeFailure = false
  await evaluate("document.querySelector('.an-rt-header button').click()")
  await waitFor("document.querySelector('.an-rt-header button').textContent.includes('Actualizar en')")
  const beforeDiag = realtimeRequests
  await evaluate("document.querySelector('.an-actions button[aria-label=\"Configuración y diagnóstico\"]').click()")
  await waitFor("document.querySelector('dialog[open] #an-realtime-title') !== null")
  assert.equal(realtimeRequests, beforeDiag, 'Realtime diagnostic must wait for manual click.')
  await evaluate("document.querySelector('dialog[open] .an-diagnostic button').click()")
  await waitFor("document.querySelector('dialog[open] .an-diagnostic-kpis') !== null")
  assert.equal(realtimeRequests, beforeDiag + 1, 'Manual diagnostic click must query realtime once.')
  await command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
  await waitFor("document.querySelector('dialog') === null")
  const beforeAutomatic = realtimeRequests
  await command('Emulation.setVirtualTimePolicy', {policy:'pauseIfNetworkFetchesPending',budget:66_000})
  for(let attempt=0;realtimeRequests===beforeAutomatic && attempt<80;attempt++) await delay(100)
  assert.equal(realtimeRequests,beforeAutomatic+1,'Automatic refresh must resume after completion, without starting simultaneous polling loops.')
  await waitFor("!document.querySelector('.an-rt-header button').textContent.includes('Consultando')")
  await command('Emulation.setVirtualTimePolicy', {policy:'pause'})
  const realtimeScreenshot=await command('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})
  fs.writeFileSync(path.join(output,'390-realtime.png'),Buffer.from(realtimeScreenshot.data,'base64'))
  assert.equal(errors.length, 0, errors.join('\n'))
  fs.writeFileSync(path.join(output, 'browser-results.json'), JSON.stringify({ source: 'real API snapshot; unknown metrics remain null; accelerated cache deadlines for interaction tests', checkedAt: new Date().toISOString(), measurements, realtime: {countdown,manualRetry:'passed',doubleClick:'deduplicated',preservedReport:'passed'}, keyboardTabs: 'passed', simulatorInput: 'passed', javascriptErrors: errors }, null, 2))
  console.log('PASS: real dashboard in Chromium, 3 tabs at 1280/768/390px and four provider dialogs, no document overflow, keyboard tab navigation, configuration layout and simulator input; screenshots in .tmp/analytics-validation/.')
} finally {
  socket?.close()
  browser?.kill()
  await new Promise(resolve => server.close(resolve))
}
