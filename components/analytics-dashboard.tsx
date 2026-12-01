import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  ChevronDown,
  ExternalLink,
  RefreshCw,
  Settings2,
} from 'lucide-react'
import type { AnalyticsResponse, DateRange, ProviderId, Resource, Service, Settings, Traffic } from '@/lib/analytics/types'
import { CATALOG, planFor, presentedServices, PROVIDERS } from '@/lib/analytics/catalog'
import { buildAlerts, defaultRange, percentChange, utilization, validateRange } from '@/lib/analytics/model'
import AnalyticsSettings from './analytics-settings'
import AnalyticsProjections from './analytics-projections'
import { Bars, Brand, Empty, formatDuration, Heatmap, LineChart, num, Panel, quantity, Ring, usd, when } from './analytics-visuals'
import RealtimeDashboard from './analytics-realtime-view'
import DateRangePicker, { type DatePreset } from './analytics-datepicker'
import { Select } from './analytics-select'

const tabs = ['Tráfico', 'Recursos', 'Proyecciones']
const emptySettings: Settings = { contracts: [], imports: [] }
const stateText: Record<Service['connection'], string> = {
  connected: 'Conectado',
  limited: 'Solo metadatos y cuotas',
  error: 'Revisar conexión',
  unconfigured: 'Sin conectar',
  manual: 'Registro manual',
}

function Status({ service }: { service: Service }) {
  return (
    <span className={`an-status an-status-${service.connection}`}>
      <i />
      {stateText[service.connection]}
    </span>
  )
}

function aggregateEvolution(
  daily: Traffic['daily'],
  metric: 'visitors' | 'views' | 'sessions',
  granularity: 'day' | 'week' | 'month',
) {
  if (granularity === 'day') {
    return daily.map(day => ({ label: day.date.slice(5), value: day[metric] }))
  }
  const buckets = new Map<string, number>()
  for (const day of daily) {
    let key = day.date.slice(0, 7)
    if (granularity === 'week') {
      const date = new Date(`${day.date}T12:00:00Z`)
      const mondayOffset = (date.getUTCDay() + 6) % 7
      date.setUTCDate(date.getUTCDate() - mondayOffset)
      key = `Sem ${date.toISOString().slice(5, 10)}`
    }
    buckets.set(key, (buckets.get(key) || 0) + day[metric])
  }
  return [...buckets.entries()].map(([label, value]) => ({ label, value }))
}

