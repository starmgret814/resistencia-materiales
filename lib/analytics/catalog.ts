import type { Contract, ProviderId, Resource, Service, Settings } from './types'

export const PROVIDERS: ProviderId[] = ['firebase', 'cloudinary', 'vercel', 'ga4']
export interface Plan { name: string; monthly: number | null; limits: Contract['limits']; note?: string }
export interface ResourceDefinition { id: string; label: string; unit: string; period: Resource['period'] }
export const CATALOG: Record<ProviderId, { name: string; current: string; source: string; console: string; plans: Plan[]; resources: ResourceDefinition[] }> = {
  firebase: { name: 'Firebase', current: 'Spark', source: 'https://firebase.google.com/docs/firestore/quotas', console: 'https://console.firebase.google.com/project/resistencia-materiales/firestore/usage',
    resources: [{ id: 'read', label: 'Lecturas', unit: 'operaciones', period: 'day' }, { id: 'write', label: 'Escrituras', unit: 'operaciones', period: 'day' }, { id: 'delete', label: 'Eliminaciones', unit: 'operaciones', period: 'day' }, { id: 'storage', label: 'Almacenamiento', unit: 'bytes', period: 'stock' }, { id: 'egress', label: 'Transferencia saliente', unit: 'bytes', period: 'month' }],
    plans: [{ name: 'Spark', monthly: 0, limits: [{ resource: 'read', limit: 50000, period: 'day' }, { resource: 'write', limit: 20000, period: 'day' }, { resource: 'delete', limit: 20000, period: 'day' }, { resource: 'storage', limit: 1073741824, period: 'stock' }, { resource: 'egress', limit: 10737418240, period: 'month' }] }, { name: 'Blaze', monthly: 0, limits: [], note: 'Pago por uso según región. La base de 0 USD no incluye consumo facturable.' }] },
  cloudinary: { name: 'Cloudinary', current: 'Free', source: 'https://cloudinary.com/pricing', console: 'https://console.cloudinary.com/',
    resources: [{ id: 'credits', label: 'Créditos compartidos', unit: 'créditos', period: 'rolling30' }, { id: 'bandwidth', label: 'Transferencia de imágenes', unit: 'bytes', period: 'rolling30' }, { id: 'transformations', label: 'Transformaciones', unit: 'transformaciones', period: 'rolling30' }, { id: 'storage', label: 'Almacenamiento', unit: 'bytes', period: 'stock' }],
    plans: [{ name: 'Free', monthly: 0, limits: [{ resource: 'credits', limit: 25, period: 'rolling30' }] }, { name: 'Plus', monthly: 99, limits: [{ resource: 'credits', limit: 225, period: 'rolling30' }], note: 'Referencia con pago mensual; los descuentos anuales no se aplican.' }, { name: 'Advanced', monthly: 249, limits: [{ resource: 'credits', limit: 600, period: 'rolling30' }] }] },
  vercel: { name: 'Vercel', current: 'Hobby', source: 'https://vercel.com/docs/plans/hobby', console: 'https://vercel.com/dashboard/usage',
    resources: [{ id: 'bandwidth', label: 'Fast Data Transfer', unit: 'bytes', period: 'month' }, { id: 'origin_transfer', label: 'Fast Origin Transfer', unit: 'bytes', period: 'month' }, { id: 'requests', label: 'Solicitudes CDN', unit: 'solicitudes', period: 'month' }, { id: 'invocations', label: 'Invocaciones de funciones', unit: 'invocaciones', period: 'month' }, { id: 'cpu', label: 'CPU activa', unit: 'CPU-h', period: 'month' }, { id: 'memory', label: 'Memoria provisionada', unit: 'GB-h', period: 'month' }],
    plans: [{ name: 'Hobby', monthly: 0, limits: [{ resource: 'bandwidth', limit: 100e9, period: 'month' }, { resource: 'origin_transfer', limit: 10e9, period: 'month' }, { resource: 'requests', limit: 1e6, period: 'month' }, { resource: 'invocations', limit: 1e6, period: 'month' }, { resource: 'cpu', limit: 4, period: 'month' }, { resource: 'memory', limit: 360, period: 'month' }], note: 'Límites de ámbito equipo. Hobby no tiene ciclo de facturación; comprueba la ventana concreta en Usage.' }, { name: 'Pro', monthly: null, limits: [], note: 'Registrar asientos, crédito y tarifas según la cotización vigente; no asumir recursos ilimitados.' }, { name: 'Enterprise', monthly: null, limits: [] }] },
  ga4: { name: 'Google Analytics', current: 'Estándar', source: 'https://developers.google.com/analytics/devguides/reporting/data/v1/quotas', console: 'https://analytics.google.com/analytics/web/', resources: [], plans: [{ name: 'Estándar', monthly: 0, limits: [] }, { name: 'Analytics 360', monthly: null, limits: [], note: 'Precio contractual; requiere cotización.' }] },
}
export function knownPlan(id: ProviderId, name: string | null | undefined) { return CATALOG[id].plans.find(plan => plan.name.toLowerCase() === name?.toLowerCase()) }
export function planFor(service: Service, settings: Settings) {
  const registered = settings.contracts.find(item => item.provider === service.id)
  const detected = service.detectedPlan !== undefined ? service.detectedPlan : (['connected', 'limited'].includes(service.connection) ? service.plan : null)
  const name = detected || registered?.plan || service.plan || CATALOG[service.id].current
  const known = knownPlan(service.id, name)
  const matches = registered?.plan.toLowerCase() === name.toLowerCase()
  // Current free subscriptions are explicitly confirmed by the administrator.
  // A newly detected paid plan never silently inherits that zero.
  const cost = matches ? registered!.monthlyCost : known?.monthly === 0 && name.toLowerCase() === CATALOG[service.id].current.toLowerCase() ? 0 : null
  return { name: known?.name || name, cost, source: detected ? 'API' : registered ? 'Registro confirmado' : 'Planes actuales confirmados', mismatch: !!detected && !!registered && detected.toLowerCase() !== registered.plan.toLowerCase() }
}
export function presentedServices(input: Service[], settings: Settings): Service[] {
  return PROVIDERS.map(id => {
    const original = input.find(service => service.id === id)
    const service: Service = original || { id, name: CATALOG[id].name, plan: null, connection: 'unconfigured', syncedAt: null, availability: '', resources: [], notes: [] }
    const limited = id === 'firebase' && service.firebaseInfo?.billingEnabled === false && service.notes.some(note => note.startsWith('Cloud Monitoring exige'))
    const normalized = { ...service, connection: limited ? 'limited' as const : service.connection }
    const plan = planFor(normalized, settings)
    const limits = knownPlan(id, plan.name)?.limits || []
    const contract = settings.contracts.find(item => item.provider === id && item.plan.toLowerCase() === plan.name.toLowerCase())
    const resources = service.resources.map(resource => {
      const confirmed = contract?.limits.find(item => item.resource === resource.id && item.period === resource.period)
      const documented = limits.find(item => item.resource === resource.id && item.period === resource.period)
      if (resource.limitOrigin === 'api') return resource
      if (confirmed) return { ...resource, limit: confirmed.limit, limitOrigin: 'manual' as const }
      if (documented) return { ...resource, limit: documented.limit, limitOrigin: 'documented' as const }
      return resource
    })
    for (const definition of CATALOG[id].resources) if (!resources.some(item => item.id === definition.id)) {
      const confirmed = contract?.limits.find(item => item.resource === definition.id)
      const limit = confirmed || limits.find(item => item.resource === definition.id)
      resources.push({ ...definition, used: null, limit: limit?.limit ?? null, limitOrigin: confirmed ? 'manual' : limit ? 'documented' : null, start: null, end: null, observedAt: service.syncedAt || '', origin: 'api' })
    }
    return { ...normalized, resources }
  })
}
