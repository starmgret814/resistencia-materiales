// Documented CLI query only. No private API routes, upgrades or remote writes.
import fs from 'node:fs'
import path from 'node:path'
import { parseEnv } from 'node:util'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
const root = path.resolve(import.meta.dirname, '..')
const env = {}
for (const file of ['.env', '.env.local']) if (fs.existsSync(path.join(root, file))) Object.assign(env, parseEnv(fs.readFileSync(path.join(root, file), 'utf8')))
Object.assign(env, process.env)
const directory = path.join(root, '.tmp/analytics-vercel-reader')
fs.mkdirSync(directory, { recursive: true })
const authDir = fs.mkdtempSync(path.join(directory, 'auth-'))
try {
  if (!env.ANALYTICS_VERCEL_TOKEN || !env.ANALYTICS_VERCEL_TEAM_SLUG || !env.ANALYTICS_VERCEL_PROJECT_ID) throw new Error()
  fs.writeFileSync(path.join(authDir, 'auth.json'), JSON.stringify({ token: env.ANALYTICS_VERCEL_TOKEN }), { mode: 0o600 })
  const data = { metrics: { invocations: { metric: 'vercel.function_invocation.count', aggregation: 'count' }, cpuMs: { metric: 'vercel.function_invocation.function_cpu_time_ms', aggregation: 'sum' }, originBytes: { metric: 'vercel.function_invocation.fot_total_bytes', aggregation: 'sum' } } }
  const args = [path.join(root, 'node_modules/vercel/dist/vc.js'), 'metrics', '--data', JSON.stringify(data), '--since', '15m', '--project', env.ANALYTICS_VERCEL_PROJECT_ID, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG, '--global-config', authDir, '--json']
  const cli = spawnSync(process.execPath, args, { cwd: root, env: { ...process.env, CI: '1', DO_NOT_TRACK: '1', VERCEL_TELEMETRY_DISABLED: '1' }, windowsHide: true, timeout: 25_000, maxBuffer: 512_000, encoding: 'utf8' })
  if (cli.status !== 0) {
    if (process.argv.includes('--diagnose')) {
      let code = 'unknown'
      try { code = JSON.parse(cli.stdout).error?.code || code } catch {}
      process.stderr.write(`CLI status: ${cli.status}; code: ${String(code).replace(/[^a-zA-Z0-9_-]/g, '')}\n`)
      fs.writeFileSync(path.join(directory, 'diagnostic.json'), JSON.stringify({ status: cli.status, code: String(code).replace(/[^a-zA-Z0-9_-]/g, '') }))
    }
    throw new Error()
  }
  const raw = JSON.parse(cli.stdout)
  if (process.argv.includes('--diagnose')) fs.writeFileSync(path.join(directory, 'diagnostic.json'), JSON.stringify({ keys: Object.keys(raw), timeRange: raw.query?.timeRange, summary: raw.summary, meta: raw.meta }, null, 2))
  const require = createRequire(import.meta.url)
  const { build } = createRequire(require.resolve('astro/package.json'))('esbuild')
  const outfile = path.join(directory, 'metrics.mjs')
  await build({ entryPoints: [path.join(root, 'lib/analytics/server/vercel-metrics.ts')], outfile, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'silent' })
  const { recentVercelMetrics, recentVercelRequests } = await import(pathToFileURL(outfile).href)
  const resources = recentVercelMetrics(raw, new Date().toISOString(), env.ANALYTICS_VERCEL_PROJECT_ID)
  if (!resources.length) throw new Error()
  // Mixing request and function families in --data was rejected on this Hobby
  // account. Keep the documented recent request-count command independent.
  const requestsArgs = [path.join(root, 'node_modules/vercel/dist/vc.js'), 'metrics', 'vercel.request.count', '--aggregation', 'count', '--since', '15m', '--project', env.ANALYTICS_VERCEL_PROJECT_ID, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG, '--global-config', authDir, '--json']
  const requests = spawnSync(process.execPath, requestsArgs, { cwd: root, env: { ...process.env, CI: '1', DO_NOT_TRACK: '1', VERCEL_TELEMETRY_DISABLED: '1' }, windowsHide: true, timeout: 12_000, maxBuffer: 512_000, encoding: 'utf8' })
  try { if (requests.status === 0) resources.unshift(...recentVercelRequests(JSON.parse(requests.stdout))) } catch { /* Preserve the independently verified function metrics. */ }
  process.stdout.write(JSON.stringify({ resources, syncedAt: new Date().toISOString() }))
} catch {
  process.stderr.write('No se pudo consultar la telemetría reciente con Vercel CLI. No se contrató ningún servicio ni se interpreta el fallo como consumo cero.\n')
  process.exitCode = 1
} finally {
  if (path.dirname(authDir) !== directory) throw new Error('Unexpected auth directory')
  fs.rmSync(authDir, { recursive: true, force: true })
}
