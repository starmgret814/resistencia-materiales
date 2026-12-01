export type ProviderId = 'firebase' | 'cloudinary' | 'vercel' | 'ga4'
export type Origin = 'api' | 'manual'
export type QuotaPeriod = 'day' | 'month' | 'rolling30' | 'stock'
export interface DateRange { start: string; end: string }
export interface Summary { visitors: number; sessions: number; active: number; views: number; duration: number }
export interface DimensionRow { name: string; value: number }
export interface RealtimeTraffic {
  syncedAt: string; windowMinutes: 30
  activeUsers: number | null; views: number | null; eventCount: number | null
  pages: DimensionRow[] | null; events: DimensionRow[] | null
  byMinute?: DimensionRow[] | null; countries?: DimensionRow[] | null
  notes: string[]
  apiQuota?: Resource[]
}
export interface Traffic {
  range: DateRange; previousRange: DateRange; timezone: string; syncedAt: string
  summary: Summary; previous: Summary
  daily: { date: string; visitors: number; views: number; sessions: number }[]
  pages: DimensionRow[]; devices: DimensionRow[]; browsers: DimensionRow[]
  countries: DimensionRow[]; sources: DimensionRow[]; hours: DimensionRow[]; weekdays: DimensionRow[]
  audience: DimensionRow[] | null; notes: string[]
  apiQuota?: Resource[]
  baseline: { range: DateRange; timezone: string; visitorDays: number; days: number }
}
export interface Resource {
  id: string; label: string; unit: string; used: number | null; limit: number | null
  period: QuotaPeriod | 'report'; start: string | null; end: string | null; observedAt: string
  origin: Origin; limitOrigin: Origin | 'documented' | null; sourceNote?: string
  // GA4 reports a request charge and a remaining balance, NOT cumulative usage.
  remaining?: number; requestConsumed?: number
  quotaCategory?: 'core' | 'realtime'; quotaMetric?: string
  // false: operational count may undercount quota; do not infer a remaining balance.
  quotaUsage?: boolean
  // Consumption over an exact, closed interval; stock is never treated as a flow.
  baseline?: { amount: number; range: DateRange; timezone: string }
}
export interface Service {
  id: ProviderId; name: string; plan: string | null; syncedAt: string | null
  connection: 'connected' | 'limited' | 'unconfigured' | 'error' | 'manual'
  detectedPlan?: string | null
  consoleUrl?: string
  activity?: { deployments: number; complete: boolean; start: string; end: string; buildMinutes?: number; lastDeploymentAt?: string | null; lastDeploymentState?: string | null }
  availability: string; notes: string[]; resources: Resource[]
  firebaseInfo?: { checkedAt: string; freeTier: boolean | null; billingEnabled: boolean | null; location: string | null }
  billing?: { start: string; end: string; billed: number; effective: number; currency: 'USD'; scope: 'project'; excludedRows: number; observedAt: string; attributedEstimate: boolean }
}
export interface ServiceBundle { services: Service[]; history: { at: string; services: Service[] }[] }
export interface Contract {
  provider: ProviderId; plan: string; confirmedAt: string
  monthlyCost: number | null; currency: 'USD'; costNote: string
  limits: { resource: string; limit: number; period: QuotaPeriod }[]
  paid?: { name: string; monthlyBase: number; rates: { resource: string; included: number; perUnit: number }[] }
}
export interface Settings { contracts: Contract[]; imports: Service[]; manualHistory?: { at: string; services: Service[] }[] }
export interface Cached<T> { data: T | null; syncedAt: string | null; nextSyncAt: string | null; stale: boolean; note: string | null }
export interface AnalyticsResponse {
  revision: string
  traffic: Cached<Traffic>; resources: Cached<ServiceBundle>; settings: Settings
  configured: { google: boolean; traffic: boolean; cloudinary: boolean; vercel: boolean }
}
export interface Alert { severity: 'info' | 'warning' | 'critical'; title: string; detail: string }
