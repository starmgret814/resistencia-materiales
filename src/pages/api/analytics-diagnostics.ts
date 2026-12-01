import type { APIRoute } from 'astro'
import { productionDiagnostics } from '@/lib/analytics/server/production-diagnostics'
import { safeFailure } from '@/lib/analytics/server/diagnostics'
import type { AnalyticsEnv } from '@/lib/analytics/server/google'

export const prerender = false
const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }
export const GET: APIRoute = async ({ locals }) => {
  if (locals.session?.role !== 'admin') return Response.json({ error: 'Solo administradores.' }, { status: 403, headers })
  try {
    return Response.json(await productionDiagnostics({ ...import.meta.env, ...process.env } as unknown as AnalyticsEnv), { headers })
  } catch (error) { return Response.json({ error: safeFailure(error) }, { status: 503, headers }) }
}
