import { useCallback, useEffect, useRef, useState } from 'react'
import type { Cached, RealtimeTraffic } from '@/lib/analytics/types'

// Both realtime panels share in-flight work, including when the dialog is open.
let pending: Promise<Cached<RealtimeTraffic>> | null = null
function query() {
  if (!pending) pending = (async () => {
    const response = await fetch('/api/analytics-realtime', { cache: 'no-store', signal: AbortSignal.timeout(45_000) })
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403
      ? 'Revalida tu sesión de administración.' : 'No se pudo consultar tiempo real; puedes reintentar.')
    const value = await response.json()
    if (!value || !Object.hasOwn(value, 'data')) throw new Error('Respuesta de tiempo real no válida.')
    return value as Cached<RealtimeTraffic>
  })().finally(() => { pending = null })
  return pending
}

export function useAnalyticsRealtime(automatic = false) {
  const [result, setResult] = useState<Cached<RealtimeTraffic> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [deadline, setDeadline] = useState(0)
  const [now, setNow] = useState(Date.now)
  const mounted = useRef(false)
  const active = useRef(false)
  const next = useRef(0)
  const automaticAt = useRef(0)
  const load = useCallback(async () => {
    if (active.current || Date.now() < next.current) return
    active.current = true
    setLoading(true)
    setError('')
    try {
      const value = await query()
      if (!mounted.current) return
      setResult(value)
      setError(value.note || '')
      next.current = Math.max(0, Date.parse(value.nextSyncAt || '') || 0)
    } catch (cause) {
      if (!mounted.current) return
      setError(cause instanceof Error ? cause.message : 'No se pudo consultar tiempo real.')
      next.current = Date.now() + 3_000
    } finally {
      active.current = false
      automaticAt.current = Date.now() + 65_000
      if (mounted.current) { setLoading(false); setDeadline(next.current); setNow(Date.now()) }
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    if (automatic && document.visibilityState !== 'hidden') void load()
    return () => { mounted.current = false }
  }, [automatic, load])
  useEffect(() => {
    if (deadline <= Date.now()) return
    const timer = setInterval(() => { setNow(Date.now()); if (Date.now() >= deadline) clearInterval(timer) }, 1_000)
    return () => clearInterval(timer)
  }, [deadline])
  useEffect(() => {
    if (!automatic || loading) return
    // Leave a five-second opportunity for manual refresh after cache expiry.
    // Schedule relative to completion, never a competing fixed interval.
    const refresh = () => { if (document.visibilityState !== 'hidden' && Date.now() >= Math.max(next.current + 5_000, automaticAt.current)) void load() }
    const timer = setTimeout(refresh, Math.max(1_000, Math.max(deadline + 5_000, automaticAt.current) - Date.now()))
    document.addEventListener('visibilitychange', refresh)
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', refresh) }
  }, [automatic, deadline, loading, load])
  return { result, error, loading, load, waitSeconds: Math.max(0, Math.ceil((deadline - now) / 1_000)) }
}
