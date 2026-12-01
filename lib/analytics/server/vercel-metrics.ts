import type { Resource } from '../types'

// A recent Observability interval is NOT the team's monthly included usage.
// Separate IDs prevent plan settings from attaching monthly quotas to these values.
export function recentVercelMetrics(data: any, observedAt = new Date().toISOString(), project?: string): Resource[] {
  const start = data?.meta?.effectiveTimeRange?.start ?? data?.query?.timeRange?.start ?? data?.query?.startTime
  const end = data?.meta?.effectiveTimeRange?.end ?? data?.query?.timeRange?.end ?? data?.query?.endTime
  const startMs = Date.parse(start), endMs = Date.parse(end)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || endMs - startMs > 30 * 60_000) throw new Error('Vercel no confirmó un intervalo reciente válido.')
  if (!Array.isArray(data.summary) || data.summary.length !== 1 || !data.summary[0] || typeof data.summary[0] !== 'object') throw new Error('Vercel no devolvió un total verificable; no se interpreta como cero.')
  if (project && (data.query?.scope?.projectIds?.length !== 1 || data.query.scope.projectIds[0] !== project)) throw new Error('Vercel no confirmó el ámbito del proyecto.')
  const summary = data.summary[0]
  return ([
    ['requests', 'recent_requests', 'Solicitudes CDN · intervalo reciente', 'solicitudes', 1, 'vercel.request.count', 'count', 'count'],
    ['invocations', 'recent_invocations', 'Invocaciones · intervalo reciente', 'invocaciones', 1, 'vercel.function_invocation.count', 'count', 'count'],
    ['cpuMs', 'recent_cpu', 'CPU activa (CPU-h) · intervalo reciente', 'CPU-h', 3_600_000, 'vercel.function_invocation.function_cpu_time_ms', 'sum', 'milliseconds'],
    ['originBytes', 'recent_origin_transfer', 'Transferencia al origen · intervalo reciente', 'bytes', 1, 'vercel.function_invocation.fot_total_bytes', 'sum', 'bytes'],
  ] as const).flatMap(([key, id, label, unit, divisor, metric, aggregation, rawUnit]) => {
    const value = summary[key]
    if (value === undefined || value === null) return []
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Vercel devolvió una métrica reciente no válida.')
    const output = data.meta?.outputs?.[key]
    if (output?.metric !== metric || output.aggregation !== aggregation || output.unit !== rawUnit) throw new Error('Vercel no confirmó la métrica y unidad del agregado.')
    return [{ id, label, unit, used: value / divisor, limit: null, limitOrigin: null, period: 'report', start, end, observedAt, origin: 'api', sourceNote: 'Telemetría del proyecto mediante Vercel CLI oficial. Intervalo confirmado por la respuesta, todos los entornos. El último minuto puede estar incompleto. No es consumo mensual del equipo ni saldo de la cuota Hobby; no se extrapola ni se suma a FOCUS.' } satisfies Resource]
  })
}

// The documented single-metric CLI format differs from --data. Its metric and
// count aggregation identify the unit; its project scope is set by the CLI call.
export function recentVercelRequests(data: any, observedAt = new Date().toISOString()): Resource[] {
  if (data?.query?.metric !== 'vercel.request.count' || data.query.aggregation !== 'count' || data.query.groupBy?.length || data.summary?.length !== 1) throw new Error('Vercel no confirmó el agregado de solicitudes.')
  return recentVercelMetrics({ query: data.query, summary: [{ requests: data.summary[0].vercel_request_count_count }], meta: { outputs: { requests: { metric: data.query.metric, aggregation: data.query.aggregation, unit: 'count' } } } }, observedAt)
}
