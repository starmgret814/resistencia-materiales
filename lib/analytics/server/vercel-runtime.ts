import { execFile } from 'node:child_process'
import { mkdtemp, rm, stat, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { recentVercelMetrics, recentVercelRequests } from './vercel-metrics'
import type { AnalyticsEnv } from './google'
import type { Resource } from '../types'
import { cliFailure } from './diagnostics'

export async function runtimeVercelStatus() {
  const executable = resolve('.tmp/analytics-runtime', process.platform === 'win32' ? 'vercel.exe' : 'vercel')
  const info = await stat(executable).catch(() => null)
  const executableAllowed = info?.isFile() ? await access(executable, constants.X_OK).then(() => true, () => false) : false
  if (!executableAllowed) return { platform: process.platform, arch: process.arch, exists: !!info, executable: false, version: null }
  const directory = await mkdtemp(join(resolve(tmpdir()), 'mc361-vercel-metrics-'))
  try {
    const version = await new Promise<string>((accept, reject) => {
      execFile(executable, ['--version', '--global-config', directory], { cwd: directory, timeout: 8_000, windowsHide: true, maxBuffer: 32_000, env: { PATH: process.env.PATH, HOME: directory, SystemRoot: process.env.SystemRoot, VERCEL_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1', CI: '1' } }, (error, stdout, stderr) => {
        if (error) { const failure = cliFailure(error, stderr || ''); console.warn(JSON.stringify(failure)); return reject(new Error(`Diagnóstico: binario Vercel ${failure.exit ?? 'error'}${failure.signal ? ` ${failure.signal}` : ''}.`)) }
        const version = stdout.match(/\b\d+\.\d+\.\d+\b/)?.[0]
        version ? accept(version) : reject(new Error('Diagnóstico: versión de Vercel CLI no reconocida.'))
      })
    })
    return { platform: process.platform, arch: process.arch, exists: true, executable: true, version }
  } finally {
    if (dirname(directory) === resolve(tmpdir()) && directory.startsWith(join(resolve(tmpdir()), 'mc361-vercel-metrics-'))) await rm(directory, { recursive: true, force: true })
  }
}

export async function runtimeVercelUsage(env: AnalyticsEnv): Promise<{ resources: Resource[]; syncedAt: string }> {
  if (!env.ANALYTICS_VERCEL_TOKEN || ![env.ANALYTICS_VERCEL_PROJECT_ID, env.ANALYTICS_VERCEL_TEAM_SLUG].every(value => /^[A-Za-z0-9_-]+$/.test(value || ''))) throw new Error('Diagnóstico: falta el token API de lectura de Vercel o un identificador configurado no es válido.')
  const temporaryRoot = resolve(tmpdir())
  const directory = await mkdtemp(join(temporaryRoot, 'mc361-vercel-metrics-'))
  const executable = resolve('.tmp/analytics-runtime', process.platform === 'win32' ? 'vercel.exe' : 'vercel')
  // No inherited Google, Cloudinary, OIDC, CLI auth or unrelated process secrets.
  const childEnv = Object.fromEntries(['PATH', 'SystemRoot', 'TEMP', 'TMP', 'SSL_CERT_FILE', 'SSL_CERT_DIR'].flatMap(key => process.env[key] ? [[key, process.env[key]!]] : []))
  const run = (args: string[], timeout: number): Promise<any> => new Promise((accept, reject) => {
    execFile(executable, [...args, '--project', env.ANALYTICS_VERCEL_PROJECT_ID!, '--scope', env.ANALYTICS_VERCEL_TEAM_SLUG!, '--global-config', directory, '--token', env.ANALYTICS_VERCEL_TOKEN!, '--json'], { cwd: directory, windowsHide: true, timeout, maxBuffer: 512_000, env: { ...childEnv, HOME: directory, CI: '1', VERCEL_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' } }, (error, stdout, stderr) => {
      // Node errors include argv. Never return/log that error, stderr or token.
      if (error) {
        const failure = cliFailure(error, stderr || '')
        console.warn(JSON.stringify(failure))
        return reject(new Error(`Diagnóstico: Vercel CLI ${failure.exit ?? 'error'}${failure.signal ? ` ${failure.signal}` : ''}${failure.http ? ` HTTP ${failure.http}` : ''}${failure.code ? ` ${failure.code}` : ''}${failure.reason ? ` / ${failure.reason}` : ''}${failure.timedOut ? ' / tiempo agotado' : ''}.`))
      }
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
