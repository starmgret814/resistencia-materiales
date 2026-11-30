/**
 * Realtime traffic view panel for the Traffic tab.
 * Polls /api/analytics-realtime every 60s while visible and mounted.
 * Reuses the existing AnalyticsRealtime diagnostic logic but with auto-polling.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Activity, RefreshCw } from 'lucide-react'
import type { Cached, DimensionRow, RealtimeTraffic } from '@/lib/analytics/types'

const num = (v: number | null | undefined) =>
  v == null ? '—' : new Intl.NumberFormat('es-PE').format(v)

const timeFmt = new Intl.DateTimeFormat('es-PE', { timeStyle: 'medium', timeZone: 'America/Lima' })

const POLL_MS = 60_000

export default function RealtimeDashboard() {
  const [result, setResult] = useState<Cached<RealtimeTraffic> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)

  const fetch_data = useCallback(async (manual = false) => {
    if (abortRef.current) return // already in flight
    const ctrl = new AbortController()
    abortRef.current = ctrl
    if (manual) setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/analytics-realtime', { cache: 'no-store', signal: ctrl.signal })
      if (!res.ok) {
        throw new Error(
          res.status === 401 || res.status === 403
            ? 'Revalida tu sesión de administración.'
            : 'No se pudo consultar tiempo real; no se interpreta como cero.',
        )
      }
      const json = await res.json()
      if (!Object.hasOwn(json, 'data')) throw new Error('Respuesta de tiempo real no válida.')
      if (mountedRef.current && !ctrl.signal.aborted) {
        setResult(json)
        setError('')
      }
    } catch (cause) {
      if (mountedRef.current && !ctrl.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Error de conexión con tiempo real.')
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null
      if (manual && mountedRef.current) setLoading(false)
    }
  }, [])

  // Auto-poll while visible
  useEffect(() => {
    mountedRef.current = true
    // Initial load
    void fetch_data()

    const schedule = () => {
      timerRef.current = setTimeout(() => {
        if (document.visibilityState !== 'hidden') void fetch_data()
        schedule()
      }, POLL_MS)
    }
    schedule()

    const onVisibility = () => {
      if (document.visibilityState === 'visible') void fetch_data()
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      mountedRef.current = false
      if (timerRef.current) clearTimeout(timerRef.current)
      if (abortRef.current) { abortRef.current.abort(); abortRef.current = null }
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [fetch_data])

  const data = result?.data
  const cooldown = !!(result?.nextSyncAt && Date.parse(result.nextSyncAt) > Date.now())

  return (
    <div className="an-stack">
      {/* Header row */}
      <div className="an-rt-header">
        <div>
          <h2 className="an-rt-title">
            <Activity size={16} aria-hidden="true" className="an-rt-icon" />
            Actividad en tiempo real
          </h2>
          <p className="an-caption">Ventana móvil de 30 minutos · GA4 · Solo actividad con consentimiento</p>
        </div>
        <button
          type="button"
          className="an-button"
          onClick={() => void fetch_data(true)}
          disabled={loading || cooldown}
          title={cooldown ? 'Caché de 60 s — próxima actualización disponible en breve' : 'Actualizar ahora'}
        >
          <RefreshCw size={13} className={loading ? 'an-spin' : ''} />
          {loading ? 'Consultando…' : data ? 'Actualizar' : 'Consultar'}
        </button>
      </div>

      {/* KPIs */}
      {data && (
        <>
          <div className="an-metrics an-metrics-three">
            <div className="an-kpi">
              <span>Usuarios activos</span>
              <strong className="an-rt-big">{num(data.activeUsers)}</strong>
              <small>últimos 30 min</small>
            </div>
            <div className="an-kpi">
              <span>Páginas vistas</span>
              <strong>{num(data.views)}</strong>
              <small>en la ventana</small>
            </div>
            <div className="an-kpi">
              <span>Eventos registrados</span>
              <strong>{num(data.eventCount)}</strong>
              <small>en la ventana</small>
            </div>
          </div>

          {data.byMinute && (
            <div className="an-panel">
              <div className="an-panel-head">
                <h3>Actividad por minuto</h3>
                <span className="an-panel-sub">Usuarios activos · últimos 30 minutos</span>
              </div>
              <div className="an-panel-body">
                <MinuteBars rows={data.byMinute} />
              </div>
            </div>
          )}

          <div className="an-grid">
            <div className="an-panel">
              <div className="an-panel-head">
                <h3>Páginas activas</h3>
                <span className="an-panel-sub">Por título · hasta 100</span>
              </div>
              <div className="an-panel-body">
                <RealtimeList rows={data.pages} empty="Sin páginas registradas en esta ventana." />
              </div>
            </div>
            <div className="an-panel">
              <div className="an-panel-head">
                <h3>Eventos</h3>
                <span className="an-panel-sub">Por nombre · hasta 50</span>
              </div>
              <div className="an-panel-body">
                <RealtimeList rows={data.events} empty="Sin eventos en esta ventana." />
              </div>
            </div>
            {data.countries && (
              <div className="an-panel">
                <div className="an-panel-head">
                  <h3>Países de procedencia</h3>
                  <span className="an-panel-sub">Usuarios activos · ubicación aproximada</span>
                </div>
                <div className="an-panel-body">
                  <RealtimeList rows={data.countries} empty="Sin países disponibles en esta ventana." />
                </div>
              </div>
            )}
          </div>

          <p className="an-footnote">
            <span>
              Actualizado: {timeFmt.format(new Date(data.syncedAt))} Lima ·{' '}
              <span title="Tiempo de procesamiento de GA4 puede alcanzar varios minutos">retraso típico: 1–5 min</span>
            </span>
            <span>Los usuarios únicos en tiempo real no son acumulables entre filas.</span>
          </p>
        </>
      )}

      {/* Notes */}
      {data?.notes && data.notes.length > 0 && (
        <details className="an-rt-notes">
          <summary>Notas técnicas sobre este informe</summary>
          <ul>
            {data.notes.map(note => <li key={note}>{note}</li>)}
          </ul>
        </details>
      )}

      {/* Error */}
      {(error || result?.note) && !data && (
        <div className="an-rt-empty">
          <Activity size={22} aria-hidden="true" />
          <div>
            <h3>Sin datos disponibles</h3>
            <p>{error || result?.note}</p>
          </div>
        </div>
      )}

      {!data && !error && !result?.note && (
        <div className="an-loading" role="status">
          <span /> Consultando GA4…
        </div>
      )}
    </div>
  )
}

