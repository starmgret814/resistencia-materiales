import { dateInZone, shiftDate } from './model'
import type { Resource } from './types'
export interface Hypothesis { rate: number; fixedDaily: number; initial: number; resetDay: number | null }
// Hypotheses never become observations, baselines or persisted provider metrics.
export function hypothetical(resource: Resource, visitors: number, growth: number, days: number, input: Hypothesis, today = dateInZone(new Date())) {
  if (![visitors, growth, input.rate, input.fixedDaily, input.initial].every(Number.isFinite) || visitors < 0 || growth < -95 || growth > 500 || input.rate < 0 || input.fixedDaily < 0 || input.initial < 0 || !Number.isInteger(days) || days < 1 || days > 365) return null
  if (resource.period === 'report' || resource.period === 'month' && (!input.resetDay || !Number.isInteger(input.resetDay) || input.resetDay < 1 || input.resetDay > 31)) return null
  const factor = (1 + growth / 100) ** (1 / 30), daily: number[] = [], rows: { label: string; value: number }[] = []
  let total = 0, balance = input.initial, firstLimitDay: number | null = null, peakQuota = 0
  for (let day = 0; day < days; day++) {
    const date = shiftDate(today, day)
    const amount = visitors * factor ** day * input.rate + input.fixedDaily
    daily.push(amount); total += amount
    if (resource.period === 'day') balance = amount
    else if (resource.period === 'rolling30') balance = daily.slice(Math.max(0, day - 29)).reduce((sum, value) => sum + value, 0) + Math.max(0, 29 - day) / 30 * input.initial
    else if (resource.period === 'stock') balance += amount
    else { const lastDay = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate(); if (Number(date.slice(8)) === Math.min(input.resetDay!, lastDay)) balance = 0; balance += amount }
    peakQuota = Math.max(peakQuota, balance)
    if (resource.limit !== null && balance >= resource.limit && firstLimitDay === null) firstLimitDay = day + 1
    rows.push({ label: date, value: balance })
  }
  return { total, peakQuota, firstLimitDay, lastDaily: daily.at(-1)!, rows }
}
export function hypotheticalCapacity(resource: Resource, growth: number, days: number, input: Hypothesis) {
  if (!resource.limit || input.rate <= 0 || !Number.isSafeInteger(Math.floor(resource.limit / input.rate))) return null
  if (!hypothetical(resource, 0, growth, days, input)) return null
  let low = 0, high = Math.floor(resource.limit / input.rate) + 1
  while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (hypothetical(resource, mid, growth, days, input)!.firstLimitDay === null) low = mid; else high = mid }
  return low
}
