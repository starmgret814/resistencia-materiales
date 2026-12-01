import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import type { AnalyticsEnv } from './google'
import type { Resource } from '../types'

export function localVercelUsage(env: AnalyticsEnv): Promise<{ resources: Resource[]; syncedAt: string }> {
  return new Promise((accept, reject) => {
    execFile(process.execPath, [resolve('scripts/read-vercel-usage.mjs')], { cwd: process.cwd(), windowsHide: true, timeout: 45_000, maxBuffer: 128_000, env: { ...process.env, ANALYTICS_VERCEL_TOKEN: env.ANALYTICS_VERCEL_TOKEN, ANALYTICS_VERCEL_TEAM_SLUG: env.ANALYTICS_VERCEL_TEAM_SLUG, ANALYTICS_VERCEL_PROJECT_ID: env.ANALYTICS_VERCEL_PROJECT_ID } }, (error, stdout) => {
      if (error) return reject(new Error('La consulta local de telemetría reciente no está disponible.'))
      try {
        const data = JSON.parse(stdout)
        if (!Array.isArray(data.resources) || typeof data.syncedAt !== 'string') throw new Error()
        accept(data)
      } catch { reject(new Error('Vercel CLI no devolvió un agregado reciente válido.')) }
    })
  })
}