function MinuteBars({ rows }: { rows: DimensionRow[] }) {
  const max = Math.max(1, ...rows.map(r => r.value))
  return (
    <div className="an-rt-minutes" role="img" aria-label="Actividad por minuto en los últimos 30 minutos">
      <div className="an-rt-minutes-bars">
        {rows.map(row => (
          <div
            key={row.name}
            className="an-rt-minute-col"
            title={`${row.name}: ${num(row.value)} activos`}
          >
            <span
              className="an-rt-minute-bar"
              style={{ height: `${row.value > 0 ? Math.max(12, Math.round((row.value / max) * 100)) : 4}%`, opacity: row.value > 0 ? 1 : 0.2 }}
            />
          </div>
        ))}
      </div>
      <div className="an-rt-minutes-axis">
        <span>-29m</span>
        <span>-15m</span>
        <span>Ahora</span>
      </div>
    </div>
  )
}

function RealtimeList({ rows, empty }: { rows: DimensionRow[] | null | undefined; empty: string }) {
  if (!rows) return <p className="an-caption">Medición no disponible.</p>
  if (!rows.length) return <p className="an-caption">{empty}</p>
  const max = rows[0]?.value || 1
  return (
    <ul className="an-rt-list">
      {rows.slice(0, 15).map(row => (
        <li key={row.name} className="an-rt-row">
          <span className="an-rt-row-name" title={row.name}>
            {row.name === '(not set)' ? 'Sin identificar' : row.name}
          </span>
          <div className="an-rt-row-bar">
            <i style={{ width: `${Math.round((row.value / max) * 100)}%` }} />
          </div>
          <strong className="an-rt-row-val">{num(row.value)}</strong>
        </li>
      ))}
    </ul>
  )
}
