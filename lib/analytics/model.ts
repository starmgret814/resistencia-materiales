import type { Alert, Contract, DateRange, Resource, Service, Traffic } from './types'

export const DAY = 86_400_000
export const HORIZONS = [7, 30, 90, 180, 365] as const
export function dateInZone(now: Date, timezone = 'America/Lima') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
export function shiftDate(date: string, days: number) { return new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10) }
export function rangeDays(range: DateRange) { return Math.round((Date.parse(range.end) - Date.parse(range.start)) / DAY) + 1 }
export function defaultRange(now = new Date(), days = 30): DateRange {
  const end = dateInZone(now)
  return { start: shiftDate(end, 1 - days), end }
}
export function validateRange(start: unknown, end: unknown, now = new Date()): DateRange {
  const valid = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
  if (!valid(start) || !valid(end)) throw new Error('Indica fechas válidas.')
  const range = { start, end }
  if (rangeDays(range) < 1 || rangeDays(range) > 366 || end > dateInZone(now)) throw new Error('El rango debe tener entre 1 y 366 días y no incluir fechas futuras.')
  return range
}
export function previousRange(range: DateRange): DateRange { return { start: shiftDate(range.start, -rangeDays(range)), end: shiftDate(range.start, -1) } }
export function percentChange(current: number, previous: number): number | null { return previous > 0 ? (current - previous) / previous * 100 : null }

