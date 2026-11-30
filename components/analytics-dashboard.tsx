import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, AlertTriangle, BarChart3, CheckCircle2, Database, Info, RefreshCw, Settings2, Users } from 'lucide-react'
import type { AnalyticsResponse, Contract, DimensionRow, ProviderId, Resource, Service, Settings, Traffic } from '@/lib/analytics/types'
import { buildAlerts, capacity, dateInZone, defaultRange, HORIZONS, paidCost, percentChange, resourceRate, simulate, utilization, validateRange } from '@/lib/analytics/model'
import { editableSettings, validateSettings } from '@/lib/analytics/validation'
import { workspaceButtonClass, workspaceInputClass } from '@/lib/workspace-controls'

const number = (value: number | null | undefined, decimals = 0) => value === null || value === undefined || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('es-PE', { maximumFractionDigits: decimals }).format(value)
const money = (value: number | null) => value === null ? 'Sin confirmar' : new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'USD' }).format(value)
const quantity = (resource: Resource, value: number | null) => {
  if (value === null || resource.unit !== 'bytes' || value < 1024) return number(value, 2)
  const exponent = Math.min(4, Math.floor(Math.log(value) / Math.log(1024)))
  return `${number(value / 1024 ** exponent, 2)} ${['bytes', 'KiB', 'MiB', 'GiB', 'TiB'][exponent]}`
}
const limitLabel = (resource: Resource) => resource.limitOrigin === 'api' ? 'límite de API' : resource.limitOrigin === 'manual' ? 'límite confirmado manualmente' : resource.limitOrigin === 'documented' ? 'franquicia documentada · elegibilidad API' : 'límite pendiente de confirmar'
const when = (value?: string | null) => !value ? 'Sin sincronizar' : /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} · sin hora informada` : new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(value))
const labels = { day: 'Cuota diaria', month: 'Periodo mensual registrado', rolling30: 'Ventana móvil · 30 días', stock: 'Almacenamiento · sin reinicio', report: 'Intervalo del informe · sin cuota' }
const tabs = ['Vista general', 'Contenido', 'Servicios externos', 'Proyecciones', 'Alertas']
function Empty({ children }: { children: ReactNode }) { return <p className="an-empty"><Info size={18} aria-hidden="true" />{children}</p> }
function Panel({ title, subtitle, children, className = '' }: { title: string; subtitle?: string; children: ReactNode; className?: string }) { return <section className={`an-panel ${className}`}><div className="an-panel-heading"><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{children}</section> }
function Bars({ rows, total }: { rows: DimensionRow[]; total?: number }) {
  if (!rows.length) return <Empty>No hay observaciones en este periodo.</Empty>
  const sum = total ?? rows.reduce((sum, row) => sum + row.value, 0)
  return <ol className="an-bars">{rows.slice(0, 8).map(row => <li key={row.name}><div><span title={row.name}>{row.name === '(not set)' ? 'Sin identificar' : row.name}</span><span>{number(row.value)} <small>{sum > 0 ? `${number(row.value / sum * 100, 1)} %` : '—'}</small></span></div><div className="an-bar-track" aria-hidden="true"><i style={{ width: `${sum > 0 ? Math.min(100, row.value / sum * 100) : 0}%` }} /></div></li>)}</ol>
}
function Chart({ rows, label }: { rows: { label: string; value: number }[]; label: string }) {
  if (!rows.length) return <Empty>No hay una serie disponible para graficar.</Empty>
  const max = Math.max(...rows.map(row => row.value), 1)
  const x = (i: number) => 36 + i * 638 / Math.max(1, rows.length - 1)
  const y = (value: number) => 165 - value / max * 135
  const path = rows.map((row, i) => `${i ? 'L' : 'M'}${x(i)},${y(row.value)}`).join(' ')
  return <div className="an-chart"><svg viewBox="0 0 710 205" role="img" aria-label={label}>
    {[0, .5, 1].map(level => <g key={level}><line x1="36" x2="674" y1={y(max * level)} y2={y(max * level)} stroke="#eadada" strokeDasharray="3 4" /><text x="30" y={y(max * level) + 4} textAnchor="end">{number(max * level)}</text></g>)}
    <path d={`${path} L${x(rows.length - 1)},165 L36,165 Z`} fill="#8B0000" fillOpacity=".045" />
    <path d={path} fill="none" stroke="#8B0000" strokeWidth="2.5" strokeLinejoin="round" />
    {rows.map((row, i) => <circle key={`${row.label}-${i}`} cx={x(i)} cy={y(row.value)} r={rows.length < 40 ? 3 : 1.5} fill="#8B0000"><title>{row.label}: {number(row.value, 2)}</title></circle>)}
    <text x="36" y="190">{rows[0].label}</text><text x="674" y="190" textAnchor="end">{rows.at(-1)?.label}</text>
  </svg><details><summary>Consultar valores de la gráfica</summary><div className="an-table-scroll"><table><thead><tr><th>Fecha</th><th>Valor</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index}><td>{row.label}</td><td>{number(row.value, 2)}</td></tr>)}</tbody></table></div></details></div>
}
function Status({ service }: { service: Service }) { const title = { connected: 'API conectada', unconfigured: 'Sin conectar', error: 'Error de lectura', manual: 'Registro manual' }[service.connection]; return <span className={`an-badge an-${service.connection}`}>{title}</span> }
function BillingSummary({ service }: { service: Service }) {
  const billing = service.billing
  return billing ? <div className="an-billing"><strong>Cargos FOCUS del proyecto · API</strong><div><span>Facturable: {money(billing.billed)}</span><span>Efectivo: {money(billing.effective)}</span></div><p className="an-help">{when(billing.start)} a {when(billing.end)} (fin exclusivo). No incluye cargos sin atribución al proyecto ni constituye el costo mensual total. {billing.attributedEstimate ? 'La atribución de parte del costo es estimada por Vercel.' : ''}</p></div> : null
}
function ResourceTable({ resources }: { resources: Resource[] }) {
  if (!resources.length) return <Empty>No hay consumo registrado. Conecta la API o añade un registro del panel oficial.</Empty>
  return <div className="an-table-scroll"><table><thead><tr><th>Recurso / origen</th><th>Consumo / límite</th><th>Utilización</th><th>Periodo y renovación</th></tr></thead><tbody>{resources.map(resource => {
    const pct = utilization(resource)
    const expired = resource.period !== 'report' && resource.end && Date.parse(resource.end) < Date.now()
    return <tr key={resource.id}><td><strong>{resource.label}</strong><small>{resource.origin === 'api' ? 'Real · API oficial' : 'Declarado · registro manual'} · {when(resource.observedAt)}</small>{resource.sourceNote && <small>{resource.sourceNote}</small>}</td><td>{quantity(resource, resource.used)} / {quantity(resource, resource.limit)}<small>{resource.unit} · {limitLabel(resource)}</small></td><td className="an-quota"><span>{pct === null ? 'Sin límite confirmado' : `${number(pct, 1)} %`} {expired ? '· periodo cerrado' : ''}</span>{pct !== null && <progress max={100} value={Math.min(100, pct)} aria-label={`Utilización de ${resource.label}`} className={pct >= 90 ? 'an-high' : ''} />}<small>Disponible: {resource.used !== null && resource.limit !== null ? `${quantity(resource, Math.max(0, resource.limit - resource.used))} ${resource.unit}` : '—'}</small></td><td>{labels[resource.period]}<small>{resource.start ? `Desde ${when(resource.start)}` : ''}</small><small>{resource.end ? `${resource.period === 'report' ? 'Hasta' : 'Renueva'}: ${when(resource.end)}` : resource.period === 'rolling30' ? 'Libera el consumo de hace 30 días' : 'Sin fecha de renovación'}</small></td></tr>
  })}</tbody></table></div>
}
function Content({ traffic }: { traffic: Traffic | null }) {
  if (!traffic) return <Empty>Conecta GA4 para analizar páginas, dispositivos, fuentes y actividad.</Empty>
  const chapters = new Map<string, number>()
  for (const row of traffic.pages) {
    const slug = row.name.match(/^\/curso\/([^/]+)/)?.[1]
    if (slug) chapters.set(slug, (chapters.get(slug) || 0) + row.value)
  }
  const hours = Array.from({ length: 24 }, (_, hour) => ({ name: `${String(hour).padStart(2, '0')}:00`, value: traffic.hours.filter(row => Number(row.name.split(' / ')[1]) === hour).reduce((sum, row) => sum + row.value, 0) })).sort((a, b) => b.value - a.value)
  const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
  return <div className="an-grid">
    <Panel title="Páginas y secciones más visitadas" subtitle="Páginas vistas · 20 primeras rutas del informe"><div className="an-table-scroll"><table><thead><tr><th>Ruta pública</th><th>Vistas</th></tr></thead><tbody>{traffic.pages.slice(0, 20).map(row => <tr key={row.name}><td className="an-path">{row.name.startsWith('/curso/') && !row.name.includes('?') ? <a href={row.name} target="_blank" rel="noreferrer">{row.name}</a> : row.name}</td><td>{number(row.value)}</td></tr>)}</tbody></table></div>{!traffic.pages.length && <Empty>Sin vistas registradas.</Empty>}</Panel>
    <div className="an-stack"><Panel title="Capítulos" subtitle="Suma de las rutas incluidas en el top 100; clasificación parcial"><Bars rows={[...chapters].map(([name, value]) => ({ name: name.replaceAll('-', ' '), value })).sort((a, b) => b.value - a.value)} /></Panel><Panel title="Público y colaboradores" subtitle="Páginas vistas por contexto de acceso, sin identidad personal">{traffic.audience ? <Bars rows={traffic.audience} /> : <Empty>La dimensión workspace_audience todavía no está disponible. No se infiere el rol a partir del país, dispositivo o ruta.</Empty>}</Panel></div>
    <Panel title="Dispositivos" subtitle="Sesiones"><Bars rows={traffic.devices} total={traffic.summary.sessions} /></Panel>
    <Panel title="Navegadores" subtitle="Sesiones"><Bars rows={traffic.browsers} total={traffic.summary.sessions} /></Panel>
    <Panel title="Países" subtitle="Sesiones · ubicación aproximada de GA4"><Bars rows={traffic.countries} total={traffic.summary.sessions} /></Panel>
    <Panel title="Fuentes de tráfico" subtitle="Canal de adquisición de la sesión"><Bars rows={traffic.sources} total={traffic.summary.sessions} /></Panel>
    <Panel title="Horas de mayor actividad" subtitle={`Páginas vistas · ${traffic.timezone}`}><Bars rows={hours} /></Panel>
    <Panel title="Días de mayor actividad" subtitle={`Páginas vistas · ${traffic.timezone}`}><Bars rows={traffic.weekdays.map(row => ({ ...row, name: days[Number(row.name)] || row.name })).sort((a, b) => b.value - a.value)} /></Panel>
  </div>
}
function Projections({ services, traffic, settings }: { services: Service[]; traffic: Traffic | null; settings: Settings }) {
  const average = traffic ? Math.round(traffic.baseline.visitorDays / 30) : 0
  const [visitors, setVisitors] = useState<number>(average)
  const [growth, setGrowth] = useState(0)
  const [edited, setEdited] = useState(false)
  useEffect(() => { if (!edited) setVisitors(average) }, [average, edited])
  const resources = services.flatMap(service => service.resources.map(resource => ({ service, resource })))
  const modeled = resources.map(row => ({ ...row, cap: capacity(row.resource, traffic) })).filter(row => row.cap !== null).sort((a, b) => a.cap!.daily - b.cap!.daily)
  const bottleneck = modeled[0]
  return <div className="an-stack"><Panel title="Simulador de crecimiento" subtitle="Proyección proporcional, no una prueba de carga ni una garantía de capacidad">
    <div className="an-simulator"><label>Visitantes diarios<input type="number" min="0" max="10000000" step="1" value={visitors} onChange={event => { setEdited(true); setVisitors(Math.min(10_000_000, Math.max(0, Number(event.target.value)))) }} className={workspaceInputClass()} /></label><label>Crecimiento mensual (%)<input type="number" min="-95" max="500" step="1" value={growth} onChange={event => setGrowth(Math.min(500, Math.max(-95, Number(event.target.value))))} className={workspaceInputClass()} /></label><label className="an-slider">Ajustar crecimiento<input type="range" min="-95" max="500" value={growth} onChange={event => setGrowth(Number(event.target.value))} aria-label="Crecimiento mensual porcentual" /><span>{growth} % cada 30 días</span></label></div>
    <p className="an-help">Base: {traffic ? `${traffic.baseline.range.start} a ${traffic.baseline.range.end} · ${number(traffic.baseline.visitorDays)} visitantes-día · ${traffic.baseline.timezone}` : 'sin tráfico medido'}. Un visitante presente en dos días cuenta una vez en cada día. El consumo incluye colaboradores, procesos automáticos y esta herramienta. El consentimiento reduce la cobertura y puede elevar el consumo aparente por visitante.</p>
  </Panel>
    <div className="an-kpis an-three"><div><span>Capacidad diaria estimada</span><strong>{number(bottleneck?.cap?.daily)}</strong><small>{bottleneck ? 'Por las cuotas modeladas' : 'Falta consumo comparable y cuota confirmada'}</small></div><div><span>Capacidad mensual estimada</span><strong>{number(bottleneck?.cap?.monthly)}</strong><small>Mes normalizado a 30 días</small></div><div><span>Cuello de botella estimado</span><strong className="an-kpi-text">{bottleneck ? `${bottleneck.service.name} · ${bottleneck.resource.label}` : 'No determinable'}</strong><small>Solo entre los recursos con modelo válido</small></div></div>
    <Panel title="Consumo por visitante y capacidad" subtitle="Estimaciones con intervalos coincidentes; excluye almacenamiento y periodos sin una base verificable"><div className="an-table-scroll"><table><thead><tr><th>Recurso</th><th>Por visitante-día</th><th>Visitantes / día</th><th>Visitantes / 30 días</th></tr></thead><tbody>{resources.map(({ service, resource }) => { const cap = capacity(resource, traffic); return <tr key={`${service.id}-${resource.id}`}><td>{service.name} · {resource.label}<small>{resource.baseline ? `${resource.baseline.range.start} – ${resource.baseline.range.end}` : 'Sin intervalo comparable'}</small></td><td>{number(resourceRate(resource, traffic), 5)} {resource.unit}</td><td>{number(cap?.daily)}</td><td>{number(cap?.monthly)}</td></tr> })}</tbody></table></div>{!resources.length && <Empty>Conecta o registra consumos para disponer de una base.</Empty>}</Panel>
    <Panel title="Proyección de consumo" subtitle="Total consumido en cada horizonte; la evaluación del límite respeta su ventana de renovación"><div className="an-table-scroll"><table><thead><tr><th>Recurso</th>{HORIZONS.map(days => <th key={days}>{days} días</th>)}<th>Primer límite</th></tr></thead><tbody>{resources.map(({ service, resource }) => { const year = simulate(resource, traffic, visitors, growth, 365); return <tr key={`${service.id}-${resource.id}`}><td>{service.name} · {resource.label}<small>{resource.unit} · proyectado</small></td>{HORIZONS.map(days => <td key={days}>{number(simulate(resource, traffic, visitors, growth, days)?.total, 1)}</td>)}<td>{!year || resource.limit === null || !['day', 'rolling30'].includes(resource.period) ? 'No calculable' : year.firstLimitDay ? `Día ${year.firstLimitDay} · ${new Date(Date.now() + year.firstLimitDay * 86_400_000).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}` : 'No previsto en 365 días'}</td></tr> })}</tbody></table></div>{!modeled.length && <Empty>No hay recursos con datos suficientes. Se necesitan al menos 7 días observados, tráfico y consumo del mismo intervalo y una cuota confirmada para calcular capacidad.</Empty>}</Panel>
    <Panel title="Costo de un escenario de pago" subtitle="Estimación a 30 días según tarifas registradas; sin impuestos, descuentos ni recursos fuera del modelo"><div className="an-table-scroll"><table><thead><tr><th>Proveedor</th><th>Plan de referencia</th><th>Costo estimado</th><th>Fuente y fecha</th></tr></thead><tbody>{settings.contracts.map(contract => <tr key={contract.provider}><td>{contract.provider}</td><td>{contract.paid?.name || 'Tarifa pendiente'}</td><td>{money(paidCost(contract, services, traffic, visitors, growth))}</td><td>{contract.costNote}<small>{when(contract.confirmedAt)}</small></td></tr>)}</tbody></table></div><p className="an-help">Una tarifa incompleta no se considera costo cero. Registra el precio base, las unidades incluidas y el precio por unidad en Configuración avanzada. No se realiza ninguna contratación.</p></Panel>
  </div>
}

function Configuration({ data, onSaved }: { data: AnalyticsResponse; onSaved: () => Promise<void> }) {
  const [provider, setProvider] = useState<ProviderId>('firebase')
  const [draft, setDraft] = useState(JSON.stringify(editableSettings(data.settings), null, 2))
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { setDraft(JSON.stringify(editableSettings(data.settings), null, 2)) }, [data.revision])
  const contract = data.settings.contracts.find(item => item.provider === provider)
  async function save(settings: unknown) {
    setBusy(true); setMessage('')
    try {
      const validated = validateSettings(settings)
      const response = await fetch('/api/analytics', { method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': data.revision }, body: JSON.stringify(editableSettings(validated)) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo guardar.')
      await onSaved(); setMessage('Configuración guardada. Los registros conservan su origen manual.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo guardar.') }
    finally { setBusy(false) }
  }
  return <details className="an-panel an-config"><summary><Settings2 size={17} aria-hidden="true" /> Conexiones, planes y registros</summary><div className="an-stack">
    <p className="an-help">Las credenciales se configuran en el servidor, nunca aquí. <a href="/workspace-mc361/management/guide#guia-analitica">Ver instrucciones y límites de cada integración</a>.</p>
    <div className="an-connections">{(['traffic', 'google', 'cloudinary', 'vercel'] as const).map(key => <span key={key}><i className={data.configured[key] ? 'an-dot-connected' : ''} />{{ traffic: 'Informes GA4', google: 'Google Monitoring', cloudinary: 'Cloudinary', vercel: 'Vercel' }[key]}: {data.configured[key] ? 'credenciales presentes' : 'pendiente'}</span>)}</div>
    <form ref={form} key={`${provider}-${data.revision}`} onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      const newContract: Contract = { provider, plan: String(fields.get('plan')), confirmedAt: new Date(`${fields.get('confirmedAt')}T00:00:00-05:00`).toISOString(), monthlyCost: fields.get('cost') === '' ? null : Number(fields.get('cost')), currency: 'USD', costNote: String(fields.get('note')), limits: contract?.limits || [], ...(contract?.paid ? { paid: contract.paid } : {}) }
      const resource = fields.get('resource')
      if (resource && fields.get('limit') !== '') newContract.limits = [...newContract.limits.filter(item => item.resource !== resource), { resource: String(resource), limit: Number(fields.get('limit')), period: String(fields.get('period')) as Contract['limits'][number]['period'] }]
      const settings = { ...editableSettings(data.settings), contracts: [...data.settings.contracts.filter(item => item.provider !== provider), newContract] }
      void save(settings)
    }}>
      <h3>Confirmar un plan o una cuota</h3><div className="an-form-grid"><label>Proveedor<select className={workspaceInputClass()} value={provider} onChange={event => setProvider(event.target.value as ProviderId)}><option value="firebase">Firebase</option><option value="cloudinary">Cloudinary</option><option value="vercel">Vercel</option></select></label><label>Plan contratado<input name="plan" required maxLength={100} defaultValue={contract?.plan || ''} placeholder="Nombre que figura en tu cuenta" className={workspaceInputClass()} /></label><label>Costo mensual actual (USD)<input name="cost" type="number" min="0" step="0.01" defaultValue={contract?.monthlyCost ?? ''} placeholder="Vacío si se desconoce" className={workspaceInputClass()} /></label><label>Fecha de confirmación<input name="confirmedAt" type="date" required max={dateInZone(new Date())} defaultValue={contract?.confirmedAt.slice(0, 10) || dateInZone(new Date())} className={workspaceInputClass()} /></label><label className="an-wide">Fuente y alcance del costo<input name="note" required maxLength={300} defaultValue={contract?.costNote || ''} placeholder="Panel oficial, periodo y recursos incluidos" className={workspaceInputClass()} /></label><label>Identificador del recurso (opcional)<input name="resource" pattern="[a-z][a-z0-9_-]{0,49}" placeholder={provider === 'firebase' ? 'read, write o delete' : 'bandwidth, storage, requests…'} className={workspaceInputClass()} /></label><label>Límite de la cuota<input name="limit" type="number" min="0" step="any" className={workspaceInputClass()} /></label><label>Periodo<select name="period" className={workspaceInputClass()}><option value="day">Diario</option><option value="month">Mensual con fechas</option><option value="rolling30">Móvil de 30 días</option><option value="stock">Almacenamiento</option></select></label></div><button disabled={busy} className={workspaceButtonClass('primary')}>Guardar plan y cuota</button>
    </form>
    <form onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const id = String(values.get('id'))
      const base = data.traffic.data?.baseline
      const resource = { id, label: String(values.get('label')), unit: String(values.get('unit')), used: Number(values.get('used')), limit: values.get('limit') === '' ? null : Number(values.get('limit')), period: String(values.get('period')), start: values.get('start') ? new Date(String(values.get('start'))).toISOString() : null, end: values.get('end') ? new Date(String(values.get('end'))).toISOString() : null, ...(base && values.get('baseline') !== '' ? { baseline: { amount: Number(values.get('baseline')), range: base.range, timezone: base.timezone } } : {}) }
      const editable = editableSettings(data.settings)
      const old = editable.imports.find(item => item.id === provider)
      const imported = { id: provider, plan: contract?.plan || null, observedAt: new Date().toISOString(), sourceNote: String(values.get('source')), resources: [...(old?.resources || []).filter(item => item.id !== id), resource] }
      void save({ ...editable, imports: [...editable.imports.filter(item => item.id !== provider), imported] })
    }}><h3>Registrar un consumo de {provider}</h3><p className="an-help">Copia una cifra del panel oficial observada ahora. Para conservar una observación anterior, usa el registro avanzado con su fecha original. Una API con datos disponibles tiene prioridad sobre este registro.</p><div className="an-form-grid"><label>Identificador del recurso<input name="id" required pattern="[a-z][a-z0-9_-]{0,49}" placeholder="bandwidth, requests, cpu…" className={workspaceInputClass()} /></label><label>Nombre visible<input name="label" required maxLength={100} placeholder="Transferencia de datos" className={workspaceInputClass()} /></label><label>Unidad<input name="unit" required maxLength={30} placeholder="bytes, GB, operaciones…" className={workspaceInputClass()} /></label><label>Consumo actual<input name="used" type="number" min="0" step="any" required className={workspaceInputClass()} /></label><label>Límite (vacío si se desconoce)<input name="limit" type="number" min="0" step="any" className={workspaceInputClass()} /></label><label>Periodo<select name="period" className={workspaceInputClass()}><option value="month">Mensual con fechas</option><option value="day">Diario</option><option value="rolling30">Móvil de 30 días</option><option value="stock">Almacenamiento</option></select></label><label>Inicio del periodo (hora del equipo)<input name="start" type="datetime-local" className={workspaceInputClass()} /></label><label>Renovación (diario o mensual)<input name="end" type="datetime-local" className={workspaceInputClass()} /></label><label>Consumo en la base de proyección<input name="baseline" type="number" min="0" step="any" placeholder={baseLabel(data.traffic.data)} disabled={!data.traffic.data} className={workspaceInputClass()} /></label><label className="an-wide">Fuente y alcance del registro<input name="source" required maxLength={300} placeholder="Panel Usage del proyecto, unidad y periodo consultado" className={workspaceInputClass()} /></label></div>{data.traffic.data && <p className="an-help">Base opcional: {data.traffic.data.baseline.range.start} a {data.traffic.data.baseline.range.end}, {data.traffic.data.baseline.timezone}. Registra el total exacto de ese intervalo en la misma unidad; déjalo vacío si no puedes verificarlo.</p>}<button disabled={busy} className={workspaceButtonClass()}>Guardar consumo observado</button></form>
    <details><summary>Registro avanzado de consumos y tarifas</summary><p className="an-help">Permite registrar cifras verificadas del panel oficial cuando no existe una API de consumo. No pegues claves ni datos de visitantes. La guía incluye el formato para periodos, bases comparables y tarifas de pago. Reemplaza únicamente los registros que deseas actualizar.</p><label>Contratos y registros (JSON)<textarea className={`${workspaceInputClass()} an-json`} rows={15} value={draft} onChange={event => setDraft(event.target.value)} spellCheck={false} /></label><button type="button" disabled={busy} onClick={() => { try { void save(JSON.parse(draft)) } catch { setMessage('El JSON no es válido. Revisa las comillas y los campos de la guía.') } }} className={workspaceButtonClass()}>Validar y guardar registros</button></details>
    {message && <p role="status" className="an-notice">{message}</p>}
  </div></details>
}

function baseLabel(traffic: Traffic | null) { return traffic ? 'Total del intervalo indicado debajo' : 'Requiere tráfico medido' }

export default function AnalyticsDashboard() {
  const [range, setRange] = useState(defaultRange())
  const [data, setData] = useState<AnalyticsResponse | null>(null)
  const [tab, setTab] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [historyMetric, setHistoryMetric] = useState('')
  const requestId = useRef(0)
  const tabsRef = useRef<HTMLDivElement>(null)
  async function load(selected = range) {
    const id = ++requestId.current
    setBusy(true); setError('')
    try {
      validateRange(selected.start, selected.end)
      const response = await fetch(`/api/analytics?${new URLSearchParams({ ...selected })}`, { credentials: 'same-origin' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'No se pudo cargar la analítica.')
      if (id === requestId.current) setData(result)
    } catch (error) { if (id === requestId.current) setError(error instanceof Error ? error.message : 'No se pudo cargar.') }
    finally { if (id === requestId.current) setBusy(false) }
  }
  useEffect(() => { void load(); return () => { requestId.current++ } }, [])
  const traffic = data?.traffic.data || null
  const services = data?.resources.data?.services || []
  const history = data?.resources.data?.history || []
  const alerts = buildAlerts(services, traffic, new Date(), history)
  const metrics = services.flatMap(service => service.resources.map(resource => ({ value: `${service.id}.${resource.id}`, label: `${service.name} · ${resource.label} (${resource.unit})`, resource })))
  const selectedMetric = metrics.find(metric => metric.value === historyMetric) || metrics[0]
  const selectedService = selectedMetric?.value.split('.')[0]
  const historyRows = [...new Map(history.flatMap(entry => { const resource = entry.services.find(service => service.id === selectedService)?.resources.find(resource => resource.id === selectedMetric?.resource.id && resource.unit === selectedMetric.resource.unit && resource.period === selectedMetric.resource.period); return resource?.used !== null && resource?.used !== undefined ? [[resource.observedAt, { label: resource.observedAt.slice(0, 10), value: resource.used }] as const] : [] })).values()]
  const costs = data?.settings.contracts || []
  const completeCosts = costs.length === 3 && costs.every(contract => contract.monthlyCost !== null)
  return <div className="analytics" aria-busy={busy}>
    <div className="an-title"><div><p className="an-eyebrow"><Activity size={14} aria-hidden="true" /> Administración · crecimiento y sostenibilidad</p><h1>Analítica y recursos</h1><p>Entiende el tráfico, anticipa límites y planifica el crecimiento.</p></div><button type="button" disabled={busy} onClick={() => void load()} className={workspaceButtonClass()}><RefreshCw size={16} className={busy ? 'animate-spin' : ''} aria-hidden="true" />{busy ? 'Consultando…' : 'Actualizar vista'}</button></div>
    <form className="an-filters" onSubmit={event => { event.preventDefault(); void load() }}><div className="an-presets" aria-label="Rangos rápidos">{[7, 30, 90].map(days => <button type="button" key={days} onClick={() => { const selected = defaultRange(new Date(), days); setRange(selected); void load(selected) }} disabled={busy} className={range.start === defaultRange(new Date(), days).start && range.end === defaultRange().end ? 'an-selected' : ''}>{days} días</button>)}</div><label>Desde<input type="date" value={range.start} max={dateInZone(new Date())} onChange={event => setRange({ ...range, start: event.target.value })} required /></label><label>Hasta<input type="date" value={range.end} max={dateInZone(new Date())} onChange={event => setRange({ ...range, end: event.target.value })} required /></label><button className={workspaceButtonClass()} disabled={busy}>Aplicar rango</button><p>El rango filtra el tráfico. Las cuotas conservan el periodo de cada proveedor.</p></form>
    {error && <div role="alert" className="an-notice an-warning"><AlertTriangle size={18} aria-hidden="true" /><div>{error}<p>Si acabas de instalar esta sección, publica las reglas privadas de analítica de Firebase. No se usan cifras de demostración.</p></div></div>}
    {!data && busy && <p role="status" className="an-empty">Consultando fuentes y agregados privados…</p>}
    {data && <><div className="an-sync"><span>Tráfico: {when(data.traffic.syncedAt)}</span><span>Recursos: {when(data.resources.syncedAt)}</span><span>Hora de Lima · caché: tráfico 15 min / recursos 1 h</span></div>{[data.traffic.note, data.resources.note].filter(Boolean).map((note, index) => <p key={index} className="an-notice">{note}</p>)}{(data.traffic.stale || data.resources.stale) && <p className="an-notice an-warning">Hay datos pendientes o conservados de una sincronización anterior. Revisa la fecha de cada recurso antes de tomar decisiones.</p>}
    <div className="an-tabs" role="tablist" aria-label="Módulos de analítica" ref={tabsRef} onKeyDown={event => { let next = tab; if (event.key === 'ArrowRight') next = (tab + 1) % tabs.length; else if (event.key === 'ArrowLeft') next = (tab + tabs.length - 1) % tabs.length; else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = tabs.length - 1; else return; event.preventDefault(); setTab(next); tabsRef.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus() }}>{tabs.map((label, index) => <button key={label} id={`an-tab-${index}`} type="button" role="tab" aria-selected={tab === index} tabIndex={tab === index ? 0 : -1} aria-controls={`an-panel-${index}`} onClick={() => setTab(index)}>{label}{index === 4 && alerts.length > 0 && <span>{alerts.length}</span>}</button>)}</div>
    <div role="tabpanel" id={`an-panel-${tab}`} aria-labelledby={`an-tab-${tab}`} tabIndex={0} className="an-tabpanel">
      {tab === 0 && <div className="an-stack"><div className="an-kpis">{([{ key: 'visitors', label: 'Visitantes únicos', icon: Users }, { key: 'sessions', label: 'Visitas totales', icon: Activity }, { key: 'active', label: 'Usuarios activos', icon: CheckCircle2 }, { key: 'views', label: 'Páginas vistas', icon: BarChart3 }] as const).map(({ key, label, icon: Icon }) => { const delta = traffic ? percentChange(traffic.summary[key], traffic.previous[key]) : null; return <div key={key}><span><Icon size={15} aria-hidden="true" />{label}</span><strong>{number(traffic?.summary[key])}</strong><small>{delta === null ? 'Sin base anterior comparable' : `${delta >= 0 ? '+' : ''}${number(delta, 1)} % frente al periodo anterior`}</small></div> })}</div><div className="an-grid an-overview-grid"><Panel title="Evolución del tráfico" subtitle={traffic ? `Visitantes diarios · ${traffic.range.start} a ${traffic.range.end} · ${traffic.timezone}` : 'Se mostrará al conectar una fuente de tráfico'}>{traffic ? <Chart rows={traffic.daily.map(day => ({ label: day.date, value: day.visitors }))} label="Evolución de visitantes diarios" /> : <Empty>Sin tráfico medido. Configura GA4 para empezar a recibir informes.</Empty>}{traffic && <p className="an-help">Comparación: {traffic.previousRange.start} a {traffic.previousRange.end}. Los únicos del periodo se consultan directamente; no se suman los únicos diarios.</p>}</Panel><div className="an-stack"><Panel title="Permanencia promedio" subtitle="Duración media de sesión · GA4"><strong className="an-large">{traffic ? `${number(traffic.summary.duration / 60, 1)} min` : '—'}</strong><p className="an-help">No equivale a tiempo de lectura activa. La última interacción y las pestañas abiertas afectan la medición.</p></Panel><Panel title="Costo actual de funcionamiento" subtitle="Mensual · USD · valores declarados"><strong className="an-large">{completeCosts ? money(costs.reduce((sum, item) => sum + (item.monthlyCost || 0), 0)) : 'Sin confirmar'}</strong>{costs.map(item => <p className="an-cost" key={item.provider}><span>{item.provider}</span><strong>{money(item.monthlyCost)}</strong></p>)}<p className="an-help">{completeCosts ? 'Total de los tres proveedores registrados. No es una factura ni incluye servicios externos no registrados.' : 'Confirma el costo de Firebase, Cloudinary y Vercel; un dato pendiente no se interpreta como gratuito.'}</p></Panel></div></div><Panel title="Estado de los servicios"><div className="an-service-summary">{services.map(service => <div key={service.id}><Database size={17} aria-hidden="true" /><div><strong>{service.name}</strong><small>{service.plan || 'Plan pendiente de confirmar'}</small></div><Status service={service} /></div>)}</div></Panel>{traffic?.notes.map(note => <p key={note} className="an-help">{note}</p>)}</div>}
      {tab === 1 && <Content traffic={traffic} />}
      {tab === 2 && <div className="an-stack">{services.map(service => <Panel key={service.id} title={service.name} subtitle={`${service.plan || 'Plan pendiente de confirmar'} · última sincronización: ${when(service.syncedAt)}`}><div className="an-service-state"><Status service={service} /><span>{service.availability}</span></div><BillingSummary service={service} /><ResourceTable resources={service.resources} /><details><summary>Alcance y limitaciones</summary>{service.notes.map(note => <p className="an-help" key={note}>{note}</p>)}</details></Panel>)}<Panel title="Historial de consumo" subtitle="API: hasta 60 observaciones diarias; registros manuales: hasta 180 observaciones"><label>Recurso<select className={workspaceInputClass()} value={selectedMetric?.value || ''} onChange={event => setHistoryMetric(event.target.value)}><option value="" disabled>Selecciona un recurso</option>{metrics.map(metric => <option key={metric.value} value={metric.value}>{metric.label}</option>)}</select></label><Chart rows={historyRows} label="Observaciones históricas de consumo" /><p className="an-help">Cada punto es el consumo observado en su cuota; las cuotas diarias se reinician y las móviles liberan consumos antiguos. No es una suma acumulada. Los registros manuales conservan sus fechas de observación; las lecturas repetidas se deduplican. Los huecos no se interpolan.</p></Panel></div>}
      {tab === 3 && <Projections services={services} traffic={traffic} settings={data.settings} />}
      {tab === 4 && <div className="an-stack"><Panel title="Alertas y recomendaciones" subtitle="Umbrales: 50 %, 75 %, 90 % y 100 % · evaluación al consultar los datos">{alerts.length ? alerts.map((alert, index) => <article key={index} className={`an-alert an-${alert.severity}`}><AlertTriangle size={18} aria-hidden="true" /><div><h3>{alert.title}</h3><p>{alert.detail}</p></div></article>) : <Empty>{services.some(service => service.resources.some(resource => resource.used !== null && resource.limit !== null)) ? 'No se detectan umbrales ni anomalías con los datos disponibles.' : 'Sin cuotas verificadas para evaluar alertas. Esto no confirma que los servicios estén por debajo del límite.'}</Empty>}<p className="an-help">Las alertas se muestran dentro del workspace. No envían correos ni funcionan como monitor continuo cuando nadie abre el panel.</p></Panel><Panel title="Cobertura de las decisiones"><ul className="an-coverage">{services.map(service => <li key={service.id}><strong>{service.name}</strong><span>{service.resources.filter(resource => resource.used !== null && resource.limit !== null).length} recursos con consumo y límite · {service.resources.filter(resource => resourceRate(resource, traffic) !== null).length} con base de proyección</span></li>)}</ul><p className="an-help">Los cambios de plan, el caché, la región, la mezcla de contenido y las tareas de administración modifican el consumo por visitante. Actualiza contratos y observa varias semanas antes de asumir un crecimiento constante.</p></Panel></div>}
    </div><Configuration data={data} onSaved={() => load()} /></>}
    <p className="an-legend"><span>Real: API oficial</span><span>Declarado: registro del administrador</span><span>Estimado: cálculo con una base medida</span><span>Proyectado: resultado de un escenario</span></p>
  </div>
}
