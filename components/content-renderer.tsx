import type { ComponentProps, ComponentPropsWithoutRef, ReactNode } from 'react'
import { createContext, memo, useContext, useEffect, useId, useRef, useState } from 'react'
import { Maximize2, MoreHorizontal, Download, ExternalLink, Link2 } from 'lucide-react'
import { downloadTableImage, downloadTablePdf, openTableDocument } from '@/lib/table-tools'
import { createPortal } from 'react-dom'
import { useModalFocus } from '@/lib/use-modal-focus'
import ReactMarkdown from 'react-markdown'
import remarkDirective from 'remark-directive'
import remarkNumberHeadings from '@/lib/remark-number-headings'
import { normalizeLegacyMdx } from '@/lib/course-markdown'
import { equationTarget, findCourseEquation, indexCourseEquations, indexCourseFigures, localEquationId } from '@/lib/equation-anchor'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { visit } from 'unist-util-visit'
import { Image, ImageGrid, Definition, Formula, Example, Problem, Solution, Summary, Term, EqRef, FigRef } from '@/components/mdx-components'
import type { CourseDocument } from '@/lib/content-schema'
import { InlineMarkdown, MathText, rehypeClassifyGreekMath } from '@/components/inline-markdown'
import { Tool } from '@/components/interactive-tools'

type TableOptions = { title?: string; align?: 'left' | 'center' | 'right'; tableWidth?: string; minWidth?: string; columnWidths?: string[]; imageWidth?: string; imageHeight?: string }
const TableContext = createContext<TableOptions>({})
const TableCellContext = createContext(false)


function tableLength(value: string): string | undefined {
  const clean = value.trim()
  return /^\d+(?:\.\d+)?(?:px|%|rem|em|vw)?$/.test(clean) ? (/^\d+(?:\.\d+)?$/.test(clean) ? `${clean}px` : clean) : undefined
}

