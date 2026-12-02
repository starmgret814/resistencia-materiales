import { useEffect, useRef, useState, type RefObject } from 'react'
import { MessageSquare, Plus } from 'lucide-react'
import type { ObservationAnchor } from '@/lib/review-observations'

const selector = 'h1, h2, h3, h4, figure, table, .katex-display'
const names = { section: 'Sección', equation: 'Ecuación', figure: 'Figura', table: 'Tabla', text: 'Texto' }
function elementAnchor(element: HTMLElement): ObservationAnchor {
  return { kind: element.matches('figure') ? 'figure' : element.matches('table') ? 'table' : element.matches('.katex-display') ? 'equation' : 'section',
    quote: (element.textContent || element.querySelector('img')?.alt || '').trim().slice(0, 1000), targetId: element.id }
}

/** Private preview controls: no source edits and no space reserved above the document. */
export default function PreviewObservationTools({ root, onComment }: { root: RefObject<HTMLDivElement>; onComment: (anchor: ObservationAnchor) => void }) {
  const [context, setContext] = useState<{ anchor: ObservationAnchor; x: number; y: number } | null>(null)
  const [elements, setElements] = useState<ObservationAnchor[]>([])
  const selected = useRef(false)
  const active = useRef<HTMLElement | null>(null)
  const callback = useRef(onComment)
  callback.current = onComment
  useEffect(() => {
    const container = root.current
    if (!container) return
    const annotated = new Set<HTMLElement>()
    const annotate = () => container.querySelectorAll<HTMLElement>(selector).forEach(element => { if (!element.hasAttribute('tabindex')) { element.tabIndex = 0; annotated.add(element) } })
    annotate()
    const observer = new MutationObserver(annotate)
    observer.observe(container, { childList: true, subtree: true })
    const position = (rect: DOMRect, anchor: ObservationAnchor) => {
      const bounds = container.closest('.editor-reading-surface')?.getBoundingClientRect() || container.getBoundingClientRect()
      if (rect.bottom < Math.max(bounds.top, 0) || rect.top > Math.min(bounds.bottom, window.innerHeight)) { setContext(null); return }
      setContext({ anchor, x: Math.max(8, bounds.left + 8, Math.min(window.innerWidth - 175, bounds.right - 175, rect.right - 32)), y: Math.max(8, bounds.top + 4, Math.min(window.innerHeight - 44, rect.top - 34)) })
    }
    const selection = () => {
      if (document.activeElement instanceof Element && document.activeElement.matches('input, textarea, select, [contenteditable="true"]') && !container.contains(document.activeElement)) { selected.current = false; setContext(null); return }
      const value = window.getSelection()
      if (value?.rangeCount && container.contains(value.anchorNode) && container.contains(value.focusNode) && value.toString().trim()) {
        const node = value.anchorNode instanceof Element ? value.anchorNode : value.anchorNode?.parentElement
        selected.current = true
        position(value.getRangeAt(0).getBoundingClientRect(), { kind: 'text', quote: value.toString().trim().slice(0, 1000), targetId: node?.closest('[id]')?.id || '' })
      } else { selected.current = false; if (!active.current) setContext(null) }
    }
    const point = (event: Event) => {
      if (selected.current) return
      active.current = event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null
      if (active.current && container.contains(active.current)) { const anchor = elementAnchor(active.current); if (anchor.quote) position(active.current.getBoundingClientRect(), anchor) }
      else { active.current = null; setContext(null) }
    }
    const leave = (event: Event) => { const related = (event as MouseEvent | FocusEvent).relatedTarget; if (!selected.current && !(related instanceof Element && related.closest('[data-observation-tools]'))) { active.current = null; setContext(null) } }
    const keyboard = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'm' || !event.ctrlKey || !event.altKey) return
      const value = window.getSelection()?.toString().trim()
      const element = event.target instanceof Element ? event.target.closest<HTMLElement>(selector) : null
      const anchor = value ? { kind: 'text' as const, quote: value.slice(0, 1000), targetId: element?.id || '' } : element ? elementAnchor(element) : null
      if (anchor?.quote) { event.preventDefault(); callback.current(anchor); setContext(null) }
    }
    const scroll = () => { if (selected.current) selection(); else if (active.current?.isConnected) position(active.current.getBoundingClientRect(), elementAnchor(active.current)) }
    document.addEventListener('selectionchange', selection)
    container.addEventListener('mouseover', point); container.addEventListener('focusin', point)
    container.addEventListener('mouseleave', leave); container.addEventListener('focusout', leave)
    container.addEventListener('keydown', keyboard)
    document.addEventListener('scroll', scroll, true); window.addEventListener('resize', scroll)
    return () => {
      observer.disconnect(); annotated.forEach(element => { if (element.getAttribute('tabindex') === '0') element.removeAttribute('tabindex') })
      document.removeEventListener('selectionchange', selection)
      container.removeEventListener('mouseover', point); container.removeEventListener('focusin', point)
      container.removeEventListener('mouseleave', leave); container.removeEventListener('focusout', leave); container.removeEventListener('keydown', keyboard)
      document.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', scroll)
    }
  }, [root])
  const comment = (anchor: ObservationAnchor) => { onComment(anchor); window.getSelection()?.removeAllRanges(); active.current = null; setContext(null) }
  return <>
    {context && <button data-observation-tools type="button" className="observation-context-action" style={{ left: context.x, top: context.y }} onPointerDown={event => event.preventDefault()} onClick={() => comment(context.anchor)} title="Agregar observación · Ctrl + Alt + M"><MessageSquare size={14} aria-hidden="true" />{context.anchor.kind === 'text' ? 'Comentar selección' : `Comentar ${names[context.anchor.kind].toLowerCase()}`}</button>}
    <details className="observation-element-picker" data-observation-tools onToggle={event => { if (event.currentTarget.open) setElements(Array.from(root.current?.querySelectorAll<HTMLElement>(selector) || []).map(elementAnchor).filter(item => item.quote)) }} onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}>
      <summary aria-label="Comentar un elemento de la lectura" title="Comentar una ecuación, figura, tabla o sección"><MessageSquare size={16} aria-hidden="true" /><Plus size={10} aria-hidden="true" /></summary>
      <div><strong>Comentar elemento</strong>{elements.map((anchor, index) => <button key={index} type="button" onClick={event => { comment(anchor); event.currentTarget.closest('details')?.removeAttribute('open') }}><small>{names[anchor.kind]}</small><span>{anchor.quote.slice(0, 100)}</span></button>)}{!elements.length && <p>Los elementos aparecerán al cargar la lectura.</p>}</div>
    </details>
  </>
}
