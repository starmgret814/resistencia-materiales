import { createHash } from 'node:crypto'
import { defaultRange, shiftDate } from '../model'
import type { Resource, Service } from '../types'
import type { AnalyticsEnv } from './google'

// FOCUS is streamed JSONL. Bound both download size and aggregation cardinality.
export async function billingRows(env: AnalyticsEnv, start: string, end: string): Promise<any[]> {
  const url = new URL('https://api.vercel.com/v1/billing/charges')
  url.search = new URLSearchParams({ teamId: env.ANALYTICS_VERCEL_TEAM_ID!, from: start, to: end }).toString()
  const response = await fetch(url, { headers: { Authorization: `Bearer ${env.ANALYTICS_VERCEL_TOKEN}`, Accept: 'application/x-ndjson' }, signal: AbortSignal.timeout(20_000), cache: 'no-store' })
  if (!response.ok) {
    const error = await response.json().catch(() => null)
    if (response.status === 404 && error?.error?.code === 'costs_not_found') throw new Error('FOCUS no encontró cargos para este equipo en el intervalo consultado. Esto no confirma consumo cero ni ofrece las cantidades usadas; consulta Usage para comprobar su cobertura.')
    throw new Error(`Consumo de Vercel no disponible (HTTP ${response.status}). Revisa el alcance y los permisos de facturación.`)
  }
  if (!response.body) throw new Error('Vercel no entregó un informe de cargos.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let buffer = ''
  const rows: any[] = []
  const line = (value: string) => {
    if (!value.trim()) return
    if (rows.length >= 20_000) throw new Error('El informe supera 20 000 filas; utiliza un registro agregado de Usage.')
    const row = JSON.parse(value)
    if (!row || typeof row !== 'object' || typeof row.SkuId !== 'string') throw new Error('Vercel devolvió una fila FOCUS no reconocida.')
    rows.push(row)
  }
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 2_000_000) throw new Error('El informe supera 2 MB; utiliza el registro agregado de Usage.')
      buffer += decoder.decode(chunk.value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const value of lines) line(value)
    }
    buffer += decoder.decode()
    line(buffer)
    return rows
  } finally { await reader.cancel().catch(() => {}) }
}
export function aggregateBilling(rows: any[], projectId: string, start: string, end: string, observedAt: string) {
  const groups = new Map<string, Resource>()
  let billed = 0
  let effective = 0
  let matched = 0
  let attributedEstimate = false
  let excludedRows = 0
  for (const row of rows) {
    // Team totals and unallocated subscriptions must never become project costs.
    if ((row.Tags?.ProjectId ?? row.Tags?.projectId) !== projectId || row.BillingCurrency !== 'USD') { excludedRows++; continue }
    if (!Number.isFinite(Number(row.BilledCost)) || !Number.isFinite(Number(row.EffectiveCost)) || row.BilledCost === null || row.EffectiveCost === null) throw new Error('El informe contiene costos sin valor verificable.')
    matched++
    billed += Number(row.BilledCost)
    effective += Number(row.EffectiveCost)
    attributedEstimate ||= !!row.x_CostAttribution
    if (row.ChargeCategory !== 'Usage' || row.ConsumedQuantity === null || !Number.isFinite(Number(row.ConsumedQuantity)) || Number(row.ConsumedQuantity) < 0 || typeof row.ConsumedUnit !== 'string') continue
    const id = `sku-${createHash('sha256').update(`${row.SkuId}:${row.ConsumedUnit}`).digest('hex').slice(0, 16)}`
    const old = groups.get(id)
    if (old) old.used! += Number(row.ConsumedQuantity)
    else {
      if (groups.size >= 30) throw new Error('Hay más de 30 unidades de consumo; registra un agregado desde Usage.')
      groups.set(id, { id, label: String(row.ServiceName || row.SkuId).slice(0, 100), unit: row.ConsumedUnit.slice(0, 30), used: Number(row.ConsumedQuantity), limit: null, limitOrigin: null, period: 'report', start, end, observedAt, origin: 'api' })
    }
  }
  const billing: Service['billing'] = matched ? { start, end, billed, effective, currency: 'USD', scope: 'project', excludedRows, observedAt, attributedEstimate } : undefined
  return { resources: [...groups.values()], billing, matched, excludedRows }
}
export async function loadVercelBilling(env: AnalyticsEnv) {
  // UTC, closed daily buckets; this is an observation interval, never a quota reset.
  const range = defaultRange(new Date(Date.now() - 86_400_000), 30)
  const start = `${range.start}T00:00:00.000Z`
  const end = `${shiftDate(range.end, 1)}T00:00:00.000Z`
  const rows = await billingRows(env, start, end)
  return aggregateBilling(rows, env.ANALYTICS_VERCEL_PROJECT_ID!, start, end, new Date().toISOString())
}
