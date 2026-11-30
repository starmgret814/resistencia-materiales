import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import type { AnalyticsEnv } from './google'

let refresh: Promise<void> | undefined
let retryAt = 0
export function initializeLocalOidc(env: { DEV?: boolean; VERCEL_OIDC_TOKEN_FILE?: string }) {
  // Never inject token contents, override platform configuration, or change env
  // per request. This adapter is exclusively for Astro's local development mode.
  if (env.DEV && env.VERCEL_OIDC_TOKEN_FILE && !process.env.VERCEL_OIDC_TOKEN_FILE) process.env.VERCEL_OIDC_TOKEN_FILE = env.VERCEL_OIDC_TOKEN_FILE
}
export async function ensureLocalOidc(env: AnalyticsEnv) {
  if (!env.VERCEL_OIDC_TOKEN_FILE) return
  const filename = process.env.VERCEL_OIDC_TOKEN_FILE || env.VERCEL_OIDC_TOKEN_FILE
  try {
    const token = (await readFile(filename, 'utf8')).trim()
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
    if (typeof claims.exp === 'number' && claims.exp * 1000 > Date.now() + 60_000) return
  } catch { /* Missing, malformed or expired local file needs renewal. STS validates signatures. */ }
  if (refresh) return refresh
  if (retryAt > Date.now()) throw new Error('La renovación local OIDC está en espera tras un error.')
  refresh = new Promise<void>((accept, reject) => {
    // Official CLI, existing credentials, no token arguments or persistent CLI
    // login. The script atomically renews the file and cleans its isolated auth.
    execFile(process.execPath, [resolve('scripts/refresh-analytics-oidc.mjs')], {
      cwd: process.cwd(), windowsHide: true, timeout: 45_000, maxBuffer: 64_000,
      env: { ...process.env, ANALYTICS_VERCEL_TOKEN: env.ANALYTICS_VERCEL_TOKEN, ANALYTICS_VERCEL_PROJECT_ID: env.ANALYTICS_VERCEL_PROJECT_ID, ANALYTICS_VERCEL_TEAM_ID: env.ANALYTICS_VERCEL_TEAM_ID, VERCEL_OIDC_TOKEN_FILE: filename },
    }, error => { if (error) reject(new Error('No se pudo renovar la identidad local con Vercel CLI.')); else accept() })
  })
  try { await refresh } catch (error) { retryAt = Date.now() + 60_000; throw error } finally { refresh = undefined }
}
