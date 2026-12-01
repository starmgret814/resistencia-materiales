import type { ReactNode } from 'react'
import { Info } from 'lucide-react'
import type { DimensionRow, Resource } from '@/lib/analytics/types'

export const num = (value: number | null | undefined, decimals = 0) =>
  value == null || !Number.isFinite(value)
    ? '—'
    : new Intl.NumberFormat('es-PE', { maximumFractionDigits: decimals }).format(value)

export const usd = (value: number | null) =>
  value === null ? 'Por confirmar' : `${num(value, 2)} USD`

export const when = (value?: string | null) => {
  if (!value) return 'Sin lectura'
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeZone: 'UTC' }).format(new Date(value))} · sin hora`
  }
  return new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' }).format(new Date(value))
}

export function formatDuration(seconds: number | null | undefined, sessions = 0) {
  if (seconds == null || !Number.isFinite(seconds) || sessions <= 0) return '—'
  const total = Math.round(seconds)
  if (total < 60) return `${total} s`
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return secs > 0 ? `${mins}m ${secs}s` : `${mins} min`
}

export function quantity(resource: Pick<Resource, 'unit'>, value: number | null) {
  if (resource.unit === 'CPU-h' && value !== null && value > 0 && value < 1) return new Intl.NumberFormat('es-PE', { maximumSignificantDigits: 4 }).format(value)
  if (value === null || resource.unit !== 'bytes') return num(value, 2)
  if (value < 1024) return `${num(value)} B`
  const power = Math.min(4, Math.floor(Math.log(value) / Math.log(1024)))
  return `${num(value / 1024 ** power, 1)} ${['B', 'KiB', 'MiB', 'GiB', 'TiB'][power]}`
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="an-empty">
      <Info size={15} aria-hidden="true" />
      <p>{children}</p>
    </div>
  )
}

export function Panel({
  title,
  subtitle,
  children,
  aside,
  className = '',
}: {
  title: string
  subtitle?: string
  children: ReactNode
  aside?: ReactNode
  className?: string
}) {
  return (
    <section className={`an-panel ${className}`}>
      <header className="an-panel-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {aside && <div className="an-panel-aside">{aside}</div>}
      </header>
      {children}
    </section>
  )
}

export function Bars({
  rows,
  limit = 6,
  formatName,
}: {
  rows: DimensionRow[]
  limit?: number
  formatName?: (name: string) => string
}) {
  const nonzero = rows.filter(row => row.value > 0).sort((a, b) => b.value - a.value)
  if (!nonzero.length) return <Empty>Sin actividad registrada en este periodo.</Empty>
  const max = Math.max(...nonzero.map(row => row.value))
  const render = (row: DimensionRow) => {
    const label = row.name === '(not set)' ? 'Sin identificar' : formatName ? formatName(row.name) : row.name
    return (
      <li key={row.name}>
        <div>
          <span title={row.name}>{label}</span>
          <strong>{num(row.value)}</strong>
        </div>
        <span className="an-track">
          <i style={{ width: `${(row.value / max) * 100}%` }} />
        </span>
      </li>
    )
  }
  return (
    <>
      <ol className="an-bars">{nonzero.slice(0, limit).map(render)}</ol>
      {nonzero.length > limit && (
        <details className="an-more">
          <summary>Ver {nonzero.length - limit} más</summary>
          <ol className="an-bars">{nonzero.slice(limit).map(render)}</ol>
        </details>
      )}
    </>
  )
}

const colors = ['#8b0000', '#b55450', '#d08a7e', '#c9bdb6', '#8d827e', '#bdb4af']

export function Ring({
  rows,
  formatName,
  unitLabel = 'registros',
}: {
  rows: DimensionRow[]
  formatName?: (name: string) => string
  unitLabel?: string
}) {
  const positive = rows.filter(row => row.value > 0).sort((a, b) => b.value - a.value)
  const total = positive.reduce((sum, row) => sum + row.value, 0)
  if (!total) return <Empty>Sin distribución registrada.</Empty>
  const shown = positive.slice(0, 5).map(row => ({
    ...row,
    label: row.name === '(not set)' ? 'Sin identificar' : formatName ? formatName(row.name) : row.name,
  }))
  if (positive.length > 5) {
    shown.push({
      name: 'Otros',
      label: 'Otros',
      value: positive.slice(5).reduce((sum, row) => sum + row.value, 0),
    })
  }
  let offset = 0
  const stops = shown.map((row, i) => {
    const from = offset
    offset += (row.value / total) * 100
    return `${colors[i]} ${from}% ${offset}%`
  })
  return (
    <div className="an-ring-row">
      <div
        className="an-ring"
        role="img"
        aria-label={shown.map(row => `${row.label}: ${num((row.value / total) * 100, 1)} %`).join(', ')}
        style={{ background: `conic-gradient(${stops.join(',')})` }}
      >
        <span>
          {num(total)}
          <small>{unitLabel}</small>
        </span>
      </div>
      <ul className="an-ring-key">
        {shown.map((row, i) => (
          <li key={row.name}>
            <i style={{ background: colors[i] }} />
            <span title={row.label}>{row.label}</span>
            <strong>{num((row.value / total) * 100, 1)} %</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function LineChart({
  rows,
  label,
  comparison,
}: {
  rows: { label: string; value: number }[]
  label: string
  comparison?: number[]
}) {
  if (!rows.some(row => row.value > 0)) return <Empty>No hay valores registrados para graficar.</Empty>
  const max = Math.max(...rows.map(row => row.value), ...(comparison || []), 1)
  const x = (i: number) => 44 + (i * 676) / Math.max(1, rows.length - 1)
  const y = (value: number) => 170 - (value / max) * 144
  const path = (values: number[]) => values.map((value, i) => `${i ? 'L' : 'M'}${x(i)},${y(value)}`).join(' ')
  const lastX = rows.length === 1 ? 44 : 720
  return (
    <div className="an-chart">
      <svg viewBox="0 0 750 205" role="img" aria-label={label}>
        <defs>
          <linearGradient id="an-traffic-fill" x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#8b0000" stopOpacity=".14" />
            <stop offset="1" stopColor="#8b0000" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map(level => (
          <g key={level}>
            <line
              x1="44"
              x2="720"
              y1={y(max * level)}
              y2={y(max * level)}
              stroke="#ede5e2"
              strokeDasharray={level === 0 ? undefined : '3 4'}
            />
            <text x="36" y={y(max * level) + 4} textAnchor="end">
              {num(max * level, 1)}
            </text>
          </g>
        ))}
        {comparison && (
          <path d={path(comparison)} fill="none" stroke="#c3b8b4" strokeDasharray="5 4" strokeWidth="1.75" />
        )}
        {rows.length > 1 && (
          <path d={`${path(rows.map(row => row.value))} L${lastX},170 L44,170Z`} fill="url(#an-traffic-fill)" />
        )}
        <path
          d={path(rows.map(row => row.value))}
          fill="none"
          stroke="#8b0000"
          strokeWidth="2.25"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {rows.map((row, i) => (
          <circle key={i} cx={x(i)} cy={y(row.value)} r={rows.length <= 16 ? 3.2 : 2} fill="#8b0000">
            <title>
              {row.label}: {num(row.value, 2)}
            </title>
          </circle>
        ))}
        <text x="44" y="194">
          {rows[0].label}
        </text>
        {rows.length > 2 && (
          <text x="382" y="194" textAnchor="middle">
            {rows[Math.floor(rows.length / 2)].label}
          </text>
        )}
        {rows.length > 1 && (
          <text x="720" y="194" textAnchor="end">
            {rows.at(-1)?.label}
          </text>
        )}
      </svg>
      <details className="an-more">
        <summary>Consultar valores</summary>
        <ol className="an-values">
          {rows.map((row, i) => (
            <li key={i}>
              <span>{row.label}</span>
              <strong>{num(row.value, 2)}</strong>
            </li>
          ))}
        </ol>
      </details>
    </div>
  )
}

export function Heatmap({ hours, timezone }: { hours: DimensionRow[]; timezone: string }) {
  const max = Math.max(...hours.map(row => row.value), 0)
  if (!max) return <Empty>Sin actividad horaria registrada.</Empty>
  const values = new Map(hours.map(row => [row.name, row.value]))
  return (
    <div className="an-heat-scroll">
      <div className="an-heat" role="img" aria-label={`Actividad por día y hora, zona ${timezone}`}>
        <span />
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i}>{i % 4 === 0 ? `${i}h` : ''}</span>
        ))}
        {['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((day, d) => (
          <div className="an-heat-day" key={day}>
            <span>{day}</span>
            {Array.from({ length: 24 }, (_, hour) => {
              const value = values.get(`${d} / ${hour}`) || values.get(`${d} / ${String(hour).padStart(2, '0')}`) || 0
              return (
                <i
                  key={hour}
                  title={`${day} ${hour}:00 · ${value} vistas`}
                  style={{ background: value ? `rgba(139,0,0,${0.14 + (value / max) * 0.86})` : '#f1edeb' }}
                />
              )
            })}
          </div>
        ))}
      </div>
      <p className="an-caption">
        Menor <span className="an-heat-scale" /> Mayor actividad · {timezone}
      </p>
    </div>
  )
}

export function Brand({ id }: { id: string }) {
  return (
    <span className={`an-brand an-brand-${id}`} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        {id === 'vercel' ? (
          <path d="M12 3 23 22H1Z" />
        ) : id === 'firebase' ? (
          <path d="m3 19 3-17 5 9 3-6 7 14-9 5Zm3-3 6 4 6-3-6-9Z" />
        ) : id === 'ga4' ? (
          <>
            <rect x="3" y="14" width="5" height="8" rx="2" />
            <rect x="10" y="9" width="5" height="13" rx="2" />
            <rect x="17" y="2" width="5" height="20" rx="2" />
          </>
        ) : (
          <path d="M7 19a6 6 0 0 1-1-12 7 7 0 0 1 13 2 5 5 0 0 1 0 10Zm0-3h12a2 2 0 0 0 0-4h-2V9a4 4 0 0 0-8-1l-1 2H6a3 3 0 0 0 1 6Z" />
        )}
      </svg>
    </span>
  )
}
