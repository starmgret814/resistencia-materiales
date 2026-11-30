import { defaultRange, previousRange, rangeDays } from '../model'
import type { DateRange, DimensionRow, Resource, Summary, Traffic } from '../types'
import { fetchJSON, googleToken, type AnalyticsEnv } from './google'

const metricNames = ['totalUsers', 'sessions', 'activeUsers', 'screenPageViews', 'averageSessionDuration']
const rowNumbers = (row: any): number[] => {
  if (!row) return []
  if (!Array.isArray(row.metricValues)) throw new Error('GA4 devolvió una fila sin métricas verificables.')
  return row.metricValues.map((value: any) => {
    const number = Number(value.value)
    if (value.value === null || value.value === undefined || value.value === '' || !Number.isFinite(number) || number < 0) throw new Error('GA4 devolvió un valor no válido; no se sustituirá por cero.')
    return number
  })
}
const summary = (report: any): Summary => {
  const [visitors = 0, sessions = 0, active = 0, views = 0, duration = 0] = rowNumbers(report.rows?.[0])
  return { visitors, sessions, active, views, duration }
}
const dimensions = (report: any): DimensionRow[] => (report.rows || []).map((row: any) => ({ name: row.dimensionValues.map((value: any) => value.value).join(' / '), value: rowNumbers(row)[0] }))
export function trafficQuota(report: any): Resource[] {
  return ([['tokensPerDay', 'Tokens API / día'], ['tokensPerHour', 'Tokens API / hora'], ['concurrentRequests', 'Consultas simultáneas']] as const).flatMap(([id, label]) => {
    const status = report?.propertyQuota?.[id]
    if (!status || !Number.isSafeInteger(status.remaining) || status.remaining < 0 || status.consumed !== undefined && (!Number.isSafeInteger(status.consumed) || status.consumed < 0)) return []
    const used = status.consumed ?? 0 // protobuf omits the numeric default zero
    return [{ id: id === 'tokensPerDay' ? 'api_tokens_day' : id === 'tokensPerHour' ? 'api_tokens_hour' : 'api_concurrent', label, unit: id === 'concurrentRequests' ? 'consultas' : 'tokens', used, limit: used + status.remaining, period: 'report' as const, start: null, end: null, observedAt: new Date().toISOString(), origin: 'api' as const, limitOrigin: 'api' as const, sourceNote: 'Instantánea propertyQuota del informe Data API. Es consumo de consultas, no de visitantes. Google administra la renovación diaria/horaria; no se inventa su próxima fecha.' }]
  })
}
export async function loadTraffic(env: AnalyticsEnv, range: DateRange): Promise<Traffic> {
  if (!/^\d+$/.test(env.ANALYTICS_GA4_PROPERTY_ID || '')) throw new Error('Configura el identificador numérico de la propiedad GA4; no es el código G-.')
  const token = await googleToken(env)
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${env.ANALYTICS_GA4_PROPERTY_ID}:batchRunReports`
  const request = (dates: DateRange, dims: string[], metrics: string[], limit = 100) => ({ dateRanges: [{ startDate: dates.start, endDate: dates.end }], dimensions: dims.map(name => ({ name })), metrics: metrics.map(name => ({ name })), limit: String(limit), orderBys: dims[0] === 'date' ? [{ dimension: { dimensionName: 'date' } }] : dims.length ? [{ metric: { metricName: metrics[0] }, desc: true }] : [], returnPropertyQuota: true })
  const batch = async (requests: object[]) => {
    const data = await fetchJSON(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ requests }) })
    if (!Array.isArray(data.reports) || data.reports.length !== requests.length) throw new Error('GA4 devolvió un informe incompleto.')
    return data.reports
  }
  const previous = previousRange(range)
  const baseline = defaultRange(new Date(Date.now() - 86_400_000), 30)
  const [[totals, prior, daily, pages, base], [devices, browsers, countries, sources, hours]] = await Promise.all([batch([
    request(range, [], metricNames), request(previous, [], metricNames),
    request(range, ['date'], ['totalUsers', 'screenPageViews', 'sessions'], 366),
    request(range, ['pagePath'], ['screenPageViews'], 100), request(baseline, ['date'], ['totalUsers'], 31),
  ]), batch([
    request(range, ['deviceCategory'], ['sessions']), request(range, ['browser'], ['sessions']),
    request(range, ['country'], ['sessions']), request(range, ['sessionDefaultChannelGroup'], ['sessions']),
    request(range, ['dayOfWeek', 'hour'], ['screenPageViews'], 168),
  ])])
  const notes = ['GA4 mide navegadores con consentimiento; bloqueadores y rechazos producen cobertura parcial. Usuarios activos y duración siguen las definiciones de GA4; no son personas conectadas en este instante.', 'Las páginas muestran las 100 rutas con más vistas; dispositivos, países y fuentes se expresan en sesiones.']
  if (summary(totals).views === 0) notes.push('GA4 respondió correctamente, pero no registra vistas en este intervalo. Comprueba que el etiquetado esté publicado y que existan visitas con consentimiento; los ceros no confirman ausencia de visitantes reales.')
  let audience: DimensionRow[] | null = null
  if (env.ANALYTICS_GA4_AUDIENCE_DIMENSION === 'customEvent:workspace_audience') {
    try {
      const [report] = await batch([request(range, ['customEvent:workspace_audience'], ['screenPageViews'])])
      audience = dimensions(report)
    } catch { notes.push('Registra workspace_audience como dimensión personalizada de evento en GA4. La segmentación no está disponible para datos anteriores a su registro.') }
  } else notes.push('Segmentación pendiente: registra workspace_audience en GA4 y habilita la dimensión en el servidor.')
  for (const report of [totals, prior, daily, pages, base, devices, browsers, countries, sources, hours]) {
    if (report.metadata?.subjectToThresholding) notes.push('Google aplica umbrales de privacidad a parte de estos informes.')
    if (report.metadata?.samplingMetadatas?.length) notes.push('Parte de este informe está muestreada por Google; consulta GA4 para conocer su cobertura.')
    if (report.metadata?.dataLossFromOtherRow) notes.push('GA4 agrupa parte de las dimensiones en «otros».')
  }
  const timezone = totals.metadata?.timeZone
  if (typeof timezone !== 'string') throw new Error('GA4 no informó su zona horaria; no se mezclarán periodos sin verificarla.')
  // Fill missing dates with zero only after a successful provider report.
  const dailyRows = new Map<string, any>((daily.rows || []).map((row: any) => [row.dimensionValues[0].value, row]))
  const days = Array.from({ length: rangeDays(range) }, (_, index) => {
    const date = new Date(Date.parse(range.start) + index * 86_400_000).toISOString().slice(0, 10)
    const [visitors = 0, views = 0, sessions = 0] = rowNumbers(dailyRows.get(date.replaceAll('-', '')))
    return { date, visitors, views, sessions }
  })
  const heat = dimensions(hours)
  const weekdays = Array.from({ length: 7 }, (_, day) => ({ name: String(day), value: heat.filter(row => row.name.startsWith(`${day} / `)).reduce((sum, row) => sum + row.value, 0) }))
  return { apiQuota: trafficQuota(totals), range, previousRange: previous, timezone, syncedAt: new Date().toISOString(), summary: summary(totals), previous: summary(prior), daily: days, pages: dimensions(pages), devices: dimensions(devices), browsers: dimensions(browsers), countries: dimensions(countries), sources: dimensions(sources), hours: heat, weekdays, audience, notes: [...new Set(notes)], baseline: { range: baseline, timezone, visitorDays: (base.rows || []).reduce((sum: number, row: any) => sum + rowNumbers(row)[0], 0), days: (base.rows || []).length } }
}
