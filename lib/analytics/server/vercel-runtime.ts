import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { recentVercelMetrics, recentVercelRequests } from './vercel-metrics'
import type { AnalyticsEnv } from './google'
import type { Resource } from '../types'

export async function runtimeVercelUsage(env: AnalyticsEnv): Promise<{ resources: Resource[]; syncedAt: string }> {
  if (!env.ANALYTICS_VERCEL_TOKEN || ![env.ANALYTICS_VERCEL_PROJECT_ID, env.ANALYTICS_VERCEL_TEAM_SLUG].every(value => /^[A-Za-z0-9_-]+$/.test(value || ''))) throw new Error('Falta configurar la lectura de Vercel.')
  const temporaryRoot = resolve(tmpdir())
  const directory = await mkdtemp(join(temporaryRoot, 'mc361-vercel-metrics-'))
  const executable = resolve('.tmp/analytics-runtime', process.platform === 'win32' ? 'vercel.exe' : 'vercel')
  // No inherited Google, Cloudinary, OIDC, CLI auth or unrelated process secrets.
  const childEnv = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'SSL_CERT_FILE', 'SSL_CERT_DIR'].flatMap(key => process.env[key] ? [[key, process.env[key]!]] : []))
  const run = (args: string[], timeout: number): Promise<any> => new Promise((accept, reject) => {
    execFile(executable, [...args, '--project', env.ANALYTICS_VERCEL_PROJECT_ID!, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG!, '--global-config', directory, '--token', env.ANALYTICS_VERCEL_TOKEN!, '--json'], { cwd: directory, windowsHide: true, timeout, maxBuffer: 512_000, env: { ...childEnv, CI: '1', VERCEL_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' } }, (error, stdout) => {
      // Node errors include argv. Never return/log that error, stderr or token.
      if (error) return reject(new Error('Vercel CLI no permitió la consulta de métricas.'))
      try { accept(JSON.parse(stdout)) } catch { reject(new Error('Vercel CLI devolvió una respuesta no válida.')) }
    })
  })
  try {
    const metrics = { invocations: { metric: 'vercel.function_invocation.count', aggregation: 'count' }, cpuMs: { metric: 'vercel.function_invocation.function_cpu_time_ms', aggregation: 'sum' }, originBytes: { metric: 'vercel.function_invocation.fot_total_bytes', aggregation: 'sum' } }
    const raw = await run(['metrics', '--data', JSON.stringify({ metrics }), '--since', '15m'], 22_000)
    const resources = recentVercelMetrics(raw, new Date().toISOString(), env.ANALYTICS_VERCEL_PROJECT_ID)
    try {
      const requests = await run(['metrics', 'vercel.request.count', '--aggregation', 'count', '--since', '15m'], 12_000)
      resources.unshift(...recentVercelRequests(requests))
    } catch { /* The request family may fail without discarding function data. */ }
    if (!resources.length) throw new Error('Vercel no entregó métricas recientes verificables.')
    return { resources, syncedAt: new Date().toISOString() }
  } finally {
    // Fresh absolute directory inside the OS temporary root; never remove a
    // user CLI directory, workspace path or computed path outside this root.
    if (dirname(directory) !== temporaryRoot || !directory.startsWith(join(temporaryRoot, 'mc361-vercel-metrics-'))) throw new Error('Ruta temporal no válida.')
    await rm(directory, { recursive: true, force: true })
  }
}
