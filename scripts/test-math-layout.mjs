import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import katex from 'katex'

// Run after `pnpm build`: exercise the actual bundled CSS and local KaTeX fonts.
const require = createRequire(import.meta.url)
const root = path.resolve(import.meta.dirname, '..')
const assets = path.join(root, '.vercel/output/static')
const katexDist = path.dirname(require.resolve('katex/dist/katex.min.css'))
const asset = fs.readdirSync(path.join(assets, '_astro')).find(name => name.endsWith('.css') && fs.readFileSync(path.join(assets, '_astro', name), 'utf8').includes('.mdx-content'))
assert(asset, 'Build the project before checking math layout.')
const appCss = fs.readFileSync(path.join(assets, '_astro', asset), 'utf8')
const vendorCss = fs.readFileSync(path.join(katexDist, 'katex.min.css'), 'utf8')
const browser = process.env.MATH_TEST_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
].find(file => fs.existsSync(file))
assert(browser, 'Set MATH_TEST_BROWSER to a Chromium browser executable.')

const math = (source, displayMode = false) => katex.renderToString(source, { displayMode, throwOnError: true })
const fraction = String.raw`\frac{ABCDEFG}{x}`
const cases = [
  ['inline-frac', `<p>Inline ${math(fraction)} in justified prose.</p>`],
  ['inline-dfrac', `<p>Inline ${math(String.raw`\dfrac{x}{ABCDEFG}`)} in justified prose.</p>`],
  ['display-frac', `<p>${math(fraction, true)}</p>`],
  ['display-dfrac', `<p>${math(String.raw`\dfrac{ABCDEFG}{x}`, true)}</p>`],
  ['nested', `<p>${math(String.raw`\frac{1+\frac{ABCD}{x}}{y}`, true)}</p>`],
  ['definition', `<div class="academic-body"><p>${math(fraction)}</p></div>`],
  ['formula', `<figure class="formula-block"><div class="formula-equation"><div class="formula-surface"><p>${math(fraction, true)}</p></div></div><figcaption class="formula-label">Formula caption</figcaption></figure>`],
  ['table', `<table><tbody><tr><td>${math(fraction)}</td></tr></tbody></table>`],
  ['aligned', `<p>${math(String.raw`\begin{aligned}a&=\frac{ABCDEFG}{x}\\b&=\dfrac{x}{ABCDEFG}\end{aligned}`, true)}</p>`],
  ['operators', `<p>${math(String.raw`\int_0^1 x^2\,dx + \sum_{i=1}^{n} a_i + \sqrt{1+x^2}`, true)}</p>`],
]
const content = cases.map(([id, html]) => `<section data-case="${id}">${html}</section>`).join('')
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'mc361-math-layout-'))
const children = new Set()
let pending
const reports = new Map()
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/report') {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => { reports.set(url.searchParams.get('mode'), JSON.parse(body)); res.end('ok'); pending?.() })
    return
  }
  if (url.pathname.startsWith('/_astro/') || url.pathname.startsWith('/fonts/')) {
    const filename = path.basename(decodeURIComponent(url.pathname))
    const file = url.pathname.startsWith('/fonts/') ? path.join(katexDist, 'fonts', filename) : path.join(assets, '_astro', filename)
    if (!fs.existsSync(file)) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', filename.endsWith('.woff2') ? 'font/woff2' : filename.endsWith('.woff') ? 'font/woff' : 'font/ttf')
    res.end(fs.readFileSync(file)); return
  }
  const mode = url.searchParams.get('mode') || 'app'
  const dark = mode === 'dark'
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.end(`<!doctype html><html lang="es" class="${dark ? 'dark' : ''}"><meta charset="utf-8"><style>${mode === 'vendor' ? vendorCss : appCss}</style><body><article class="mdx-content course-reading-defaults" style="font-size:20px;max-width:850px;margin:auto">${content}</article><script>
    (async () => {
      await document.fonts.ready;
      const center = element => { const box = element.getBoundingClientRect(); return box.left + box.width / 2; };
      const fractions = [...document.querySelectorAll('.mfrac')].map(fraction => {
        const rows = [...fraction.querySelector(':scope > .vlist-t > .vlist-r > .vlist').children];
        const denominator = rows[0].lastElementChild;
        const bar = rows[1].lastElementChild;
        const numerator = rows[2].lastElementChild;
        return { context: fraction.closest('[data-case]').dataset.case, denominator: center(denominator)-center(bar), numerator: center(numerator)-center(bar), lastLine: getComputedStyle(denominator).textAlignLast };
      });
      const operators = [...document.querySelectorAll('[data-case="operators"] .msupsub, [data-case="operators"] .op-limits > .vlist-t')].map(element => ({ align: getComputedStyle(element).textAlign, lastLine: getComputedStyle(element).textAlignLast }));
      const report = { fractions, operators, paragraph: getComputedStyle(document.querySelector('[data-case="inline-frac"] p')).textAlign, caption: getComputedStyle(document.querySelector('figcaption')).textAlign, errors: document.querySelectorAll('.katex-error').length, overflow: document.body.scrollWidth > innerWidth };
      fetch('/report?mode=${mode}', { method: 'POST', body: JSON.stringify(report) });
    })();
  </script></body></html>`)
})

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  for (const mode of ['vendor', 'app', 'dark']) {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`No browser report for ${mode}`)), 30000)
      const done = error => { clearTimeout(timeout); error ? reject(error) : resolve() }
      pending = () => { if (reports.has(mode)) done() }
      const child = spawn(browser, ['--headless=new', '--no-first-run', '--disable-gpu', '--disable-background-networking', '--window-size=1280,1800', `--user-data-dir=${path.join(temporary, mode)}`, `--screenshot=${path.join(temporary, mode+'.png')}`, `http://127.0.0.1:${server.address().port}/?mode=${mode}`], { windowsHide: true, stdio: 'ignore' })
      children.add(child)
      child.once('error', done)
      child.once('exit', () => children.delete(child))
    })
  }
  for (const [mode, result] of reports) {
    assert.equal(result.errors, 0)
    assert.equal(result.overflow, false)
    assert(result.fractions.length >= 10, `${mode}: all fraction contexts must be measured`)
    for (const fraction of result.fractions) {
      assert(Math.abs(fraction.denominator) <= .75, `${mode}/${fraction.context}: denominator is ${fraction.denominator.toFixed(2)}px off-center (text-align-last: ${fraction.lastLine})`)
      assert(Math.abs(fraction.numerator) <= .75, `${mode}/${fraction.context}: numerator is ${fraction.numerator.toFixed(2)}px off-center`)
    }
    if (mode !== 'vendor') {
      assert.deepEqual(result.operators, reports.get('vendor').operators, 'Integral/sum limits and scripts keep the original KaTeX alignment')
      assert.equal(result.paragraph, 'justify', 'Academic prose must remain justified')
      assert.equal(result.caption, 'center', 'Captions must remain centered')
    }
  }
  console.log('PASS: browser geometry for frac/dfrac, nested fractions, inline/display, aligned, definitions, Formula and tables; justified prose and centered captions preserved; vendor baseline, light and dark.')
} finally {
  server.closeAllConnections()
  server.close()
  for (const child of children) child.kill()
  // Only the fresh temporary directory created by this test can be removed.
  if (!temporary.startsWith(path.join(os.tmpdir(), 'mc361-math-layout-'))) throw new Error('Unexpected browser test directory')
  await new Promise(resolve => setTimeout(resolve, 500))
  fs.rmSync(temporary, { recursive: true, force: true })
}
