import { useEffect, useRef, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'

export default function WorkspaceSecondaryActions({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (event: PointerEvent) => { if (event.target instanceof Node && !ref.current?.contains(event.target)) ref.current?.removeAttribute('open') }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return <details ref={ref} className="workspace-secondary-actions" onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); ref.current?.removeAttribute('open'); ref.current?.querySelector('summary')?.focus() } }} onBlur={event => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false }}>
    <summary aria-label={label} title={label}><MoreHorizontal size={18} aria-hidden="true" /></summary>
    <div onClick={event => { if ((event.target as HTMLElement).closest('button:not(:disabled)')) ref.current?.removeAttribute('open') }}>{children}</div>
  </details>
}
