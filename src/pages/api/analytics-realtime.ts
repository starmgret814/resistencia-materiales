import type { APIRoute } from 'astro'
import { cachedRealtime } from '@/lib/analytics/server/realtime'
import { hasGoogle, type AnalyticsEnv } from '@/lib/analytics/server/google'

const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }
export const GET: APIRoute = async ({ locals }) => {
  if (locals.session?.role !== 'admin') return Response.json({ error: 'Solo administradores.' }, { status: 403, headers })
  const env = { ...import.meta.env, ...process.env } as unknown as AnalyticsEnv
  if (!hasGoogle(env) || !env.ANALYTICS_GA4_PROPERTY_ID) return Response.json({ data: null, syncedAt: null, nextSyncAt: null, stale: false, note: 'Configura Google OIDC y la propiedad GA4 para consultar tiempo real.' }, { headers })
  return Response.json(await cachedRealtime(env), { headers })
}
