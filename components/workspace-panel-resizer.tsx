import { useRef } from 'react'

export default function WorkspacePanelResizer({ panel, label, width, min, max, direction, onResize }: {
  panel: string; label: string; width: number; min: number; max: number; direction: 1 | -1; onResize: (width: number) => void
}) {
  const origin = useRef<{ x: number; width: number } | null>(null)
  const resize = (value: number) => onResize(Math.round(Math.max(min, Math.min(max, value))))
  return <div className="workspace-panel-resizer" role="separator" aria-label={label} aria-controls={panel} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={width} aria-valuetext={`${width} píxeles`} tabIndex={0}
    title={`${label}. Arrastra o usa las flechas.`}
    onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); origin.current = { x: event.clientX, width }; event.currentTarget.setPointerCapture(event.pointerId) }}
    onPointerMove={event => { if (origin.current) resize(origin.current.width + direction * (event.clientX - origin.current.x)) }}
    onPointerUp={event => { origin.current = null; if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
    onPointerCancel={() => { origin.current = null }}
    onKeyDown={event => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); resize(event.key === 'Home' ? min : event.key === 'End' ? max : width + (event.key === 'ArrowRight' ? 16 : -16) * direction) } }} />
}