// Resolve local midnight without hardcoding UTC offsets (Pacific quotas cross DST).
export function midnight(date: string, timezone: string): Date {
  const target = Date.parse(`${date}T00:00:00Z`)
  let value = target
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
  for (let n = 0; n < 4; n++) {
    const parts = Object.fromEntries(formatter.formatToParts(value).map(part => [part.type, part.value]))
    const actual = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`)
    value += target - actual
  }
  return new Date(value)
}
export function dailyQuota(now: Date, timezone = 'America/Los_Angeles') {
  const date = dateInZone(now, timezone)
  return { start: midnight(date, timezone).toISOString(), end: midnight(shiftDate(date, 1), timezone).toISOString() }
}
export function utilization(resource: Resource) { return resource.quotaUsage !== false && resource.used !== null && resource.limit !== null && resource.limit > 0 ? resource.used / resource.limit * 100 : null }
export function resourceRate(resource: Resource, traffic: Traffic | null) {
  const base = resource.baseline
  const visitors = traffic?.baseline
  if (resource.quotaUsage === false || !base || !visitors || resource.period === 'stock' || visitors.days < 7 || visitors.visitorDays <= 0 || base.amount <= 0 || base.timezone !== visitors.timezone || base.range.start !== visitors.range.start || base.range.end !== visitors.range.end) return null
  return base.amount / visitors.visitorDays
}
export function capacity(resource: Resource, traffic: Traffic | null) {
  const rate = resourceRate(resource, traffic)
  if (!rate || resource.limit === null || resource.limit <= 0 || (resource.period !== 'day' && resource.period !== 'rolling30')) return null
  const daily = resource.limit / rate / (resource.period === 'day' ? 1 : 30)
  return { daily: Math.floor(daily), monthly: Math.floor(daily * 30), rate }
}
export function simulate(resource: Resource, traffic: Traffic | null, dailyVisitors: number, monthlyGrowth: number, days: number) {
  const rate = resourceRate(resource, traffic)
  if (!rate || !Number.isFinite(dailyVisitors) || dailyVisitors < 0 || !Number.isFinite(monthlyGrowth) || monthlyGrowth < -95 || monthlyGrowth > 500 || !Number.isInteger(days) || days < 1 || days > 365) return null
  const factor = (1 + monthlyGrowth / 100) ** (1 / 30)
  const consumption: number[] = []
  let firstLimitDay: number | null = null
  let peakQuota = 0
  for (let i = 0; i < days; i++) {
    consumption.push(dailyVisitors * factor ** i * rate)
    // A daily quota resets daily. A rolling quota drops usage older than 30 days.
    // Seed a rolling window from the measured daily mean, never sum a lifetime total.
    const quota = resource.period === 'day' ? consumption[i] : resource.period === 'rolling30'
      ? consumption.slice(Math.max(0, i - 29), i + 1).reduce((a, b) => a + b, 0) + Math.max(0, 29 - i) * resource.baseline!.amount / rangeDays(resource.baseline!.range)
      : null
    if (quota !== null) {
      peakQuota = Math.max(peakQuota, quota)
      if (resource.limit !== null && quota >= resource.limit && firstLimitDay === null) firstLimitDay = i + 1
    }
  }
  return { total: consumption.reduce((a, b) => a + b, 0), peakQuota, firstLimitDay, lastDaily: consumption[days - 1] }
}
export function paidCost(contract: Contract, services: Service[], traffic: Traffic | null, visitors: number, growth: number) {
  if (!contract.paid || !contract.limits.length) return null
  const service = services.find(service => service.id === contract.provider)
  let cost = contract.paid.monthlyBase
  // Require a tariff for every monitored contract resource, and a measurable flow.
  for (const limit of contract.limits) {
    const tariff = contract.paid.rates.find(rate => rate.resource === limit.resource)
    const resource = service?.resources.find(resource => resource.id === limit.resource)
    const projection = resource && simulate(resource, traffic, visitors, growth, 30)
    if (!tariff || !projection) return null
    cost += Math.max(0, projection.total - tariff.included) * tariff.perUnit
  }
  return cost
}
export function buildAlerts(services: Service[], traffic: Traffic | null, now = new Date(), history: { at: string; services: Service[] }[] = []): Alert[] {
  const alerts: Alert[] = []
  for (const service of services) {
    if (service.connection === 'error') alerts.push({ severity: 'warning', title: `${service.name}: sincronización fallida`, detail: 'Comprueba credenciales y permisos. El fallo de lectura no demuestra una caída del servicio.' })
    for (const resource of service.resources) {
      const pct = utilization(resource)
      const old = history.flatMap(entry => entry.services.filter(item => item.id === service.id).flatMap(item => item.resources.filter(item => item.id === resource.id && item.unit === resource.unit && item.period === resource.period && item.origin === resource.origin && item.used !== null && item.observedAt < resource.observedAt)))
      const samples = [...new Map(old.map(item => [item.observedAt.slice(0, 10), item])).values()].slice(-7)
      if (resource.period !== 'day' && resource.used !== null && samples.length >= 7) {
        const average = samples.reduce((sum, item) => sum + item.used!, 0) / samples.length
        if (average >= 10 && resource.used > average * 2.5) alerts.push({ severity: 'warning', title: `${service.name} · ${resource.label}: nivel inusual de consumo`, detail: 'La última observación supera 2,5 veces la media de siete observaciones diarias comparables. Revisa cambios de plan, subidas y tráfico; esto no demuestra una incidencia.' })
      }
      if (resource.end && resource.period !== 'stock' && resource.period !== 'rolling30' && resource.period !== 'report' && Date.parse(resource.end) <= now.getTime()) {
        alerts.push({ severity: 'info', title: `${service.name} · ${resource.label}: periodo cerrado`, detail: 'Sincroniza o registra el periodo vigente antes de evaluar su cuota.' }); continue
      }
      if (pct !== null && pct >= 50) {
        const threshold = [100, 90, 75, 50].find(value => pct >= value)!
        alerts.push({ severity: threshold >= 90 ? 'critical' : 'warning', title: `${service.name} · ${resource.label}: umbral ${threshold} %`, detail: `${pct.toFixed(1)} % utilizado. ${resource.period === 'stock' ? 'Revisa archivos y duplicados antes de ampliar almacenamiento.' : 'Revisa caché, solicitudes repetidas y el periodo de renovación.'}` })
      }
      if (pct !== null && pct >= 50 && service.id === 'cloudinary') alerts.push({ severity: 'info', title: 'Optimizar entrega de imágenes', detail: 'La cuota de imágenes supera el 50 %. Revisa dimensiones, formatos automáticos y carga diferida en las páginas más visitadas.' })
    }
  }
  if (traffic && traffic.daily.length >= 8) {
    const series = traffic.daily.slice(-8)
    const mean = series.slice(0, -1).reduce((sum, day) => sum + day.views, 0) / 7
    const last = series[7]
    if (mean >= 10 && last.views > mean * 2.5) alerts.push({ severity: 'warning', title: 'Aumento inusual de tráfico', detail: `${last.date}: ${last.views} páginas vistas frente a ${Math.round(mean)} de media en los 7 días anteriores. Investiga la fuente antes de atribuirlo a crecimiento sostenido.` })
  }
  return alerts
}
