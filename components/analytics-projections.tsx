import { useEffect, useState } from 'react'
import { ArrowRight, FlaskConical } from 'lucide-react'
import type { Resource, Service, Settings, Traffic } from '@/lib/analytics/types'
import { CATALOG, knownPlan, planFor, PROVIDERS } from '@/lib/analytics/catalog'
import { capacity, dateInZone, HORIZONS, resourceRate, shiftDate, simulate } from '@/lib/analytics/model'
import { hypothetical } from '@/lib/analytics/scenario'
import { LineChart, num, Panel, quantity, usd } from './analytics-visuals'
import { Select } from './analytics-select'

export default function AnalyticsProjections({
  services,
  traffic,
  settings,
}: {
  services: Service[]
  traffic: Traffic | null
  settings: Settings
}) {
  const average = traffic && traffic.baseline.days ? Math.round(traffic.baseline.visitorDays / traffic.baseline.days) : 0
  const [visitors, setVisitors] = useState(average)
  const [growth, setGrowth] = useState(10)
  const [horizon, setHorizon] = useState(30)
  const [edited, setEdited] = useState(false)
  const [plans, setPlans] = useState<Partial<Record<Service['id'], string>>>({})
  const [hyp, setHyp] = useState(false)
  const [resourceKey, setResourceKey] = useState('cloudinary.credits')
  const [rate, setRate] = useState('')
  const [fixed, setFixed] = useState('0')
  const [initial, setInitial] = useState('0')
  const [reset, setReset] = useState('')

  useEffect(() => {
    if (!edited) setVisitors(average)
  }, [average, edited])

  const all = services.flatMap(service => service.resources.map(resource => ({ service, resource, key: `${service.id}.${resource.id}` })))
  const selected = all.find(row => row.key === resourceKey) || all[0]
  const modeled = all.filter(row => resourceRate(row.resource, traffic) !== null && ['day', 'rolling30'].includes(row.resource.period))

  function scenarioResource(service: Service, resource: Resource): Resource {
    const plan = plans[service.id] && knownPlan(service.id, plans[service.id])
    return plan
      ? { ...resource, limit: plan.limits.find(item => item.resource === resource.id && item.period === resource.period)?.limit ?? null }
      : resource
  }

  const projections = hyp
    ? selected && rate !== ''
      ? [
          {
            ...selected,
            resource: scenarioResource(selected.service, selected.resource),
            result: hypothetical(scenarioResource(selected.service, selected.resource), visitors, growth, horizon, {
              rate: Number(rate),
              fixedDaily: Number(fixed),
              initial: Number(initial),
              resetDay: reset === '' ? null : Number(reset),
            }),
            hypothetical: true,
          },
        ]
      : []
    : modeled.map(row => ({
        ...row,
        resource: scenarioResource(row.service, row.resource),
        result: simulate(scenarioResource(row.service, row.resource), traffic, visitors, growth, horizon),
        hypothetical: false,
      }))

  const usable = projections.filter(row => row.result !== null)
  const limits = usable
    .filter(row => row.result!.firstLimitDay !== null)
    .sort((a, b) => a.result!.firstLimitDay! - b.result!.firstLimitDay!)
  const caps = modeled
    .map(row => ({ ...row, cap: capacity(scenarioResource(row.service, row.resource), traffic) }))
    .filter(row => row.cap)
    .sort((a, b) => a.cap!.daily - b.cap!.daily)
  const currentCosts = services.map(service => planFor(service, settings).cost)
  const scenarioCosts = services.map(service =>
    plans[service.id] ? knownPlan(service.id, plans[service.id])?.monthly ?? null : planFor(service, settings).cost,
  )
  const sum = (values: (number | null)[]) =>
    values.every(value => value !== null) ? values.reduce<number>((total, value) => total + value!, 0) : null
  const visitorRows = Array.from({ length: horizon }, (_, day) => ({
    label: shiftDate(dateInZone(new Date()), day),
    value: visitors * (1 + growth / 100) ** (day / 30),
  }))
  const tariff = selected && settings.contracts.find(item => item.provider === selected.service.id)?.paid
  const variableCost = selected && usable.length === 1 && tariff && tariff.rates.find(item => item.resource === selected.resource.id)
  const monthlyProjection =
    selected &&
    (hyp && rate !== ''
      ? hypothetical(scenarioResource(selected.service, selected.resource), visitors, growth, 30, {
          rate: Number(rate),
          fixedDaily: Number(fixed),
          initial: Number(initial),
          resetDay: reset === '' ? null : Number(reset),
        })
      : simulate(scenarioResource(selected.service, selected.resource), traffic, visitors, growth, 30))
  const tariffMatches =
    selected && tariff?.name.toLowerCase() === (plans[selected.service.id] || planFor(selected.service, settings).name).toLowerCase()
  const estimate =
    variableCost && monthlyProjection && tariffMatches
      ? tariff!.monthlyBase + Math.max(0, monthlyProjection.total - variableCost.included) * variableCost.perUnit
      : null

  return (
    <div className="an-stack">
      <Panel
        title="Simulador de capacidad y costos"
        subtitle="Simulación local · no modifica planes ni métricas reales"
        aside={<span className="an-badge">{hyp ? 'Escenario hipotético' : 'Estimación sobre base'}</span>}
      >
        <div className="an-scenario-controls">
          <label>
            Visitantes / día
            <input
              aria-label="Visitantes diarios"
              type="number"
              min="0"
              max="10000000"
              value={visitors}
              onChange={event => {
                setEdited(true)
                setVisitors(Math.min(1e7, Math.max(0, Number(event.target.value))))
              }}
            />
          </label>
          <label>
            Crecimiento mensual
            <input
              aria-label="Crecimiento mensual"
              type="number"
              min="-95"
              max="500"
              value={growth}
              onChange={event => setGrowth(Math.min(500, Math.max(-95, Number(event.target.value))))}
            />
            <span>% / 30 d</span>
          </label>
          <label>
            Horizonte
            <Select
              aria-label="Horizonte"
              value={String(horizon)}
              onChange={val => setHorizon(Number(val))}
              options={HORIZONS.map(days => ({ value: String(days), label: `${days} días` }))}
            />
          </label>
          <div className="an-scenario-mode">
            <button type="button" className={hyp ? '' : 'is-active'} onClick={() => setHyp(false)}>
              Base medida
            </button>
            <button type="button" className={hyp ? 'is-active' : ''} onClick={() => setHyp(true)}>
              <FlaskConical size={14} /> Hipótesis
            </button>
          </div>
        </div>

        <details className="an-more">
          <summary>Comparar planes hipotéticos</summary>
          <div className="an-plan-scenario">
            {PROVIDERS.map(id => (
              <label key={id}>
                {CATALOG[id].name}
                <Select
                  aria-label={CATALOG[id].name}
                  value={plans[id] || ''}
                  onChange={val => setPlans({ ...plans, [id]: val })}
                  options={[
                    { value: '', label: 'Plan actual' },
                    ...CATALOG[id].plans.map(plan => ({ value: plan.name, label: plan.name })),
                  ]}
                />
              </label>
            ))}
          </div>
          <p className="an-caption">
            Referencias de catálogo sin modificar suscripciones reales.
          </p>
        </details>

        {hyp && (
          <div className="an-hypothesis">
            <strong>
              <FlaskConical size={14} /> Parámetros hipotéticos
            </strong>
            <div className="an-plan-scenario">
              <label>
                Recurso
                <Select
                  aria-label="Recurso"
                  value={selected?.key || ''}
                  onChange={val => {
                    setResourceKey(val)
                    setRate('')
                  }}
                  options={all.map(row => ({
                    value: row.key,
                    label: `${row.service.name} · ${row.resource.label}`,
                  }))}
                />
              </label>
              <label>
                Unidades / visitante
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={rate}
                  onChange={event => setRate(event.target.value)}
                  placeholder="Ej. 0.002"
                />
              </label>
              <label>
                Consumo fijo / día
                <input type="number" min="0" step="any" value={fixed} onChange={event => setFixed(event.target.value)} />
              </label>
              {selected?.resource.period !== 'day' && (
                <label>
                  Uso inicial · {selected?.resource.unit}
                  <input type="number" min="0" step="any" value={initial} onChange={event => setInitial(event.target.value)} />
                </label>
              )}
              {selected?.resource.period === 'month' && (
                <label>
                  Día de renovación (1-31)
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={reset}
                    onChange={event => setReset(event.target.value)}
                    placeholder="1 a 31"
                  />
                </label>
              )}
            </div>
          </div>
        )}
      </Panel>

      {!usable.length ? (
        <div className="an-decision-empty">
          <FlaskConical size={22} aria-hidden="true" />
          <div>
            <h2>{hyp ? 'Introduce una tasa de consumo para simular' : 'Sin base suficiente para proyectar'}</h2>
            <p>
              {hyp
                ? 'Indica el consumo estimado por visitante (y el día de renovación si la cuota es mensual).'
                : 'Se requieren al menos 7 días de tráfico y consumo del mismo intervalo. Puedes explorar un escenario hipotético mientras se recopilan datos.'}
            </p>
            {!hyp && (
              <button type="button" className="an-text-button" onClick={() => setHyp(true)}>
                Explorar escenario hipotético <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="an-metrics an-metrics-three">
            <div className="an-kpi">
              <span>Capacidad diaria estimada</span>
              <strong>{hyp ? 'Hipotética' : num(caps[0]?.cap?.daily)}</strong>
              <small>{hyp ? 'Según parámetros introducidos' : 'Entre los recursos modelables'}</small>
            </div>
            <div className="an-kpi">
              <span>Primer límite previsto</span>
              <strong>{limits[0] ? whenLimit(limits[0].result!.firstLimitDay!) : 'No previsto'}</strong>
              <small>
                {limits[0]
                  ? `${limits[0].service.name} · ${limits[0].resource.label}`
                  : `Dentro de ${horizon} días`}
              </small>
            </div>
            <div className="an-kpi">
              <span>Costo base del escenario</span>
              <strong>{usd(sum(scenarioCosts))}</strong>
              <small>Por mes · sin sobreconsumo</small>
            </div>
          </div>

          <div className="an-grid">
            <Panel title="Tráfico proyectado" subtitle={`${growth}% mensual · ${horizon} días`}>
              <LineChart rows={visitorRows} label="Visitantes diarios proyectados" />
            </Panel>
            <Panel
              title="Consumo estimado por recurso"
              subtitle={hyp ? 'Hipótesis del administrador' : 'Estimación desde intervalos comparables'}
            >
              <div className="an-projected-resources">
                {usable.map(row => {
                  const pct =
                    row.resource.limit && row.result ? (row.result.peakQuota / row.resource.limit) * 100 : null
                  return (
                    <div key={row.key}>
                      <div className="an-resource-label">
                        <span>
                          {row.service.name} · {row.resource.label}
                        </span>
                        <strong>
                          {quantity(row.resource, row.result!.total)}{' '}
                          <small>{row.resource.unit !== 'bytes' ? row.resource.unit : ''}</small>
                        </strong>
                      </div>
                      {pct !== null && (
                        <div className="an-meter">
                          <i style={{ width: `${Math.min(100, pct)}%` }} />
                        </div>
                      )}
                      <small>
                        {pct === null ? 'Sin límite definido' : `${num(pct, 1)} % máximo en su ventana`} ·{' '}
                        {row.resource.period === 'stock'
                          ? 'Stock final: ' + quantity(row.resource, row.result!.peakQuota)
                          : 'Total del horizonte'}
                      </small>
                    </div>
                  )
                })}
              </div>
            </Panel>
          </div>
        </>
      )}

      <div className="an-cost-compare">
        <div>
          <span>Planes actuales</span>
          <strong>
            {usd(sum(currentCosts))}
            <small>/mes</small>
          </strong>
        </div>
        <ArrowRight size={17} aria-hidden="true" />
        <div>
          <span>Planes del escenario</span>
          <strong>
            {usd(sum(scenarioCosts))}
            <small>/mes base</small>
          </strong>
        </div>
        <p>
          {estimate !== null
            ? `Tarifa registrada para ${selected?.resource.label}: ${usd(estimate)} por 30 días (subtotal estimado).`
            : 'La base no incluye sobreconsumos ni impuestos.'}
        </p>
      </div>
    </div>
  )
}

const whenLimit = (day: number) =>
  new Date(shiftDate(dateInZone(new Date()), day - 1) + 'T12:00:00Z').toLocaleDateString('es-PE', {
    day: 'numeric',
    month: 'short',
    timeZone: 'America/Lima',
  })