function MarkdownTable({ children }: { children?: ReactNode }) {
  const { title, align, tableWidth, minWidth, columnWidths } = useContext(TableContext)
  const [open, setOpen] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [naturalWidth, setNaturalWidth] = useState(1)
  const [fit, setFit] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    if (!status) return
    const timeout = window.setTimeout(() => setStatus(''), 5000)
    return () => window.clearTimeout(timeout)
  }, [status])
  const [busy, setBusy] = useState(false)
  const [stickyHead, setStickyHead] = useState(false)
  const [stickyColumn, setStickyColumn] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const tableId = `tabla-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`
  const label = title || 'Tabla de contenido'
  const original = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [])
  useModalFocus(open, dialog, () => setOpen(false))
  useEffect(() => {
    const region = original.current
    if (!region) return
    const measure = () => setOverflow(region.scrollWidth > region.clientWidth + 2)
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    if (region.firstElementChild) observer.observe(region.firstElementChild)
    measure()
    return () => observer.disconnect()
  }, [children])
  useEffect(() => {
    if (!open || !fit || !canvas.current) return
    const region = canvas.current
    const resize = () => setZoom(Math.min(3, Math.max(.1, (region.clientWidth - 48) / naturalWidth)))
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(region)
    return () => observer.disconnect()
  }, [open, fit, naturalWidth])
  const table = (expanded = false) => <table aria-label={title} style={{ width: expanded ? naturalWidth : tableWidth || '100%', marginInline: 'auto', minWidth: expanded ? naturalWidth : tableWidth ? (tableWidth.endsWith('%') ? undefined : tableWidth) : minWidth, textAlign: align || 'left', tableLayout: tableWidth || columnWidths?.length ? 'fixed' : undefined }}>
      {columnWidths?.length ? <colgroup>{columnWidths.map((value, index) => <col key={index} style={{ width: tableLength(value) }} />)}</colgroup> : null}
      {children}
    </table>
  const changeZoom = (value: number) => { setFit(false); setZoom(Math.min(3, Math.max(.1, value))) }
  const run = (action: (element: HTMLTableElement) => void | Promise<void>) => {
    const element = original.current?.querySelector('table')
    if (!element) return
    setStatus('')
    try {
      const result = action(element)
      if (result instanceof Promise) {
        setBusy(true)
        void result.catch(error => setStatus(error instanceof Error ? error.message : 'No se pudo completar la acción. Prueba guardar como PDF.')).finally(() => setBusy(false))
      }
    } catch (error) { setStatus(error instanceof Error ? error.message : 'No se pudo completar la acción.') }
  }
  const actions = <>
    <button type="button" disabled={busy} onClick={() => run(async element => { await downloadTablePdf(element, label); setStatus('PDF descargado.') })}><Download size={15} />{busy ? 'Preparando descarga…' : 'Descargar PDF'}</button>
    <button type="button" disabled={busy} onClick={() => run(async element => { await downloadTableImage(element, label); setStatus('Imagen descargada.') })}>{busy ? 'Preparando imagen…' : 'Descargar PNG'}</button>
    <button type="button" onClick={() => run(element => openTableDocument(element, label))}><ExternalLink size={15} />Abrir por separado</button>
    <button type="button" onClick={() => run(async () => {
      const url = new URL(window.location.href)
      url.hash = tableId
      await navigator.clipboard.writeText(url.href)
      setStatus('Enlace copiado.')
    })}><Link2 size={15} />Copiar enlace</button>
  </>
  return <>
    <div id={tableId} className="course-table-shell" style={{ width: '100%' }}>
    <div className="course-table-card-header">
    <p className="course-table-title"><MathText>{label}</MathText></p>
    <div className="course-table-actions"><button className="course-table-expand" type="button" aria-label="Ampliar tabla" title="Ampliar tabla" onClick={() => {
      const element = original.current?.querySelector('table')
      setNaturalWidth(Math.max(1, element?.scrollWidth || 0, element?.getBoundingClientRect().width || 0))
      setZoom(1); setFit(false); setOpen(true)
    }}><Maximize2 size={17} aria-hidden="true" /></button><details ref={menu} className="course-table-menu" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() }
    }}><summary aria-label="Más opciones de la tabla" title="Más opciones de la tabla"><MoreHorizontal size={19} aria-hidden="true" /></summary><div onClick={event => {
      if ((event.target as Element).closest('button') && menu.current) menu.current.open = false
    }}>{actions}</div></details></div>
    </div>
    <div ref={original} role="region" aria-label={title || 'Tabla de contenido'} tabIndex={0} className="course-table-scroll max-w-full overflow-x-auto" style={{ width: '100%' }}>{table()}</div>
    </div>
    {!open && status && createPortal(<div role="status" className="course-table-toast">{status}</div>, document.body)}
    {overflow && <p className="course-table-scroll-hint">↔ Hay más columnas: desliza la tabla o pulsa Ampliar tabla.</p>}
    {open && createPortal(<div className="course-table-overlay" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false) }}>
      <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Tabla ampliada: ${title || 'Tabla de contenido'}`} tabIndex={-1} className="course-table-viewer">
        <div className="course-table-viewer-toolbar">
          <strong><MathText>{title || 'Tabla de contenido'}</MathText></strong>
          <div className="course-table-viewer-controls">
            <button type="button" aria-label="Alejar tabla" disabled={zoom <= .1} onClick={() => changeZoom(zoom - .1)}>−</button>
            <output aria-live="polite">{Math.round(zoom * 100)} %</output>
            <button type="button" aria-label="Acercar tabla" disabled={zoom >= 3} onClick={() => changeZoom(zoom + .1)}>+</button>
            <button type="button" aria-pressed={fit} onClick={() => setFit(true)}>Ajustar al ancho</button>
            <button type="button" aria-pressed={!fit && zoom === 1} onClick={() => changeZoom(1)}>Tamaño original (100 %)</button>
            <button type="button" data-modal-autofocus onClick={() => setOpen(false)}>Cerrar</button>
          </div>
        </div>
        <div className="course-table-secondary">{actions}<div className="course-table-toggles" role="group" aria-label="Referencias fijas al desplazar">
          <button type="button" role="switch" aria-checked={stickyHead} className="course-table-toggle" onClick={() => setStickyHead(value => !value)}><span className="course-table-toggle-track" aria-hidden="true"><span /></span>Cabecera fija</button>
          <button type="button" role="switch" aria-checked={stickyColumn} className="course-table-toggle" onClick={() => setStickyColumn(value => !value)}><span className="course-table-toggle-track" aria-hidden="true"><span /></span>Primera columna fija</button>
        </div></div>
        <p className="course-table-viewer-help">{fit ? 'Ajuste al ancho disponible (máximo 300 %).' : 'Tamaño original = 100 %. Usa el zoom para leer los detalles.'} Desplázate para recorrer la tabla. Escape para cerrar.</p>
        {status && <div role="status" className="course-table-toast">{status}</div>}
        <div ref={canvas} className="course-table-viewer-canvas" tabIndex={0} role="region" aria-label="Contenido de la tabla ampliada">
          <div className="course-table-viewer-stage"><article className="mdx-content course-reading-defaults" data-sticky-head={stickyHead} data-sticky-column={stickyColumn} style={{ width: naturalWidth, zoom }}>{table(true)}</article></div>
        </div>
      </div>
    </div>, document.body)}
  </>
}

function MarkdownCell({ header, children, style, align: columnAlign }: ComponentPropsWithoutRef<'td'> & { header?: boolean }) {
  const { align } = useContext(TableContext)
  const Tag = header ? 'th' : 'td'
  const cellAlign = columnAlign === 'left' || columnAlign === 'center' || columnAlign === 'right' ? columnAlign : undefined
  return <Tag scope={header ? 'col' : undefined} style={{ ...style, textAlign: style?.textAlign || cellAlign || align || 'left', overflowWrap: 'break-word', wordBreak: 'normal', verticalAlign: 'middle' }}><TableCellContext.Provider value={true}>{children}</TableCellContext.Provider></Tag>
}

function MarkdownImage({ inline = false, ...props }: ComponentProps<typeof Image> & { inline?: boolean }) {
  const inCell = useContext(TableCellContext)
  const options = useContext(TableContext)
  if (!inCell && !inline) return <Image {...props} />
  return <Image {...props} variant="table-cell" width={props.width || options.imageWidth} height={props.height || options.imageHeight} />
}

const allowedDirectives = new Set(['definition', 'note', 'example', 'problem', 'solution', 'quiz', 'summary', 'formula', 'imagegrid', 'image', 'imagetext', 'table', 'tablegrid', 'tool'])


function remarkCourseDirectives({ chapterNumber, problemOffset = 0 }: { chapterNumber?: string; problemOffset?: number } = {}) {
  return (tree: unknown) => {
    let problemIndex = problemOffset
    visit(tree as never, 'textDirective', (node: any) => {
      if (node.name === 'eqref' || node.name === 'figref') {
        node.data = { hName: 'span', hProperties: {
          'data-course-reference': node.name,
          'data-reference-href': node.attributes?.href || '',
          'data-reference-section': node.attributes?.section || '',
          'data-reference-id': node.attributes?.eq || node.attributes?.fig || '',
          'data-reference-text': node.attributes?.text || '',
          'data-reference-format': node.attributes?.format || '',
        } }
        return
      }
      if (node.name === 'cellimage') {
        node.data ||= {}
        node.data.hName = 'span'
        node.data.hProperties = { 'data-course-cell-image': 'true' }
        for (const key of ['src', 'alt', 'caption', 'width', 'height']) node.data.hProperties[`data-course-${key}`] = node.attributes?.[key] || ''
        return
      }
      if (node.name !== 'term') return
      node.data ||= {}
      node.data.hName = 'span'
      node.data.hProperties = { 'data-course-term': node.attributes?.definition || '' }
    })
    visit(tree as never, ['containerDirective', 'leafDirective'], (node: any) => {
      if (!allowedDirectives.has(node.name)) return
      let title = node.attributes?.title || node.label || ''
      let number = node.attributes?.number || ''
      if (node.name === 'problem' || node.name === 'example') {
        const legacyPrefix = /^(?:Problem|Problema|Example|Ejemplo)\s+(\d+(?:\.\d+)*)\s*:?\s*/i
        while (legacyPrefix.test(title)) {
          const match = title.match(legacyPrefix)
          number ||= match[1]
          title = title.replace(legacyPrefix, '')
        }
        if (node.name === 'problem') {
          problemIndex++
          number = chapterNumber ? `${Number(chapterNumber)}.${problemIndex}` : number || String(problemIndex)
        }
      }
      node.data ||= {}
      node.data.hName = 'div'
      node.data.hProperties = {
        'data-course-kind': node.name,
        'data-course-id': node.attributes?.id || '',
        'data-course-title': title,
        'data-course-tool': node.attributes?.id || '',
        'data-course-number': number,
        'data-course-boxed': node.attributes?.boxed || '',
        'data-course-bold': node.attributes?.bold || '',
        'data-course-border': node.attributes?.border || '',
        'data-course-image-border': node.attributes?.imageBorder || '',
        'data-course-image': node.attributes?.image || '',
        'data-course-image-alt': node.attributes?.imageAlt || '',
        'data-course-image-caption': node.attributes?.imageCaption || '',
        'data-course-image-width': node.attributes?.imageWidth || '',
        'data-course-image-position': node.attributes?.imagePosition || '',
        'data-course-image-layout': node.attributes?.imageLayout || '',
        'data-course-image-number': node.attributes?.imageNumber || '',
        'data-course-question': node.attributes?.question || '',
        'data-course-column-widths': node.attributes?.columnWidths || '',
        'data-course-table-min-width': node.attributes?.minWidth || '',
        'data-course-table-width': node.attributes?.tableWidth || '',
        'data-course-table-image-width': node.attributes?.imageWidth || '',
        'data-course-table-image-height': node.attributes?.imageHeight || '',
        'data-course-columns': node.attributes?.columns || '',
        'data-course-src': node.attributes?.src || '',
        'data-course-alt': node.attributes?.alt || '',
        'data-course-caption': node.attributes?.caption || '',
        'data-course-width': node.attributes?.width || '',
        'data-course-height': node.attributes?.height || '',
        'data-course-size': node.attributes?.size || '',
        'data-course-position': node.attributes?.position || '',
        'data-course-align': node.attributes?.align || '',
      }
    })
  }
}

function CourseDirective({
  kind,
  anchorId,
  toolId,
  title,
  number,
  boxed,
  bold,
  border,
  imageBorder,
  image,
  imageAlt,
  imageCaption,
  imageWidth,
  imagePosition,
  imageLayout,
  imageNumber,
  question,
  columns,
  columnWidths,
  minWidth,
  tableImageWidth,
  tableImageHeight,
  position,
  src,
  alt,
  caption,
  tableWidth,
  width,
  height,
  size,
  align,
  children
}: {
  kind: string;
  anchorId?: string;
  toolId?: string;
  title?: string;
  number?: string;
  boxed?: string;
  bold?: string;
  border?: string;
  imageBorder?: string;
  image?: string;
  imageAlt?: string;
  imageCaption?: string;
  imageWidth?: string;
  imagePosition?: string;
  imageLayout?: string;
  imageNumber?: string;
  question?: string;
  columns?: string;
  columnWidths?: string;
  minWidth?: string;
  tableWidth?: string;
  tableImageWidth?: string;
  tableImageHeight?: string;
  position?: string;
  src?: string;
  alt?: string;
  caption?: string;
  width?: string;
  height?: string;
  size?: string;
  align?: string;
  children: ReactNode
}) {
  if (kind === 'tool') return <Tool id={toolId || ''} title={title} />
  if (kind === 'image' || kind === 'imagetext') {
    const figure = (
      <Image
        src={src || ''}
        alt={alt || 'Imagen del curso'}
        caption={caption || title || undefined}
        number={number || undefined}
        id={anchorId || undefined}
        width={width || (kind === 'imagetext' ? '15rem' : undefined)}
        height={height || undefined}
        size={(size as any) || undefined}
        align={(align as any) || undefined}
        border={border !== 'false'}
      />
    )
    if (kind === 'image') return figure
    return <div className="course-image-text" data-position={position === 'right' ? 'right' : 'left'}>
      {figure}
      <div className="course-image-text-body">{children}</div>
    </div>
  }
  if (kind === 'imagegrid') {
    return <ImageGrid columns={columns === '3' ? 3 : columns === '4' ? 4 : 2}>{children}</ImageGrid>
  }
  if (kind === 'formula') {
    return <Formula label={title} number={number} id={anchorId} boxed={boxed === 'true'} bold={bold === 'true'}>{children}</Formula>
  }
  if (kind === 'solution') {
    return <Solution>{children}</Solution>
  }
  if (kind === 'quiz') {
    return <section className="my-8 rounded-lg border border-[#e5c6c4] bg-[#f7e9e8] p-5"><p className="font-semibold text-[#4b1719]"><InlineMarkdown>{question || title || 'Pregunta'}</InlineMarkdown></p><details className="group mt-3"><summary className="cursor-pointer text-xs font-semibold text-[#7f0303] underline underline-offset-4">Ver respuesta</summary><div className="mt-3 border-t border-[#e5c6c4] pt-3">{children}</div></details></section>
  }
  if (kind === 'example') {
    return <Example title={title || undefined} number={number}>{children}</Example>
  }
  if (kind === 'problem') {
    return <Problem title={title || undefined} number={number} image={image} imageAlt={imageAlt} imageCaption={imageCaption} imageWidth={imageWidth} imagePosition={imagePosition === 'left' ? 'left' : 'right'} imageLayout={imageLayout === 'stacked' || imageLayout === 'wrap' ? imageLayout : 'auto'} imageNumber={imageNumber} imageBorder={imageBorder !== 'false'}>{children}</Problem>
  }
  if (kind === 'summary') {
    return <Summary title={title}>{children}</Summary>
  }
  if (kind === 'tablegrid') {
    const grid = columns === '3' ? 'md:grid-cols-3' : columns === '4' ? 'md:grid-cols-4' : 'md:grid-cols-2'
    return <div className={`course-table-grid my-7 grid grid-cols-1 items-start gap-6 ${grid}`}>{children}</div>
  }
  if (kind === 'table') {
    const options: TableOptions = {
        title,
        align: align === 'left' || align === 'right' ? align : 'center',
        tableWidth: tableWidth ? tableLength(tableWidth) : undefined,
        minWidth: minWidth ? tableLength(minWidth) : undefined,
        imageWidth: tableImageWidth ? tableLength(tableImageWidth) : undefined,
        imageHeight: tableImageHeight ? tableLength(tableImageHeight) : undefined,
        columnWidths: columnWidths ? columnWidths.split(',').map(value => value.trim()) : undefined,
    }
    return <TableContext.Provider value={options}>
      <div className="course-table-block min-w-0 max-w-full" style={{ width: width ? tableLength(width) : '100%', marginLeft: position === 'left' ? 0 : 'auto', marginRight: position === 'right' ? 0 : 'auto' }}>
        {children}
      </div>
    </TableContext.Provider>
  }
  
  // definition or note fallback
  return <Definition title={title}>{children}</Definition>
}

function DirectiveDiv(props: ComponentPropsWithoutRef<'div'> & { node?: unknown }) {
  const { node: _node, children, ...rest } = props
  const kind = String(rest['data-course-kind' as keyof typeof rest] || '')
  if (!kind) return <div {...rest}>{children}</div>
  const title = String(rest['data-course-title' as keyof typeof rest] || '')
  const number = String(rest['data-course-number' as keyof typeof rest] || '')
  const boxed = String(rest['data-course-boxed' as keyof typeof rest] || '')
  const bold = String(rest['data-course-bold' as keyof typeof rest] || '')
  const question = String(rest['data-course-question' as keyof typeof rest] || '')
  const position = String(rest['data-course-position' as keyof typeof rest] || '')
  const columnWidths = String(rest['data-course-column-widths' as keyof typeof rest] || '')
  const columns = String(rest['data-course-columns' as keyof typeof rest] || '')
  const src = String(rest['data-course-src' as keyof typeof rest] || '')
  const alt = String(rest['data-course-alt' as keyof typeof rest] || '')
  const caption = String(rest['data-course-caption' as keyof typeof rest] || '')
  const width = String(rest['data-course-width' as keyof typeof rest] || '')
  const height = String(rest['data-course-height' as keyof typeof rest] || '')
  const size = String(rest['data-course-size' as keyof typeof rest] || '')
  const align = String(rest['data-course-align' as keyof typeof rest] || '');
  const tableWidth = String(rest['data-course-table-width' as keyof typeof rest] || '');
  return (
    <CourseDirective
      kind={kind}
      anchorId={String(rest['data-course-id' as keyof typeof rest] || '') || undefined}
      toolId={String(rest['data-course-tool' as keyof typeof rest] || '')}
      title={title}
      number={number}
      boxed={boxed}
      bold={bold}
      border={String(rest['data-course-border' as keyof typeof rest] || '')}
      imageBorder={String(rest['data-course-image-border' as keyof typeof rest] || '')}
      image={String(rest['data-course-image' as keyof typeof rest] || '')}
      imageAlt={String(rest['data-course-image-alt' as keyof typeof rest] || '')}
      imageCaption={String(rest['data-course-image-caption' as keyof typeof rest] || '')}
      imageWidth={String(rest['data-course-image-width' as keyof typeof rest] || '')}
      imagePosition={String(rest['data-course-image-position' as keyof typeof rest] || '')}
      imageLayout={String(rest['data-course-image-layout' as keyof typeof rest] || '')}
      imageNumber={String(rest['data-course-image-number' as keyof typeof rest] || '')}
      question={question}
      columns={columns}
      columnWidths={columnWidths}
      minWidth={String(rest['data-course-table-min-width' as keyof typeof rest] || '')}
      tableImageWidth={String(rest['data-course-table-image-width' as keyof typeof rest] || '')}
      tableImageHeight={String(rest['data-course-table-image-height' as keyof typeof rest] || '')}
      position={position}
      src={src}
      alt={alt}
      caption={caption}
      width={width}
      height={height}
      size={size}
      align={align}
      tableWidth={tableWidth}
    >
      {children}
    </CourseDirective>
  )
}

export function ContentRenderer({ document, headingPrefix, problemOffset = 0 }: { document: CourseDocument; headingPrefix?: string; problemOffset?: number }) {
  const article = useRef<HTMLElement>(null)
  let localEquations: ReturnType<typeof indexCourseEquations>
  let localFigures: ReturnType<typeof indexCourseFigures>
  function remarkIndexEquations() {
    return (tree: unknown) => {
      localEquations = indexCourseEquations(tree, headingPrefix, true)
      localFigures = indexCourseFigures(tree)
    }
  }
  useEffect(() => {
    let highlighted: HTMLElement | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let frame = 0
    const clear = () => { clearTimeout(timer); highlighted?.removeAttribute('data-equation-target'); highlighted = null }
    const highlight = () => {
      clear()
      let id: string
      try { id = decodeURIComponent(window.location.hash.slice(1)) } catch { return }
      const element = window.document.getElementById(id)
      if (!element?.matches('.formula-block') || !article.current?.contains(element)) return
      highlighted = element
      element.setAttribute('data-equation-target', 'true')
      element.scrollIntoView({ block: 'center' })
      timer = setTimeout(clear, 4000)
    }
    const outside = (event: PointerEvent) => { if (!highlighted?.contains(event.target as Node)) clear() }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') clear() }
    const link = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element).closest('a[href]')
      if (!anchor) return
      const url = new URL((anchor as HTMLAnchorElement).href, window.location.href)
      if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash === window.location.hash) { cancelAnimationFrame(frame); frame = requestAnimationFrame(highlight) }
    }
    frame = requestAnimationFrame(highlight)
    window.addEventListener('hashchange', highlight)
    window.document.addEventListener('pointerdown', outside)
    window.document.addEventListener('keydown', escape)
    window.document.addEventListener('click', link)
    return () => { clear(); cancelAnimationFrame(frame); window.removeEventListener('hashchange', highlight); window.document.removeEventListener('pointerdown', outside); window.document.removeEventListener('keydown', escape); window.document.removeEventListener('click', link) }
  }, [document.chapterId, document.slug])
  return <article ref={article} className="mdx-content course-reading-defaults">
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath, remarkDirective, remarkIndexEquations, [remarkCourseDirectives, { chapterNumber: headingPrefix?.split('.')[0], problemOffset }], [remarkNumberHeadings, { prefix: headingPrefix }]]}
      rehypePlugins={[rehypeKatex, rehypeClassifyGreekMath]}
      components={{
        a: ({ node: _node, href, children, ...rest }) => {
          const id = href && localEquationId(href)
          const local = id ? findCourseEquation(localEquations, id) : undefined
          if (href && (local || equationTarget(href)?.id.startsWith('eq-'))) {
            return <EqRef href={local ? `#${encodeURIComponent(local.id)}` : href} localEquation={local}>{children}</EqRef>
          }
          return <a href={href} {...rest}>{children}</a>
        },
        span: ({ node: _node, children, ...rest }: ComponentPropsWithoutRef<'span'> & { node?: unknown }) => {
          if ('data-course-reference' in rest) {
            const href = String(rest['data-reference-href' as keyof typeof rest] || '')
            const section = String(rest['data-reference-section' as keyof typeof rest] || '')
            const id = String(rest['data-reference-id' as keyof typeof rest] || '')
            const text = String(rest['data-reference-text' as keyof typeof rest] || '')
            const referencesCurrentSection = !href && (!section || section === headingPrefix)
            const remoteSection = referencesCurrentSection ? undefined : section
            if (rest['data-course-reference' as keyof typeof rest] === 'figref') {
              const localFigure = referencesCurrentSection ? localFigures.get(id) || localFigures.get(`fig-${id}`) : undefined
              return <FigRef href={href} section={remoteSection} fig={id} text={text} localFigure={localFigure} />
            }
            const local = referencesCurrentSection ? findCourseEquation(localEquations, id) : undefined
            const format = String(rest['data-reference-format' as keyof typeof rest] || '')
            return <EqRef href={local ? `#${encodeURIComponent(local.id)}` : href} section={remoteSection} eq={id} text={text} format={format} localEquation={local} />
          }
          if (rest['data-course-cell-image' as keyof typeof rest]) {
            const value = (name: string) => String(rest[`data-course-${name}` as keyof typeof rest] || '')
            return <MarkdownImage inline src={value('src')} alt={value('alt')} caption={value('caption') || undefined} width={value('width') || undefined} height={value('height') || undefined} />
          }
          const definition = rest['data-course-term' as keyof typeof rest]
          return definition ? <Term definition={<InlineMarkdown>{String(definition)}</InlineMarkdown>}>{children}</Term> : <span {...rest}>{children}</span>
        },
        img: ({ src, alt, title }: any) => <MarkdownImage src={src || ''} alt={alt || ''} caption={title || undefined} />,
        div: DirectiveDiv,
        table: MarkdownTable,
        thead: ({ children }: any) => (
          <thead className="border-b-2 border-[#e3caca] dark:border-[#382022] bg-[#fbf2f0] dark:bg-[#251316]">
            {children}
          </thead>
        ),
        tbody: ({ children }: any) => (
          <tbody className="divide-y divide-[#f0dedd] dark:divide-[#2d181a]">
            {children}
          </tbody>
        ),
        tr: ({ children }: any) => (
          <tr className="transition-colors hover:bg-[#faf4f3] dark:hover:bg-[#201012]">
            {children}
          </tr>
        ),
        th: (props) => <MarkdownCell {...props} header />,
        td: MarkdownCell,
      }}
    >
      {normalizeLegacyMdx(document.contentMarkdown)}
    </ReactMarkdown>
  </article>
}


export default memo(ContentRenderer)
