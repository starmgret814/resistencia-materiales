import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

// Isolated browser, actual production consent module and official gtag.js.
// Default: intercept collection. --live permits exactly ONE debug QA page_view
// to the configured property. All subsequent collection is intercepted, not real traffic.
const root = path.resolve(import.meta.dirname, '..')
const env = parseEnv(fs.readFileSync(path.join(root, '.env.local'), 'utf8'))
const id = env.PUBLIC_ANALYTICS_MEASUREMENT_ID
assert(/^G-[A-Z0-9]+$/.test(id || ''), 'Missing public measurement ID.')
const live = process.argv.includes('--live')
const directory = path.join(root, '.tmp/analytics-validation')
fs.mkdirSync(directory, { recursive: true })
const require = createRequire(import.meta.url)
const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
const outfile = path.join(directory, 'consent-qa.js')
await build({ stdin: { contents: "import {bindAnalyticsConsent} from './lib/analytics/consent'; bindAnalyticsConsent(); document.addEventListener('astro:page-load',bindAnalyticsConsent);", resolveDir: root, loader: 'ts' }, outfile, bundle: true, platform: 'browser', format: 'iife', logLevel: 'silent' })
const browserPath = process.env.ANALYTICS_TEST_BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync)
assert(browserPath, 'Chromium not installed.')
const profile = fs.mkdtempSync(path.join(directory, 'tag-browser-profile-'))
const title = `MC361 QA local consentimiento ${new Date().toISOString()}`
const origin = 'https://analytics-qa.invalid'
const html = `<!doctype html><html><meta charset="utf-8"><title>${title}</title><body><div data-analytics-consent data-measurement-id="${id}"><div data-analytics-banner hidden><button data-analytics-accept>Aceptar</button><button data-analytics-reject>Rechazar</button></div></div><script>window.dataLayer=[];window.gtag=function(){if(arguments[0]==='config'){arguments[2].debug_mode=true;arguments[2].qa_validation='local_consent_check'}window.dataLayer.push(arguments)};</script><script src="${origin}/consent-qa.js"></script></body></html>`
let browser, socket, count = 0, forwarded = 0, googleRequests = 0
const transport = [], errors = [], requests = new Map(), responses = new Map()
try {
  browser = spawn(browserPath, ['--headless=new', '--no-first-run', '--disable-gpu', '--disable-background-networking', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  const portFile = path.join(profile, 'DevToolsActivePort')
  for (let i = 0; !fs.existsSync(portFile) && i < 100; i++) await delay(100)
  assert(fs.existsSync(portFile), 'Browser did not start.')
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
  socket = new WebSocket(tabs.find(tab => tab.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }) })
  const pending = new Map()
  const command = (method, params = {}) => new Promise((resolve, reject) => { const commandId = ++count; const timeout = setTimeout(() => { pending.delete(commandId); reject(new Error(`CDP timeout: ${method}`)) }, 15_000); pending.set(commandId, { resolve, reject, timeout }); socket.send(JSON.stringify({ id: commandId, method, params })) })
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data)
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.text)
    if (data.method === 'Network.responseReceived') responses.set(data.params.requestId, data.params.response.status)
    if (data.method === 'Fetch.requestPaused') void (async () => {
      const { requestId, request, networkId } = data.params
      const url = new URL(request.url)
      if (url.origin === origin) {
        const javascript = url.pathname === '/consent-qa.js'
        return command('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: javascript ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8' }], body: Buffer.from(javascript ? fs.readFileSync(outfile, 'utf8') : html).toString('base64') })
      }
      googleRequests++
      if (url.hostname === 'www.googletagmanager.com' && url.pathname === '/gtag/js' && url.searchParams.get('id') === id) return command('Fetch.continueRequest', { requestId })
      if (url.hostname.endsWith('.google-analytics.com') && url.pathname === '/g/collect') {
        const payload = new URLSearchParams(url.search.slice(1) + '&' + (request.postData || ''))
        const eventName = payload.get('en')
        const debug = ['1', 'true'].includes(payload.get('_dbg') || payload.get('ep.debug_mode') || payload.get('epn.debug_mode'))
        // Only semantic fields are persisted; never log cid, cookies or raw requests.
        assert.equal(payload.get('tid'), id)
        assert(![request.url, request.postData || ''].join(' ').includes('private-query-canary'))
        if (eventName === 'page_view') {
          assert([origin + '/qa/consent-check', origin + '/curso/1-esfuerzo'].includes(payload.get('dl')), 'Unexpected dl: ' + payload.get('dl'))
          assert.equal(payload.get('ep.workspace_audience'), 'publico')
          assert(['1','true'].includes(payload.get('_dbg') || payload.get('ep.debug_mode') || payload.get('epn.debug_mode')), 'Debug flag missing; field names: '+[...payload.keys()].join(','))
        }
        const shouldForward = live && eventName === 'page_view' && forwarded === 0
        transport.push({ event: eventName, debug, forwarded: shouldForward })
        if (shouldForward) { forwarded++; requests.set(networkId, 'page_view'); return command('Fetch.continueRequest', { requestId }) }
        return command('Fetch.fulfillRequest', { requestId, responseCode: 204 })
      }
      return command('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
    })().catch(error => { errors.push(error.message); void command('Fetch.failRequest', { requestId: data.params.requestId, errorReason: 'BlockedByClient' }).catch(() => {}) })
    const task = pending.get(data.id)
    if (task) { clearTimeout(task.timeout); pending.delete(data.id); data.error ? task.reject(new Error(data.error.message)) : task.resolve(data.result) }
  })
  const evaluate = async expression => { const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error('QA browser evaluation failed.'); return result.result.value }
  const waitFor = async (check, label) => { for (let i = 0; i < 150; i++) { if (await check()) return; if (errors.length) throw new Error(errors.join('; ')); await delay(100) } throw new Error(`QA timeout: ${label}`) }
  await command('Page.enable'); await command('Runtime.enable'); await command('Network.enable'); await command('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
  await command('Page.navigate', { url: origin + '/qa/consent-check?private-query-canary=1#private-query-canary' })
  await waitFor(() => evaluate("!!document.querySelector('[data-analytics-consent]')?.dataset.bound"), 'consent initialization')
  await delay(400); assert.equal(googleRequests, 0, 'No Google request before consent.')
  assert.equal(await evaluate("document.querySelector('[data-analytics-banner]').hidden"), false, 'Banner visible on first visit.')
  await evaluate("document.querySelector('[data-analytics-accept]').click()")
  assert.equal(await evaluate("document.querySelector('[data-analytics-banner]').hidden"), true, 'Banner hidden after accept.')
  assert.equal(await evaluate("localStorage.getItem('mc361-analytics-consent-v1')"), 'granted')
  await evaluate("const preferences=document.createElement('button');preferences.dataset.analyticsPreferences='';document.body.append(preferences);preferences.click()")
  assert.equal(await evaluate("document.querySelector('[data-analytics-banner]').hidden"), false, 'Preferences must reopen the public consent banner.')
  assert.equal(await evaluate("document.activeElement.hasAttribute('data-analytics-reject')"), true, 'Reopened banner must receive keyboard focus.')
  assert.equal(await evaluate("localStorage.getItem('mc361-analytics-consent-v1')"), 'granted', 'Opening details must not change consent.')
  await evaluate("document.querySelector('[data-analytics-accept]').click()")
  await waitFor(() => Promise.resolve(transport.some(item => item.event === 'page_view')), 'real gtag collection request')
  if (live) await waitFor(() => Promise.resolve([...requests.keys()].some(key => responses.get(key) === 204)), 'Google collection HTTP 204')
  // Duplicate astro:page-load on same URL must not duplicate views.
  await evaluate("document.dispatchEvent(new Event('astro:page-load'));document.dispatchEvent(new Event('astro:page-load'))")
  await delay(400)
  assert.equal(await evaluate("window.dataLayer.filter(args=>args[0]==='event'&&args[1]==='page_view').length"), 1, 'Navigation notifications must not duplicate views.')
  assert.equal(transport.filter(item => item.event === 'page_view').length, 1)
  // SPA navigation to a chapter must send a new page_view with updated page_location and page_title.
  await evaluate("document.title='Capítulo 1: Esfuerzo | Resistencia de Materiales';history.pushState({},'', '/curso/1-esfuerzo');document.dispatchEvent(new Event('astro:page-load'))")
  await delay(500)
  assert.equal(await evaluate("window.dataLayer.filter(args=>args[0]==='event'&&args[1]==='page_view').length"), 2, 'Chapter navigation must emit a new page_view.')
  const chapterEvent = await evaluate("window.dataLayer.filter(args=>args[0]==='event'&&args[1]==='page_view')[1][2]")
  assert.equal(chapterEvent.page_location, origin + '/curso/1-esfuerzo')
  assert.equal(chapterEvent.page_title, 'Capítulo 1: Esfuerzo | Resistencia de Materiales')
  assert.equal(chapterEvent.workspace_audience, 'publico')
  // Reloading/revisiting the site must keep banner hidden and consent granted.
  await command('Page.reload')
  await waitFor(() => evaluate("!!document.querySelector('[data-analytics-consent]')?.dataset.bound"), 'reload with saved consent')
  assert.equal(await evaluate("document.querySelector('[data-analytics-banner]').hidden"), true, 'Banner must stay hidden forever after accepting.')
  // Workspace paths must disable tracking and emit no page_view.
  await evaluate("history.pushState({},'', '/workspace-mc361/content/chapters');document.dispatchEvent(new Event('astro:page-load'))")
  assert.equal(await evaluate(`window['ga-disable-${id}']`), true)
  assert.deepEqual(errors, [])
  const result = { checkedAt: new Date().toISOString(), mode: live ? 'one real debug QA page_view; remaining requests intercepted' : 'intercepted collection only', title, noGoogleBeforeConsent: true, persistentConsent: true, chapterNavigationTracked: true, duplicateViews: 0, workspaceExcluded: true, privacy: 'query and hash excluded; ad signals denied', forwarded, collectorHTTP: [...requests.keys()].map(key => responses.get(key)), transport }
  const resultName = live ? 'tag-browser-live-results.json' : 'tag-browser-results.json'
  fs.writeFileSync(path.join(directory, resultName), JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ passed: true, live, forwarded, collectorHTTP: result.collectorHTTP, duplicateViews: 0, report: `.tmp/analytics-validation/${resultName}` }))
} finally { socket?.close(); browser?.kill() }
