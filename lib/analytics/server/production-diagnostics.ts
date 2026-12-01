import { googleIdentityStatus, googleToken, type AnalyticsEnv } from './google'
import { monitoring } from './firestore-metrics'
import { firestoreStorage } from './firebase-metadata'
import { runtimeVercelStatus, runtimeVercelUsage } from './vercel-runtime'
import { safeFailure } from './diagnostics'

let pending: Promise<unknown> | undefined
let last: { at: number; result: unknown } | undefined
export async function productionDiagnostics(env: AnalyticsEnv) {
  if (env.VERCEL_ENV !== 'production' || process.env.VERCEL_ENV !== 'production') throw new Error('Diagnóstico: se requiere una función de producción.')
  if (pending) return pending
  if (last && Date.now() - last.at < 60_000) return last.result
  const check = async (read: () => Promise<unknown>) => {
    try { return { ok: true, result: await read() } }
    catch (error) { return { ok: false, error: safeFailure(error) } }
  }
  pending = (async () => {
    const [google, vercel] = await Promise.all([
      check(async () => {
        const identity = await googleIdentityStatus(env)
        const token = await googleToken(env, 'monitoring')
        const end = new Date(Math.floor((Date.now() - 5 * 60_000) / 900_000) * 900_000).toISOString()
        const start = new Date(Date.parse(end) - 3_600_000).toISOString()
        const [quota, documents, storage] = await Promise.all([
          check(async () => ({ value: await monitoring(token, env.GCP_PROJECT_ID!, 'read', start, end, true), start, end })),
          check(async () => ({ value: await monitoring(token, env.GCP_PROJECT_ID!, 'read', start, end), start, end })),
          check(async () => { const data = await firestoreStorage(token, env.GCP_PROJECT_ID!); return { bytes: data.used, observedAt: data.observedAt } }),
        ])
        return { identity, access: 'direct-wif', quota, documents, storage }
      }),
      check(async () => {
        const binary = await runtimeVercelStatus()
        if (!binary.executable || !binary.version) return { binary, metrics: { ok: false, error: 'Binario no ejecutable o ausente.' } }
        const metrics = await check(async () => {
          const data = await runtimeVercelUsage(env)
          return { syncedAt: data.syncedAt, resources: data.resources }
        })
        return { binary, metrics }
      }),
    ])
    const result = { checkedAt: new Date().toISOString(), environment: 'production', node: process.version, google, vercel, monthlyUsageVerified: false }
    // No values, identities, project IDs, assertions or tokens in the log.
    console.info(JSON.stringify({ event: 'analytics.production_diagnostics', googleBlockCompleted: google.ok, vercelBlockCompleted: vercel.ok }))
    last = { at: Date.now(), result }
    return result
  })()
  try { return await pending } finally { pending = undefined }
}
