import { useCallback, useRef, useState } from 'react'
import { Activity, RefreshCw } from 'lucide-react'
import type { Cached, DimensionRow, RealtimeTraffic } from '@/lib/analytics/types'

const number = (value: number | null | undefined) => value == null ? '—' : new Intl.NumberFormat('es-PE').format(value)

/**
 * Manual GA4 realtime diagnostic panel (30-minute window).
 * Never polls automatically; only queries when explicitly triggered by the admin.
 */
export default function AnalyticsRealtime() {
  const [result, setResult] = useState<Cached<RealtimeTraffic> | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const request = useRef<AbortController | null>(null)

  const load = useCallback(async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/analytics-realtime', { cache: 'no-store', signal: controller.signal })
      if (!response.ok) {
        throw new Error(
          response.status === 401 || response.status === 403
            ? 'Revalida tu sesión de administración.'
            : 'No se pudo consultar tiempo real; no se interpreta como cero.',
        )
      }
      const value = await response.json()
      if (!Object.hasOwn(value, 'data')) throw new Error('Respuesta de tiempo real no válida.')
      if (!controller.signal.aborted) setResult(value)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Error de conexión con tiempo real.')
      }
    } finally {
      if (request.current === controller) {
        request.current = null
        if (!controller.signal.aborted) setLoading(false)
      }
    }
  }, [])

  const data = result?.data
  const cooldown = !!result?.nextSyncAt && Date.parse(result.nextSyncAt) > Date.now()

  return (
    <section className="an-diagnostic" aria-labelledby="an-realtime-title">
      <div className="an-diagnostic-head">
        <div>
          <h3 id="an-realtime-title">
            <Activity size={14} aria-hidden="true" /> Diagnóstico GA4 (últimos 30 min)
          </h3>
          <p className="an-caption">
            Consulta manual bajo demanda para verificar recepción de eventos. Sin actualización automática.
          </p>
        </div>
        <button
          type="button"
          className="an-button"
          onClick={() => void load()}
          disabled={loading || cooldown}
          title={cooldown ? 'Caché de 60 segundos' : 'Consultar últimos 30 minutos'}
        >
          <RefreshCw size={13} className={loading ? 'an-spin' : ''} />
          {loading ? 'Consultando…' : data ? 'Actualizar' : 'Consultar'}
        </button>
      </div>

      {data && (
        <div className="an-diagnostic-body">
          <div className="an-diagnostic-kpis">
            <div>
              <span>Activos (30 min)</span>
              <strong>{number(data.activeUsers)}</strong>
            </div>
            <div>
              <span>Páginas vistas</span>
              <strong>{number(data.views)}</strong>
            </div>
            <div>
              <span>Eventos</span>
              <strong>{number(data.eventCount)}</strong>
            </div>
          </div>
          <p className="an-caption">
            Última consulta: {new Intl.DateTimeFormat('es-PE', { timeStyle: 'medium', timeZone: 'America/Lima' }).format(new Date(data.syncedAt))} · Lima
          </p>
          <div className="an-realtime-detail">
            <div>
              <h4>Páginas por título</h4>
              <RealtimeList rows={data.pages} />
            </div>
            <div>
              <h4>Eventos registrados</h4>
              <RealtimeList rows={data.events} />
            </div>
          </div>
        </div>
      )}

      {(error || result?.note) && (
        <p className="an-inline-alert" role="status">
          {error || result?.note}
          {data && ' Lectura anterior conservada.'}
        </p>
      )}
    </section>
  )
}

function RealtimeList({ rows }: { rows: DimensionRow[] | null | undefined }) {
  if (!rows) return <p className="an-caption">Medición no disponible.</p>
  if (!rows.length) return <p className="an-caption">Sin actividad registrada en esta ventana.</p>
  return (
    <ul>
      {rows.slice(0, 12).map(row => (
        <li key={row.name}>
          <span>{row.name === '(not set)' ? 'Sin identificar' : row.name}</span>
          <strong>{number(row.value)}</strong>
        </li>
      ))}
    </ul>
  )
}
