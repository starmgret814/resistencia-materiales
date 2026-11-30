import type { Contract, ProviderId, QuotaPeriod, Resource, Service, Settings } from './types'
import { validateRange } from './model'

const fail = (message: string): never => { throw new Error(message) }
const list = (value: unknown, max: number): any[] => Array.isArray(value) && value.length <= max ? value : fail('Lista ausente o demasiado extensa.')
const text = (value: unknown, max = 160): string => typeof value === 'string' && value.trim().length > 0 && value.length <= max ? value.trim() : fail('Texto obligatorio ausente o demasiado extenso.')
const finite = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e16 ? value : fail('Las cantidades deben ser números no negativos y finitos.')
const timestamp = (value: unknown): string => { const date = new Date(text(value)); return Number.isFinite(date.getTime()) && date.getTime() <= Date.now() + 60_000 ? date.toISOString() : fail('La fecha de observación o confirmación no es válida.') }
const futureTimestamp = (value: unknown): string => { const date = new Date(text(value)); return Number.isFinite(date.getTime()) ? date.toISOString() : fail('Fecha de fin no válida.') }
const provider = (value: unknown): ProviderId => ['firebase', 'cloudinary', 'vercel', 'ga4'].includes(String(value)) ? value as ProviderId : fail('Proveedor no admitido.')
const period = (value: unknown): QuotaPeriod => ['day', 'month', 'rolling30', 'stock'].includes(String(value)) ? value as QuotaPeriod : fail('Periodo de cuota no admitido.')
const identifier = (value: unknown): string => /^[a-z][a-z0-9_-]{0,49}$/.test(String(value)) ? value as string : fail('Identificador de recurso no válido.')
const unique = <T>(items: T[], key: (item: T) => string) => { if (new Set(items.map(key)).size !== items.length) fail('No repitas proveedores o recursos.'); return items }
export function validateSettings(input: unknown): Settings {
  if (!input || typeof input !== 'object') fail('Configuración no válida.')
  const data = input as any
  const contracts: Contract[] = unique(list(data.contracts, 4).map((item: any) => {
    const result: Contract = { provider: provider(item.provider), plan: text(item.plan, 100), confirmedAt: timestamp(item.confirmedAt), monthlyCost: item.monthlyCost === null ? null : finite(item.monthlyCost), currency: 'USD', costNote: text(item.costNote, 300), limits: unique(list(item.limits, 20).map((limit: any) => ({ resource: identifier(limit.resource), limit: finite(limit.limit), period: period(limit.period) })), item => item.resource) }
    if (item.currency !== 'USD') fail('Esta versión compara costos en USD; convierte e indica la fuente antes de registrar otra moneda.')
    if (item.paid) result.paid = { name: text(item.paid.name, 100), monthlyBase: finite(item.paid.monthlyBase), rates: unique(list(item.paid.rates, 20).map((rate: any) => ({ resource: identifier(rate.resource), included: finite(rate.included), perUnit: finite(rate.perUnit) })), item => item.resource) }
    return result
  }), item => item.provider)
  const imports: Service[] = unique(list(data.imports, 4).map((item: any) => {
    const id = provider(item.id)
    const observedAt = timestamp(item.observedAt)
    const note = text(item.sourceNote, 300)
    const resources: Resource[] = unique(list(item.resources, 20).map((resource: any) => {
      const resourceObservedAt = resource.observedAt ? timestamp(resource.observedAt) : observedAt
      const kind = period(resource.period)
      const start = kind === 'stock' ? null : timestamp(resource.start)
      const end = kind === 'stock' || kind === 'rolling30' ? null : futureTimestamp(resource.end)
      if (start && Date.parse(start) > Date.parse(resourceObservedAt)) fail('El periodo no puede empezar después de la observación.')
      if (end && start && (Date.parse(end) <= Date.parse(start) || Date.parse(end) < Date.parse(resourceObservedAt))) fail('El periodo debe contener la fecha de observación y tener duración positiva.')
      const result: Resource = { id: identifier(resource.id), label: text(resource.label, 100), unit: text(resource.unit, 30), used: finite(resource.used), limit: resource.limit === null ? null : finite(resource.limit), period: kind, start, end, observedAt: resourceObservedAt, sourceNote: resource.sourceNote ? text(resource.sourceNote, 300) : note, origin: 'manual', limitOrigin: resource.limit === null ? null : 'manual' }
      if (resource.baseline && kind !== 'stock') {
        const timezone = text(resource.baseline.timezone, 70)
        try { new Intl.DateTimeFormat('es', { timeZone: timezone }).format() } catch { fail('Zona horaria no válida.') }
        const range = validateRange(resource.baseline.range?.start, resource.baseline.range?.end)
        result.baseline = { amount: finite(resource.baseline.amount), range, timezone }
      }
      return result
    }), resource => resource.id)
    return { id, name: ({ firebase: 'Firebase', cloudinary: 'Cloudinary', vercel: 'Vercel', ga4: 'Google Analytics' })[id], plan: item.plan ? text(item.plan, 100) : null, syncedAt: observedAt, connection: 'manual' as const, availability: 'Registro manual; disponibilidad no medida', notes: [`Registro manual: ${note}`], resources }
  }), item => item.id)
  return { contracts, imports }
}
// UI serialization deliberately omits internal cache fields and provenance flags.
export function editableSettings(settings: Settings) {
  return { contracts: settings.contracts, imports: settings.imports.map(item => ({ id: item.id, plan: item.plan, observedAt: item.syncedAt, sourceNote: item.notes[0]?.replace(/^Registro manual: /, '') || '', resources: item.resources.map(({ id, label, unit, used, limit, period, start, end, baseline, observedAt, sourceNote }) => ({ id, label, unit, used, limit, period, start, end, observedAt, sourceNote, ...(baseline ? { baseline } : {}) })) })) }
}