export default function AnalyticsDashboard() {
  const [range, setRange] = useState(defaultRange())
  const [data, setData] = useState<AnalyticsResponse | null>(null)
  const [tab, setTab] = useState(0)
  const [trafficView, setTrafficView] = useState<'panoramico' | 'realtime'>('panoramico')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [configuration, setConfiguration] = useState<ProviderId | 'general' | null>(null)
  const [preset, setPreset] = useState<DatePreset>('30')
  const request = useRef(0)
  const navigation = useRef<HTMLDivElement>(null)

  async function load(selected: DateRange = range, refresh = false) {
    const id = ++request.current
    setBusy(true)
    setError('')
    try {
      validateRange(selected.start, selected.end)
      const params = new URLSearchParams({ ...selected, ...(refresh ? { refresh: '1' } : {}) })
      const response = await fetch(`/api/analytics?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo consultar la información.')
      if (id === request.current) setData(result)
    } catch (cause) {
      if (id === request.current) setError(cause instanceof Error ? cause.message : 'Error de conexión.')
    } finally {
      if (id === request.current) setBusy(false)
    }
  }

  useEffect(() => {
    void load()
    return () => {
      request.current++
    }
  }, [])

  const traffic = data?.traffic.data || null
  const settings = data?.settings || emptySettings
  const raw = data?.resources.data?.services || []
  const services = presentedServices(
    raw.some(service => service.id === 'ga4')
      ? raw
      : [
          ...raw,
          {
            id: 'ga4',
            name: 'Google Analytics',
            plan: null,
            connection: traffic ? 'connected' : data?.traffic.note ? 'error' : 'unconfigured',
            syncedAt: traffic?.syncedAt || null,
            resources: [],
            availability: '',
            notes: [],
          },
        ],
    settings,
  )
  const history = data?.resources.data?.history || []
  const activeSyncedAt = tab === 0 ? data?.traffic.syncedAt : data?.resources.syncedAt

  return (
    <div className="analytics">
      <header className="an-title">
        <div>
          <span className="an-eyebrow">WORKSPACE / ADMINISTRACIÓN</span>
          <h1>Analítica y recursos</h1>
        </div>
        <div className="an-actions">
          {!(tab === 0 && trafficView === 'realtime') && <><span className="an-updated">
            {busy
              ? 'Actualizando…'
              : data
                ? activeSyncedAt
                  ? `Actualizado ${when(activeSyncedAt)}`
                  : 'Sin sincronización'
                : 'Sin lectura'}
          </span>
          <button
            className="an-icon"
            title="Solicitar datos nuevos"
            aria-label="Actualizar dashboard"
            disabled={busy}
            onClick={() => void load(range, true)}
          >
            <RefreshCw size={16} className={busy ? 'an-spin' : ''} />
          </button>
          </>}
          <button
            className="an-icon"
            aria-label="Configuración y diagnóstico"
            title="Configuración y diagnóstico"
            disabled={!data}
            onClick={() => setConfiguration('general')}
          >
            <Settings2 size={16} />
          </button>
        </div>
      </header>

      <div className="an-toolbar">
        <div
          className="an-tabs"
          role="tablist"
          aria-label="Analítica"
          ref={navigation}
          onKeyDown={event => {
            let next = tab
            if (event.key === 'ArrowRight') next = (tab + 1) % 3
            else if (event.key === 'ArrowLeft') next = (tab + 2) % 3
            else if (event.key === 'Home') next = 0
            else if (event.key === 'End') next = 2
            else return
            event.preventDefault()
            setTab(next)
            navigation.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
          }}
        >
          {tabs.map((name, index) => (
            <button
              key={name}
              role="tab"
              id={`an-tab-${index}`}
              aria-selected={tab === index}
              aria-controls={`an-panel-${index}`}
              tabIndex={tab === index ? 0 : -1}
              onClick={() => setTab(index)}
            >
              {name}
            </button>
          ))}
        </div>

        {tab === 0 && trafficView === 'panoramico' && (
          <div className="an-filters" aria-label="Filtrar tráfico">
            <DateRangePicker
              start={range.start}
              end={range.end}
              preset={preset}
              disabled={busy}
              onChange={({ start, end, preset: p }) => {
                setPreset(p)
                setRange({ start, end })
                void load({ start, end })
              }}
            />
            <button
              className="an-icon"
              aria-label="Solicitar datos nuevos"
              title="Actualizar datos"
              disabled={busy}
              onClick={() => void load(range, true)}
            >
              <RefreshCw size={14} className={busy ? 'an-spin' : ''} />
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="an-feedback" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
          <button onClick={() => void load()}>Reintentar</button>
        </div>
      )}

      {!data && busy && (
        <div className="an-loading" role="status">
          <span /> Consultando las fuentes…
        </div>
      )}

      {data && (tab === 0 ? data.traffic.stale : data.resources.stale) && (
        <p className="an-stale">
          <AlertCircle size={14} /> Lectura conservada de una sincronización anterior.{' '}
          <button className="an-text-button" onClick={() => setConfiguration('general')}>
            Revisar conexión
          </button>
        </p>
      )}

      <div className="an-tabpanel" role="tabpanel" id={`an-panel-${tab}`} aria-labelledby={`an-tab-${tab}`} tabIndex={0}>
        {tab === 0 && (
          <>
            {/* Traffic sub-tabs: Panorámico / Tiempo real */}
            <div className="an-subtabs" role="group" aria-label="Vista de tráfico">
              <button
                type="button"
                className={trafficView === 'panoramico' ? 'is-active' : ''}
                onClick={() => setTrafficView('panoramico')}
                aria-pressed={trafficView === 'panoramico'}
              >
                Panorámico
              </button>
              <button
                type="button"
                className={trafficView === 'realtime' ? 'is-active' : ''}
                onClick={() => setTrafficView('realtime')}
                aria-pressed={trafficView === 'realtime'}
              >
                Tiempo real
              </button>
            </div>
            {trafficView === 'panoramico' ? (
              <TrafficDashboard
                traffic={traffic}
                configured={data?.configured.traffic ?? false}
                note={data?.traffic.note || null}
                failed={!!error || (!!data?.traffic.note && !traffic)}
                onConfigure={() => setConfiguration('general')}
              />
            ) : (
              <RealtimeDashboard />
            )}
          </>
        )}
        {tab === 1 && (
          <Resources
            services={services}
            traffic={traffic}
            settings={settings}
            history={history}
            configure={setConfiguration}
          />
        )}
        {tab === 2 && <AnalyticsProjections services={services} traffic={traffic} settings={settings} />}
      </div>

      {configuration && data && (
        <AnalyticsSettings
          data={{ ...data, resources: { ...data.resources, data: { services, history } } }}
          provider={configuration}
          onClose={() => setConfiguration(null)}
          onSaved={() => load()}
        />
      )}
    </div>
  )
}

function TrafficDashboard({
  traffic,
  configured,
  note,
  failed,
  onConfigure,
}: {
  traffic: Traffic | null
  configured: boolean
  note: string | null
  failed: boolean
  onConfigure: () => void
}) {
  const [metric, setMetric] = useState<'visitors' | 'views' | 'sessions'>('visitors')
  const [granularity, setGranularity] = useState<'day' | 'week' | 'month'>('day')

  const active = traffic && traffic.summary.views > 0
  const chapters = useMemo(() => {
    const map = new Map<string, number>()
    traffic?.pages.forEach(row => {
      const slug = row.name.match(/^\/curso\/([^/?#]+)/)?.[1]
      if (slug) {
        const name = slug.replace(/^(\d+)-/, '$1. ').replaceAll('-', ' ')
        map.set(name, (map.get(name) || 0) + row.value)
      }
    })
    return [...map].map(([name, value]) => ({ name, value }))
  }, [traffic])

  const evolutionRows = useMemo(
    () => (traffic ? aggregateEvolution(traffic.daily, metric, granularity) : []),
    [traffic, metric, granularity],
  )

  const metrics = [
    { key: 'visitors', label: 'Visitantes únicos' },
    { key: 'sessions', label: 'Visitas totales' },
    { key: 'views', label: 'Páginas vistas' },
    { key: 'duration', label: 'Duración promedio' },
  ] as const

  const alerts = buildAlerts([], traffic).filter(alert => alert.title.includes('tráfico'))

  const isCacheNotice =
    !traffic &&
    !!note &&
    /sincroniz|pausa|espera|en curso/i.test(note)

  const emptyState = isCacheNotice
    ? {
        title: 'Sincronización en curso',
        description: note!,
        badge: 'Caché en espera',
      }
    : failed
      ? {
          title: 'Error de conexión con Google Analytics',
          description: note || 'No se pudo obtener el informe. No se muestran ceros porque no hay una lectura válida.',
          badge: 'Conexión por revisar',
        }
      : !configured && !traffic
        ? {
            title: 'Medición de tráfico sin configurar',
            description: 'Faltan variables de conexión a GA4 en el servidor.',
            badge: 'Sin medición configurada',
          }
        : {
            title: 'Cero visitas registradas en este periodo',
            description:
              'GA4 respondió correctamente sin vistas registradas. La versión publicada aún puede no incluir el etiquetado o no haber recibido actividad en ese intervalo.',
            badge: 'Conectado · Sin actividad',
          }

  return (
    <div className="an-stack">
      <div className="an-metrics an-metrics-four">
        {metrics.map(({ key, label }) => {
          const delta = traffic ? percentChange(traffic.summary[key], traffic.previous[key]) : null
          const display =
            key === 'duration'
              ? formatDuration(traffic?.summary.duration, traffic?.summary.sessions)
              : num(traffic?.summary[key])
          return (
            <div className="an-kpi" key={key}>
              <span>{label}</span>
              <strong>{display}</strong>
              <small
                title={
                  traffic
                    ? `Frente a ${traffic.previousRange.start} — ${traffic.previousRange.end}`
                    : 'Sin informe confirmado'
                }
              >
                {delta === null ? (
                  'Sin base comparable'
                ) : (
                  <>
                    <span className={delta >= 0 ? 'an-positive' : 'an-delta'}>
                      {delta >= 0 ? '+' : ''}
                      {num(delta, 1)} %
                    </span>{' '}
                    vs. periodo anterior
                  </>
                )}
              </small>
            </div>
          )
        })}
      </div>

      {alerts.map(alert => (
        <div className="an-feedback" key={alert.title}>
          <AlertCircle size={16} />
          <span>{alert.detail}</span>
        </div>
      ))}

      {!active ? (
        <div className="an-traffic-empty">
          <BarChart3 size={24} aria-hidden="true" />
          <div>
            <h2>{emptyState.title}</h2>
            <p>{emptyState.description}</p>
            <div className="an-empty-actions">
              <span className="an-badge">{emptyState.badge}</span>
              <button className="an-text-button" onClick={onConfigure}>
                Abrir diagnóstico y configuración <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <Panel
            title="Evolución del tráfico"
            subtitle={`${traffic.range.start} — ${traffic.range.end}`}
            aside={
              <div className="an-panel-controls">
                <div className="an-segmented" role="group" aria-label="Granularidad">
                  {(['day', 'week', 'month'] as const).map(item => (
                    <button
                      key={item}
                      type="button"
                      className={granularity === item ? 'is-active' : ''}
                      onClick={() => setGranularity(item)}
                    >
                      {item === 'day' ? 'Diaria' : item === 'week' ? 'Semanal' : 'Mensual'}
                    </button>
                  ))}
                </div>
                <Select
                  aria-label="Métrica del gráfico"
                  value={metric}
                  onChange={setMetric}
                  options={[
                    { value: 'visitors', label: 'Visitantes' },
                    { value: 'views', label: 'Páginas vistas' },
                    { value: 'sessions', label: 'Visitas' },
                  ]}
                />
              </div>
            }
          >
            <LineChart rows={evolutionRows} label={`Evolución ${granularity} de ${metric}`} />
          </Panel>

          <div className="an-grid">
            <Panel title="Capítulos más consultados" subtitle="Agrupados por ruta del curso">
              <Bars rows={chapters} />
            </Panel>
            <Panel title="Páginas más consultadas" subtitle="Top rutas por páginas vistas">
              <Bars rows={traffic.pages} />
            </Panel>
            <Panel title="Público vs. colaboradores" subtitle="Vistas por contexto de acceso">
              {traffic.audience ? (
                <Ring
                  rows={traffic.audience}
                  unitLabel="vistas"
                  formatName={name => (name === 'publico' ? 'Público' : name === 'colaborador' ? 'Colaboradores' : name)}
                />
              ) : (
                <Empty>Segmentación público/colaboradores aún no disponible.</Empty>
              )}
            </Panel>
            <Panel title="Dispositivos" subtitle="Distribución de sesiones">
              <Ring rows={traffic.devices} unitLabel="sesiones" />
            </Panel>
            <Panel title="Fuentes de tráfico" subtitle="Canal de adquisición">
              <Bars rows={traffic.sources} />
            </Panel>
            <Panel title="Países" subtitle="Sesiones · ubicación aproximada">
              <Bars rows={traffic.countries} />
            </Panel>
            <Panel title="Navegadores" subtitle="Sesiones">
              <Bars rows={traffic.browsers} />
            </Panel>
            <Panel title="Horarios de consulta" subtitle="Día y hora · páginas vistas">
              <Heatmap hours={traffic.hours} timezone={traffic.timezone} />
            </Panel>
          </div>
        </>
      )}

      <p className="an-footnote">
        <span>
          {traffic ? `Fuente GA4 · ${when(traffic.syncedAt)} · ${traffic.timezone}` : 'Fuente GA4 sin lectura confirmada'}
        </span>
        <span title="Solo actividad registrada con consentimiento. Duración y métricas siguen las definiciones de GA4.">
          Cobertura con consentimiento <ChevronDown size={12} />
        </span>
      </p>
    </div>
  )
}

function Resources({
  services,
  traffic,
  settings,
  history,
  configure,
}: {
  services: Service[]
  traffic: Traffic | null
  settings: Settings
  history: { at: string; services: Service[] }[]
  configure: (id: ProviderId | 'general') => void
}) {
  const costs = services.map(service => planFor(service, settings).cost)
  const total = costs.every(cost => cost !== null) ? costs.reduce<number>((sum, cost) => sum + cost!, 0) : null
  const measured = services
    .flatMap(service => service.resources.map(resource => ({ service, resource, percentage: utilization(resource) })))
    .filter(row => row.percentage !== null)
    .sort((a, b) => b.percentage! - a.percentage!)
  const closest = measured[0]
  const [historyKey, setHistoryKey] = useState('cloudinary.credits')
  const source = services
    .flatMap(service => service.resources.map(resource => ({ key: `${service.id}.${resource.id}`, service, resource })))
    .find(row => row.key === historyKey)
  const rows = source
    ? [
        ...new Map(
          history.flatMap(entry =>
            entry.services
              .filter(service => service.id === source.service.id)
              .flatMap(service =>
                service.resources
                  .filter(
                    resource =>
                      resource.id === source.resource.id &&
                      resource.used !== null &&
                      resource.unit === source.resource.unit &&
                      resource.period === source.resource.period,
                  )
                  .map(resource => [resource.observedAt, { label: resource.observedAt.slice(0, 10), value: resource.used! }] as const),
              ),
          ),
        ).values(),
      ]
    : []

  return (
    <div className="an-stack">
      <div className="an-metrics an-metrics-three">
        <div className="an-kpi">
          <span>Costo mensual base</span>
          <strong>
            {usd(total)}
            <small>/mes</small>
          </strong>
          <small>Planes actuales · USD</small>
        </div>
        <div className="an-kpi">
          <span>Integraciones</span>
          <strong>
            {services.filter(service => ['connected', 'limited'].includes(service.connection)).length} / {PROVIDERS.length}
          </strong>
          <small>Proveedores conectados</small>
        </div>
        <div className="an-kpi">
          <span>Mayor uso de cuota</span>
          <strong className="an-metric-resource">{closest ? `${num(closest.percentage, 1)} %` : 'Sin base medida'}</strong>
          <small>{closest ? `${closest.service.name} · ${closest.resource.label}` : 'El consumo desconocido no equivale a cero'}</small>
        </div>
      </div>

      <div className="an-provider-grid">
        {services.map(service => {
          const plan = planFor(service, settings)
          const alerts = buildAlerts([service], null, new Date(), history).filter(alert => alert.severity !== 'info')
          return (
            <ProviderCard
              key={service.id}
              service={service}
              plan={plan}
              alerts={alerts}
              traffic={traffic}
              onConfigure={() => configure(service.id)}
            />
          )
        })}
      </div>

      <details className="an-history">
        <summary>
          Historial de consumo <ChevronDown size={14} />
        </summary>
        <Select
          aria-label="Recurso del historial"
          value={historyKey}
          onChange={setHistoryKey}
          options={services.flatMap(service =>
            service.resources.map(resource => ({
              value: `${service.id}.${resource.id}`,
              label: `${service.name} · ${resource.label}`,
            })),
          )}
        />
        {rows.length > 1 ? (
          <LineChart rows={rows} label="Historial de observaciones de consumo" />
        ) : (
          <Empty>Se necesitan observaciones de varios días para mostrar evolución.</Empty>
        )}
      </details>

      <p className="an-footnote">
        <span>Costos fijos de planes confirmados; no es una factura.</span>
        <span>Los registros manuales y tarifas se gestionan desde el engranaje de cada proveedor.</span>
      </p>
    </div>
  )
}

function ProviderCard({
  service,
  plan,
  alerts,
  traffic,
  onConfigure,
}: {
  service: Service
  plan: ReturnType<typeof planFor>
  alerts: ReturnType<typeof buildAlerts>
  traffic: Traffic | null
  onConfigure: () => void
}) {
  const mainIds: Record<ProviderId, string[]> = {
    firebase: ['read', 'write', 'storage'], cloudinary: ['credits'],
    vercel: service.resources.some(resource => resource.id.startsWith('recent_'))
      ? ['recent_requests', 'recent_invocations', 'recent_cpu'] : ['requests', 'invocations'],
    ga4: ['ga4_core_tokens_day', 'ga4_realtime_tokens_day'],
  }
  const primary = service.resources.filter(resource => mainIds[service.id].includes(resource.id))
  const secondary = service.resources.filter(resource => !mainIds[service.id].includes(resource.id))

  return (
    <section className="an-provider">
      <header>
        <Brand id={service.id} />
        <div>
          <h2>{service.name}</h2>
          <span>
            {plan.name} <span className="an-plan-source">· {plan.source}</span>
          </span>
        </div>
        <button className="an-icon" aria-label={`Configurar ${service.name}`} onClick={onConfigure}>
          <Settings2 size={15} />
        </button>
      </header>

      <div className="an-provider-meta">
        <Status service={service} />
        <strong>
          {usd(plan.cost)}
          <small>/mes</small>
        </strong>
      </div>

      {plan.mismatch && (
        <p className="an-inline-alert">
          El plan detectado difiere del registrado.{' '}
          <button className="an-text-button" onClick={onConfigure}>
            Revisar
          </button>
        </p>
      )}
      {alerts.slice(0, 2).map(alert => (
        <p className={`an-inline-alert ${alert.severity === 'critical' ? 'an-critical' : ''}`} key={alert.title}>
          <AlertCircle size={14} /> {alert.title}
        </p>
      ))}

      <div className="an-resource-list">
        {primary.map(resource => <ResourceMeter key={resource.id} resource={resource} provider={service.id} />)}
      </div>

      <details className="an-resource-details">
        <summary>Más métricas y detalles</summary>
        {secondary.length > 0 && <div className="an-resource-list">
          {secondary.map(resource => <ResourceMeter key={resource.id} resource={resource} provider={service.id} />)}
        </div>}
        {service.id === 'ga4' && <p className="an-provider-note">Core y Realtime tienen cuotas independientes. El consumo acumulado se calcula solo con un límite verificado y el saldo. El cargo de una solicitud no es el acumulado.</p>}
        {service.id === 'ga4' && <ul className="an-provider-notes">{service.resources.filter(resource => resource.requestConsumed !== undefined).map(resource => <li key={resource.id}>{resource.label}: cargo de la solicitud {num(resource.requestConsumed)} {resource.unit}.</li>)}</ul>}
      {service.id === 'vercel' && service.activity && (
        <div className="an-activity-strip">
          <div>
            <span>Despliegues (30 d)</span>
            <strong>
              {service.activity.complete ? '' : '≥ '}
              {num(service.activity.deployments)}
            </strong>
          </div>
          {service.activity.buildMinutes !== undefined && (
            <div>
              <span>Build acumulado</span>
              <strong>{num(service.activity.buildMinutes, 1)} min</strong>
            </div>
          )}
          <div>
            <span>Último estado</span>
            <strong>{service.activity.lastDeploymentState || 'READY'}</strong>
          </div>
        </div>
      )}

      {service.id === 'firebase' && (
        <p className="an-provider-note">
          {service.connection === 'limited'
            ? 'Sin lectura válida de Monitoring con la identidad configurada. Revisa los permisos y la fecha de los datos conservados.'
            : 'Cuotas de la base predeterminada.'}{' '}
          <a href={service.consoleUrl || CATALOG.firebase.console} target="_blank" rel="noreferrer">
            Ver uso en Firebase ↗
          </a>
        </p>
      )}
      {service.id === 'cloudinary' && (
        <p className="an-provider-note">
          Ventana móvil de 30 días. Los 25 créditos se comparten entre transferencia, transformaciones y almacenamiento.
        </p>
      )}
      {service.id === 'vercel' && (
        <p className="an-provider-note">
          Las lecturas recientes son telemetría parcial del proyecto; para la cuota total del equipo consulta{' '}
          <a href={service.consoleUrl || CATALOG.vercel.console} target="_blank" rel="noreferrer">
            Vercel Usage ↗
          </a>
          .
        </p>
      )}
      {service.id === 'ga4' && (
        <p className="an-provider-note">
          {traffic
            ? `Propiedad en zona ${traffic.timezone}. ${traffic.summary.views === 0 ? 'Sin vistas en el periodo consultado.' : `${num(traffic.summary.views)} vistas en el periodo.`}`
            : 'Conecta GA4 para consultar tráfico y cuotas de API.'}
        </p>
      )}
        {service.notes.length > 0 && <ul className="an-provider-notes">{service.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      </details>
      {service.id === 'vercel' && <p className="an-provider-note">Las mediciones recientes corresponden al proyecto y al intervalo indicado. El consumo mensual del equipo solo se muestra si está disponible.</p>}

      <footer>
        <span>Lectura: {when(service.syncedAt)}</span>
        <a
          href={service.consoleUrl || CATALOG[service.id].console}
          target="_blank"
          rel="noreferrer"
          aria-label={`Abrir consola de ${service.name}`}
        >
          <ExternalLink size={13} /> Consola
        </a>
      </footer>
    </section>
  )
}

function ResourceMeter({ resource, provider }: { resource: Resource; provider: ProviderId }) {
  const pct = utilization(resource)
  const label = CATALOG[provider].resources.find(item => item.id === resource.id)?.label || resource.label
  const remaining = resource.remaining ?? (resource.quotaUsage !== false && resource.used !== null && resource.limit !== null ? Math.max(0, resource.limit - resource.used) : null)
  const period = {
    day: 'al día · Pacífico',
    month: 'periodo mensual',
    rolling30: 'ventana móvil 30 d',
    stock: 'acumulado · sin reinicio',
    report: resource.start && resource.end ? `${when(resource.start)} a ${when(resource.end)}` : 'instantánea de cuota',
  }[resource.period]
  const expired = resource.period !== 'report' && !!resource.end && Date.parse(resource.end) <= Date.now()
  const showBar = pct !== null && resource.used !== null && resource.limit !== null && resource.limit > 0
  const amount = (value: number) => `${quantity(resource, value)}${resource.unit === 'bytes' ? '' : ` ${resource.unit}`}`

  return (
    <div className={`an-resource ${pct !== null && pct >= 85 ? 'an-resource-high' : ''}`}>
      <div className="an-resource-label">
        <span>
          {label}
          <small title={resource.origin === 'manual' ? 'Registro manual' : 'API oficial'}>
            {resource.origin === 'manual' ? 'Manual' : 'API'}
          </small>
        </span>
        <strong>
          {resource.used !== null ? amount(resource.used) : remaining !== null ? `${amount(remaining)} disponibles` : 'Consumo desconocido'}
          {resource.limit !== null && <small> · Límite: {amount(resource.limit)}</small>}
        </strong>
      </div>
      {showBar && (
        <div
          className="an-meter"
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={resource.limit!}
          aria-valuenow={resource.used!}
        >
          <i style={{ width: `${Math.min(100, pct || 0)}%` }} />
        </div>
      )}
      <div className="an-resource-foot">
        <span title={resource.sourceNote || (resource.end ? `Renueva: ${when(resource.end)}` : period)}>
          {expired ? 'Periodo cerrado' : pct !== null ? `${num(pct, 1)} % utilizado · ${period}` : period}
        </span>
        <span>
          {remaining !== null
            ? resource.used === null ? 'Consumo acumulado desconocido' : `${amount(remaining)} disponibles`
            : provider === 'cloudinary' ? 'Incluido en créditos compartidos' : 'Saldo no disponible'}
        </span>
      </div>
    </div>
  )
}
