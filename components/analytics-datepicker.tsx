/**
 * Custom accessible date-range picker for the analytics dashboard.
 * Fully consistent with analytics.css design tokens.
 * Lima timezone (America/Lima, UTC-5, no DST).
 */
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react'
import { dateInZone, shiftDate, defaultRange } from '@/lib/analytics/model'

/** Preset option type */
export type DatePreset = 'today' | 'yesterday' | '7' | '30' | '90' | 'custom'

interface DateRangePickerProps {
  start: string        // YYYY-MM-DD
  end: string          // YYYY-MM-DD
  preset: DatePreset
  onChange: (range: { start: string; end: string; preset: DatePreset }) => void
  disabled?: boolean
}

function today() { return dateInZone(new Date()) }

function presetRange(preset: Exclude<DatePreset, 'custom'>): { start: string; end: string } {
  const t = today()
  if (preset === 'today') return { start: t, end: t }
  if (preset === 'yesterday') { const y = shiftDate(t, -1); return { start: y, end: y } }
  return defaultRange(new Date(), Number(preset))
}

/** Parse a YYYY-MM-DD string into { year, month (0-indexed), day } in Lima time. */
function parseDate(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return { year: y, month: m - 1, day: d }
}

/** Format a Date object as YYYY-MM-DD in Lima time. */
function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Number of days in a month. */
function daysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

/** Day of week of the 1st of the month (0=Mon…6=Sun). */
function firstDayOffset(year: number, month: number) {
  const dow = new Date(year, month, 1).getDay() // 0=Sun
  return (dow + 6) % 7 // convert to Mon=0
}

const MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const WEEKDAYS = ['Lu','Ma','Mi','Ju','Vi','Sá','Do']

const PRESETS: { value: DatePreset; label: string }[] = [
  { value: 'today', label: 'Hoy' },
  { value: 'yesterday', label: 'Ayer' },
  { value: '7', label: '7 días' },
  { value: '30', label: '30 días' },
  { value: '90', label: '90 días' },
  { value: 'custom', label: 'Personalizado' },
]

