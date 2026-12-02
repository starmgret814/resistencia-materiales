import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { Chapter } from '@/lib/course-data'
import { editorSections, searchEditorSections } from '@/lib/editor-navigation'

export default function EditorCourseTree({ chapters, chapter, slug, disabled, onNavigate }: {
  chapters: Chapter[]; chapter: string; slug: string; disabled: boolean; onNavigate: (href: string) => void
}) {
  const [query, setQuery] = useState('')
  const sections = useMemo(() => searchEditorSections(editorSections(chapters), query), [chapters, query])
  return <nav aria-label="Contenido del curso" className="editor-course-tree">
    <label className="workspace-panel-search"><Search size={15} aria-hidden="true" /><input aria-label="Buscar en el árbol del curso" placeholder="Buscar un tema…" value={query} onChange={event => setQuery(event.target.value)} /></label>
    {chapters.filter(item => !item.archived).map(item => {
      const children = sections.filter(section => section.chapter === item.number)
      if (!children.length) return null
      return <details key={`${item.number}-${Boolean(query)}`} open={query ? true : undefined} className="editor-tree-chapter" ref={element => { if (element && item.number === chapter) element.open = true }}>
        <summary><span className="editor-tree-number">{item.number}</span><span>{item.title}</span></summary>
        {children.map((section, index) => <div key={section.href} className="editor-tree-entry">
          {section.groupTitle && section.groupTitle !== children[index - 1]?.groupTitle && <p className="editor-tree-group">{section.groupTitle}</p>}
          {!section.groupTitle && children[index - 1]?.groupTitle && <p className="editor-tree-group">Sin grupo</p>}
          <button type="button" disabled={disabled} aria-current={section.chapter === chapter && (section.slug === slug || section.fullSlug === slug) ? 'page' : undefined} onClick={() => onNavigate(section.href)}><span className="editor-tree-section-number">{section.number}</span><span>{section.title}</span></button>
        </div>)}
      </details>
    })}
    {!sections.length && <p className="workspace-panel-hint">No hay temas que coincidan.</p>}
  </nav>
}
