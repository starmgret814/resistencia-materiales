import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { InlineMarkdown, MathText } from '@/components/inline-markdown'
import { useModalFocus } from '@/lib/use-modal-focus'
import { workspaceButtonClass } from '@/lib/workspace-controls'
import EditorSelect from '@/components/editor-select'
import type { Chapter } from '@/lib/course-data'
import type { CourseEquation } from '@/lib/equation-anchor'

export default function EquationReferencePicker({ chapters, initialChapter, onClose, onInsert }: {
  chapters: Chapter[]; initialChapter: string; onClose: () => void; onInsert: (reference: { section: string; eq: string }) => void
}) {
  const catalog = chapters.filter(chapter => !chapter.archived)
  const [chapterId, setChapterId] = useState(initialChapter)
  const [sectionSlug, setSectionSlug] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [equations, setEquations] = useState<CourseEquation[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const region = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const groupId = useId()
  const [selectOpen, setSelectOpen] = useState(false)
  useModalFocus(true, region, () => { if (!selectOpen) onClose() })
  const chapter = catalog.find(item => item.number === chapterId)
  useEffect(() => {
    setEquations([]); setSelectedId(''); setError('')
    if (!sectionSlug) { setLoading(false); return }
    const controller = new AbortController()
    setLoading(true)
    void fetch(`/api/course-equations?section=${encodeURIComponent(sectionSlug)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (response.status === 404) throw new Error('Esta sección todavía no está publicada. Elige otra sección; sus ecuaciones aparecerán aquí cuando se publique.')
        if (!response.ok) throw new Error('No se pudieron cargar las ecuaciones. Inténtalo de nuevo.')
        const data = await response.json()
        if (!controller.signal.aborted) setEquations(data.equations)
      })
      .catch(reason => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las ecuaciones.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [sectionSlug, retry])
  const selected = equations.find(equation => equation.id === selectedId)
  return createPortal(<div className="equation-picker-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <div ref={region} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="equation-picker">
      <header className="equation-picker-header">
        <div><h2 id={titleId}>Referenciar ecuación</h2><p>Elige dónde está la ecuación. Insertaremos su referencia en el texto.</p></div>
        <button type="button" className={workspaceButtonClass('quiet', true)} aria-label="Cerrar selector de ecuaciones" onClick={onClose}><X size={18} /></button>
      </header>
      <div className="equation-picker-selectors">
        <EditorSelect autoFocus label="Capítulo" accessibleLabel="Capítulo de la ecuación" value={chapterId} portalContainer={region} onOpenChange={setSelectOpen} onChange={value => { setChapterId(value); setSectionSlug(''); setSelectedId(''); setEquations([]) }} options={catalog.map(item => ({ value: item.number, label: `${Number(item.number)}. ${item.title}` }))} />
        <EditorSelect label="Sección" accessibleLabel="Sección de la ecuación" value={sectionSlug} portalContainer={region} onOpenChange={setSelectOpen} onChange={value => { setSectionSlug(value); setSelectedId(''); setEquations([]) }} options={[{ value: '', label: 'Elige una sección', disabled: true }, ...(chapter?.sections.flatMap((section, index) => section.slug ? [{ value: section.slug, label: `${Number(chapter.number)}.${index + 1} ${section.title}` }] : []) || [])]} />
      </div>
      <div className="equation-picker-results" aria-busy={loading}>
        {!sectionSlug ? <p role="status">Selecciona una sección para ver sus ecuaciones.</p> : loading ? <p role="status">Cargando ecuaciones…</p> : error ? <div role="alert"><p>{error}</p><button type="button" className={workspaceButtonClass('secondary')} onClick={() => setRetry(value => value + 1)}>Reintentar</button></div> : !equations.length ? <p role="status">Esta sección no tiene ecuaciones disponibles para referenciar. Deben tener un número o identificador único en la versión publicada.</p> : <fieldset><legend>Elige la ecuación</legend>
          {equations.map(equation => <label key={equation.id} className="equation-picker-option">
            <input type="radio" name={groupId} value={equation.id} checked={selectedId === equation.id} onChange={() => setSelectedId(equation.id)} />
            <span className="equation-picker-formula"><strong>{equation.number ? `Ecuación (${equation.number})` : equation.label || 'Ecuación sin número'}</strong><span className="equation-picker-math"><InlineMarkdown>{`$$\n${equation.latex}\n$$`}</InlineMarkdown></span>{equation.label && <span><MathText>{equation.label}</MathText></span>}</span>
          </label>)}
        </fieldset>}
      </div>
      <footer className="equation-picker-footer"><p>Se muestran las ecuaciones publicadas. El número y la fórmula se obtienen del original.</p><div><button type="button" className={workspaceButtonClass('secondary')} onClick={onClose}>Cancelar</button><button type="button" className={workspaceButtonClass('primary')} disabled={!selected || loading || Boolean(error)} onClick={() => { if (selected && chapter) onInsert({ section: `${Number(chapter.number)}.${chapter.sections.findIndex(section => section.slug === sectionSlug) + 1}`, eq: selected.id.replace(/^eq-/, '') }) }}>Insertar referencia</button></div></footer>
    </div>
  </div>, document.body)
}