export default function DateRangePicker({ start, end, preset, onChange, disabled }: DateRangePickerProps) {
  const [open, setOpen] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  // Calendar state: which month is being viewed (Lima local)
  const startDate = parseDate(start)
  const [calYear, setCalYear] = useState(startDate.year)
  const [calMonth, setCalMonth] = useState(startDate.month)
  // Picking state: null | 'start' | 'end'
  const [picking, setPicking] = useState<'start' | 'end' | null>(null)
  const [pendingStart, setPendingStart] = useState<string | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const todayStr = today()

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return
    const handler = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setPicking(null)
        setPendingStart(null)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        setPicking(null)
        setPendingStart(null)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', handler)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', handler)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // Reset picking state when closed
  useEffect(() => {
    if (!open) { setPicking(null); setPendingStart(null) }
  }, [open])

  const selectPreset = (p: DatePreset) => {
    if (p === 'custom') {
      setPicking('start')
      setOpen(true)
      return
    }
    const r = presetRange(p as Exclude<DatePreset, 'custom'>)
    onChange({ ...r, preset: p })
    setOpen(false)
  }

  const selectDay = (dateStr: string) => {
    if (dateStr > todayStr) return // future dates not allowed
    if (!picking || picking === 'start') {
      // First click: set start, wait for end
      setPendingStart(dateStr)
      setPicking('end')
    } else {
      // Second click: set end (ensure start <= end)
      const [s, e] = pendingStart! <= dateStr ? [pendingStart!, dateStr] : [dateStr, pendingStart!]
      onChange({ start: s, end: e, preset: 'custom' })
      setPendingStart(null)
      setPicking(null)
      setOpen(false)
    }
  }

  const prevYear = () => setCalYear(y => y - 1)
  const nextYear = () => {
    const now = parseDate(todayStr)
    if (calYear >= now.year) return
    const nextY = calYear + 1
    setCalYear(nextY)
    if (nextY === now.year && calMonth > now.month) setCalMonth(now.month)
  }
  const prevMonth = () => {
    if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1) }
    else setCalMonth(m => m - 1)
  }
  const nextMonth = () => {
    const now = parseDate(todayStr)
    if (calYear === now.year && calMonth === now.month) return // don't go into the future
    if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1) }
    else setCalMonth(m => m + 1)
  }

  const days = daysInMonth(calYear, calMonth)
  const offset = firstDayOffset(calYear, calMonth)
  const nowParsed = parseDate(todayStr)
  const isFutureMonth = calYear > nowParsed.year || (calYear === nowParsed.year && calMonth >= nowParsed.month)
  const isFutureYear = calYear >= nowParsed.year

  // Determine highlight range (while picking: pendingStart to hovered)
  const highlightStart = picking === 'end' && pendingStart ? pendingStart : start
  const highlightEnd = picking === 'end' && hovered ? (pendingStart! <= hovered ? hovered : pendingStart!) : end
  const highlightStartFinal = highlightStart <= highlightEnd ? highlightStart : highlightEnd
  const highlightEndFinal = highlightStart <= highlightEnd ? highlightEnd : highlightStart

  const selectedLabel = preset === 'custom'
    ? `${start} — ${end}`
    : PRESETS.find(p => p.value === preset)?.label ?? 'Personalizado'

  return (
    <div className={`an-drp${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`} ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="an-drp-trigger"
        disabled={disabled}
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <span className="an-drp-label">{selectedLabel}</span>
        <ChevronDown size={13} className="an-drp-chevron" aria-hidden="true" />
      </button>

      {open && (
        <div className="an-drp-panel" role="dialog" aria-label="Seleccionar intervalo de fechas">
          {/* Preset list */}
          <div className="an-drp-presets" role="group" aria-label="Intervalos rápidos">
            {PRESETS.map(p => (
              <button
                key={p.value}
                type="button"
                className={`an-drp-preset${preset === p.value ? ' is-active' : ''}`}
                onClick={() => selectPreset(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Calendar */}
          <div className="an-drp-cal">
            <div className="an-drp-cal-nav">
              <div className="an-drp-nav-group">
                <button type="button" className="an-drp-nav-btn" onClick={prevYear} aria-label="Año anterior" title="Año anterior">
                  <ChevronsLeft size={14} />
                </button>
                <button type="button" className="an-drp-nav-btn" onClick={prevMonth} aria-label="Mes anterior" title="Mes anterior">
                  <ChevronLeft size={15} />
                </button>
              </div>
              <span className="an-drp-cal-title" aria-live="polite">
                {MONTHS[calMonth]} {calYear}
              </span>
              <div className="an-drp-nav-group">
                <button type="button" className={`an-drp-nav-btn${isFutureMonth ? ' is-disabled' : ''}`} onClick={nextMonth} aria-label="Mes siguiente" title="Mes siguiente" disabled={isFutureMonth}>
                  <ChevronRight size={15} />
                </button>
                <button type="button" className={`an-drp-nav-btn${isFutureYear ? ' is-disabled' : ''}`} onClick={nextYear} aria-label="Año siguiente" title="Año siguiente" disabled={isFutureYear}>
                  <ChevronsRight size={14} />
                </button>
              </div>
            </div>

            <div className="an-drp-cal-grid" role="grid" aria-label={`${MONTHS[calMonth]} ${calYear}`}>
              {/* Weekday headers */}
              <div className="an-drp-cal-row an-drp-weekdays" role="row">
                {WEEKDAYS.map(w => (
                  <span key={w} role="columnheader" className="an-drp-weekday">{w}</span>
                ))}
              </div>

              {/* Day grid */}
              {Array.from({ length: Math.ceil((offset + days) / 7) }, (_, week) => (
                <div key={week} className="an-drp-cal-row" role="row">
                  {Array.from({ length: 7 }, (_, dow) => {
                    const dayNum = week * 7 + dow - offset + 1
                    if (dayNum < 1 || dayNum > days) return <span key={dow} className="an-drp-day an-drp-day-empty" role="gridcell" />
                    const dateStr = formatDate(calYear, calMonth, dayNum)
                    const isFuture = dateStr > todayStr
                    const isToday = dateStr === todayStr
                    const isStart = dateStr === highlightStartFinal
                    const isEnd = dateStr === highlightEndFinal
                    const inRange = dateStr >= highlightStartFinal && dateStr <= highlightEndFinal
                    return (
                      <button
                        key={dow}
                        type="button"
                        role="gridcell"
                        aria-label={dateStr}
                        aria-pressed={isStart || isEnd}
                        aria-disabled={isFuture}
                        disabled={isFuture}
                        className={[
                          'an-drp-day',
                          isToday ? 'is-today' : '',
                          isStart ? 'is-start' : '',
                          isEnd ? 'is-end' : '',
                          inRange && !isStart && !isEnd ? 'in-range' : '',
                          isFuture ? 'is-future' : '',
                        ].filter(Boolean).join(' ')}
                        onClick={() => selectDay(dateStr)}
                        onMouseEnter={() => setHovered(dateStr)}
                        onMouseLeave={() => setHovered(null)}
                      >
                        {dayNum}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            {picking === 'end' && (
              <p className="an-drp-hint">Selecciona la fecha final del intervalo</p>
            )}
            {picking !== 'end' && (
              <p className="an-drp-hint">{start} — {end}</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
