import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Search, Check, Circle, Loader2, X } from 'lucide-react'
import type { Chapter } from '@/lib/course-data'
import { editorSections, searchEditorSections } from '@/lib/editor-navigation'
import EditorSelect from '@/components/editor-select'

export default function EditorNavigation({ chapters, chapter, slug, disabled, dirty, saving = false, onNavigate }: {
  chapters: Chapter[]; chapter: string; slug: string; disabled: boolean; dirty: boolean; saving?: boolean; onNavigate: (href: string) => void
}) {
  const [query, setQuery] = useState('')
  const [selectedChapter, setSelectedChapter] = useState(chapter)
  const menu = useRef<HTMLDetailsElement>(null)
  const selectOpen = useRef(false)
  const search = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { if (!selectOpen.current && menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  const sections = useMemo(() => editorSections(chapters), [chapters])
  const index = sections.findIndex(section => section.chapter === chapter && (section.slug === slug || section.fullSlug === slug))
  const chapterSections = useMemo(() => sections.filter(section => !selectedChapter || section.chapter === selectedChapter), [sections, selectedChapter])
  const results = useMemo(() => searchEditorSections(chapterSections, query), [chapterSections, query])
  const previous = sections[index - 1]
  const next = index >= 0 ? sections[index + 1] : undefined
  const go = (href: string) => { if (disabled) return; if (menu.current) menu.current.open = false; onNavigate(href) }
  const current = sections[index]
  const status = saving ? 'Guardando' : dirty ? 'Sin guardar' : 'Sin cambios'
  return <nav className="editor-document-nav" aria-label="Navegar por capítulos y subtemas">
    <details ref={menu} className="editor-document-picker" onToggle={event => { if (event.currentTarget.open) search.current?.focus() }} onBlur={event => { if (!selectOpen.current && event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false }} onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented && !selectOpen.current) { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}>
      <summary title={current ? `${current.chapterTitle} · ${current.number} ${current.title}` : 'Cambiar de tema'} aria-label={current ? `Cambiar de tema. Actual: ${current.number} ${current.title}` : 'Cambiar de tema'}>
        <span className="editor-document-chapter">{chapter}</span><span className="editor-document-path-divider" aria-hidden="true">/</span>
        <span className="editor-document-picker-label">{current?.number} {current?.title ?? 'Elegir tema'}</span><ChevronDown size={14} aria-hidden="true" />
      </summary>
      <div className="editor-document-picker-panel">
        <div className="editor-document-picker-heading"><strong>Capítulos y temas</strong><button type="button" disabled={disabled} onClick={() => go('/workspace-mc361/content/chapters')}>Ver capítulos</button></div>
        <div className="editor-document-filters">
          <EditorSelect label="Capítulo" accessibleLabel="Elegir capítulo" value={selectedChapter} disabled={disabled} onOpenChange={open => { selectOpen.current = open }} onChange={value => { setSelectedChapter(value); setQuery('') }} options={[{ value: '', label: 'Todos los capítulos' }, ...chapters.filter(item => !item.archived).map(item => ({ value: item.number, label: `${item.number} · ${item.title}` }))]} />
          <label className="editor-document-search"><Search size={17} aria-hidden="true" /><input ref={search} aria-label="Buscar tema" placeholder="Buscar por nombre o número…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        </div>
        <div className="editor-document-results">
          {results.map((section, position) => <div key={section.href}>
            {(position === 0 || results[position - 1].chapter !== section.chapter) && <p className="editor-document-group">{section.chapter} · {section.chapterTitle}</p>}
            <button type="button" disabled={disabled || section.href === current?.href} aria-current={section.href === current?.href ? 'page' : undefined} onClick={() => go(section.href)}><span>{section.number}</span><span>{section.title}</span>{section.href === current?.href ? <small><Check size={13} aria-hidden="true" />Actual</small> : <ArrowRight size={14} aria-hidden="true" />}</button>
          </div>)}
          {!results.length && <div className="editor-document-empty"><Search size={22} aria-hidden="true" /><p>No hay temas que coincidan con tu búsqueda.</p><button type="button" onClick={() => { setQuery(''); setSelectedChapter('') }}>Ver todos los temas</button></div>}
        </div>
        <div className="editor-document-picker-footer"><div className="editor-picker-steps"><button type="button" disabled={disabled || !previous} onClick={() => previous && go(previous.href)}><ArrowLeft size={14} aria-hidden="true" />Anterior</button><button type="button" disabled={disabled || !next} onClick={() => next && go(next.href)}>Siguiente<ArrowRight size={14} aria-hidden="true" /></button></div><button type="button" onClick={() => { if (menu.current) { menu.current.open = false; menu.current.querySelector('summary')?.focus() } }}>Cerrar<X size={14} aria-hidden="true" /></button></div>
      </div>
    </details>
    <span className="editor-document-save-state" data-state={saving ? 'saving' : dirty ? 'dirty' : 'clean'} role="status" title={saving ? 'Guardando el borrador en la nube.' : dirty ? 'Tienes cambios en el texto. Guarda el borrador para conservarlos en la nube.' : 'El texto coincide con la última carga o guardado. No indica publicación.'}>{saving ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : dirty ? <Circle size={10} fill="currentColor" aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}<span>{status}</span></span>
    <div className="editor-document-step" role="group" aria-label="Tema anterior o siguiente"><button type="button" disabled={disabled || !previous} title={previous ? `Anterior: ${previous.title}` : 'Primer tema'} aria-label={previous ? `Anterior: ${previous.title}` : 'No hay subtema anterior'} onClick={() => previous && go(previous.href)}><ArrowLeft size={16} aria-hidden="true" /><span>Anterior</span></button><span aria-label={index >= 0 ? `Tema ${index + 1} de ${sections.length}` : 'Sin tema seleccionado'}>{index >= 0 ? `${index + 1} / ${sections.length}` : '—'}</span><button type="button" disabled={disabled || !next} title={next ? `Siguiente: ${next.title}` : 'Último tema'} aria-label={next ? `Siguiente: ${next.title}` : 'No hay subtema siguiente'} onClick={() => next && go(next.href)}><span>Siguiente</span><ArrowRight size={16} aria-hidden="true" /></button></div>
  </nav>
}
