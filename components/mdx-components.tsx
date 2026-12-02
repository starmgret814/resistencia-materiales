'use client'

import type { ReactNode, CSSProperties, FC } from 'react'
import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { InlineMarkdown, MathText } from '@/components/inline-markdown'
import { cn } from '@/lib/utils'
import { useContentSlug } from '@/lib/content-context'
import { useModalFocus } from '@/lib/use-modal-focus'
import { equationAnchor, equationTarget, figureAnchor, findCourseEquation, type CourseEquation, type CourseFigure } from '@/lib/equation-anchor'

export function Definition({ children, title = 'Definición' }: { children: ReactNode; title?: string }) {
  return <aside className="my-7 rounded-r-lg border border-y-0 border-r-0 border-l-4 border-l-[#7f0303] dark:border-l-[#f87171] bg-[#f8eaea] dark:bg-[#281517] px-5 py-4"><p className="academic-label mb-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#765e5e] dark:text-[#fca5a5]"><MathText>{title}</MathText></p><div className="academic-body text-[#4d3838] dark:text-[#ead4d2]">{children}</div></aside>
}

export function Formula({ children, label, number: suppliedNumber, id, boxed = false, bold = false }: { children: ReactNode; label?: string; number?: string | boolean; id?: string; boxed?: boolean; bold?: boolean }) {
  const number = typeof suppliedNumber === 'string' && !/^(?:true|false|auto)$/i.test(suppliedNumber.trim()) ? suppliedNumber : undefined
  const anchor = equationAnchor(id, number)
  return <figure id={anchor} className="formula-block my-5 px-4 py-0">
    <div className={cn('formula-row', number && 'formula-row-numbered')}>
      {number && <span aria-hidden="true" />}
      <div className="formula-equation"><div className={cn('formula-surface', boxed && 'formula-equation-boxed', bold && 'formula-equation-bold')}>{children}</div></div>
      {number && <span className="formula-number"><a href={`#${anchor}`} aria-label={`Enlace a la ecuación ${number}`}>({number})</a></span>}
    </div>
    {label && <figcaption className="formula-label mt-3"><MathText>{label}</MathText></figcaption>}
  </figure>
}

// Share one request per destination section; expired results can refresh on later visits.
type PublishedEquations = { equations: CourseEquation[]; figures: CourseFigure[]; slug: string }
const equationRequests = new Map<string, { expires: number; request: Promise<PublishedEquations> }>()
function publishedEquations(slug: string): Promise<PublishedEquations> {
  const cached = equationRequests.get(slug)
  if (cached && cached.expires > Date.now()) return cached.request
  const request = fetch(`/api/course-equations?section=${encodeURIComponent(slug)}`).then(async (response): Promise<PublishedEquations> => {
    if (!response.ok) throw new Error('Ecuación no disponible')
    const data = await response.json()
    return { equations: data.equations as CourseEquation[], figures: data.figures || [], slug: data.slug || slug }
  }).catch(error => { equationRequests.delete(slug); throw error })
  equationRequests.set(slug, { expires: Date.now() + 60_000, request })
  return request
}

export function EqRef({ href = '', section = '', eq = '', text = '', format = '', localEquation, children }: {
  href?: string; section?: string; eq?: string; text?: string; format?: string; localEquation?: CourseEquation; children?: ReactNode
}) {
  const target = equationTarget(href)
  const source = section || target?.slug || ''
  const key = JSON.stringify([href, section, eq])
  const valid = Boolean(section && eq || target || localEquation)
  const [result, setResult] = useState<{ key: string; href?: string; equation?: CourseEquation }>()
  useEffect(() => {
    if (!source || localEquation || !valid) return
    let active = true
    void publishedEquations(source).then(({ equations, slug }) => {
      const equation = section
        ? findCourseEquation(new Map(equations.map(item => [item.id, item])), eq)
        : equations.find(item => item.id === target?.id)
      if (active) setResult({ key, equation, href: equation ? `/curso/${slug}#${encodeURIComponent(equation.id)}` : href || undefined })
    }).catch(() => { if (active) setResult({ key, href: href || undefined }) })
    return () => { active = false }
  }, [key, Boolean(localEquation)])
  const current = result?.key === key ? result : undefined
  const equation = localEquation || current?.equation
  const reference = eq || target?.id.replace(/^eq-/, '')
  const unresolvedLabel = reference ? `ecuación (${reference})` : 'Referencia de ecuación inválida'
  if (!valid || (current && !equation)) {
    const message = !valid && !href && !section && eq
      ? 'Busca una fórmula con este número o identificador en esta sección. Si está en otra, añade el atributo section.'
      : current ? 'Revisa la sección, el identificador y si la fórmula se ha publicado.' : 'Revisa la sintaxis de EqRef.'
    const label = children ?? (text ? <InlineMarkdown>{text}</InlineMarkdown> : unresolvedLabel)
    return <span className="course-reference-error" title={message}>
      {target ? <a className="course-reference" href={href}>{label}</a> : label}
      {' '}<small>(sin resolver)</small>
    </span>
  }
  const title = equation ? (equation.number ? `${format === 'number' ? '' : 'ecuación '}(${equation.number})` : equation.label || 'ecuación') : reference ? unresolvedLabel : 'ecuación (…)'
  const preview = equation ? <><strong>{equation.number ? `Ecuación (${equation.number})` : 'Ecuación'}</strong><InlineMarkdown>{`$$\n${equation.latex}\n$$`}</InlineMarkdown>{equation.label && <MathText>{equation.label}</MathText>}</> : current ? 'No se pudo obtener la ecuación publicada. Revisa la sección y el identificador.' : 'Cargando ecuación…'
  const numericText = reference && (text === `(${reference})` || text === `ecuación (${reference})`)
  const label = equation?.number && numericText ? text.replace(`(${reference})`, `(${equation.number})`) : text
  const visibleLabel = label ? <InlineMarkdown>{label}</InlineMarkdown> : <MathText>{title}</MathText>
  return <Term href={current?.href || (target || localEquation ? href : undefined)} definition={preview} wrapReference={children != null || Boolean(text)}>{children ?? visibleLabel}</Term>
}

function courseImageSource(src: string, slug?: string | null) {
  return slug && !src.startsWith('/') && !src.startsWith('http')
    ? `/api/imagen/${slug}/${src.replace(/^\.\//, '')}`
    : src
}

export function FigRef({ section = '', fig = '', href = '', text = '', localFigure }: {
  section?: string; fig?: string; href?: string; text?: string; localFigure?: CourseFigure
}) {
  const contextSlug = useContentSlug()
  const target = equationTarget(href)
  const source = section || target?.slug
  const key = JSON.stringify([section, fig, href])
  const [result, setResult] = useState<{ key: string; figure?: CourseFigure; slug?: string }>()
  useEffect(() => {
    if (!source || localFigure || (!fig && !target)) return
    let active = true
    void publishedEquations(source).then(({ figures, slug }) => {
      const id = target?.id || fig
      const figure = figures.find(item => item.id === id) || figures.find(item => item.id === `fig-${id}`)
      if (active) setResult({ key, figure, slug })
    }).catch(() => { if (active) setResult({ key }) })
    return () => { active = false }
  }, [key, Boolean(localFigure)])
  const current = result?.key === key ? result : undefined
  const figure = localFigure || current?.figure
  const label = text ? <InlineMarkdown>{text}</InlineMarkdown> : `Figura ${figure?.number || fig || target?.id.replace(/^fig-/, '') || ''}`
  const destination = localFigure ? `#${encodeURIComponent(localFigure.id)}`
    : figure && current?.slug ? `/curso/${current.slug}#${encodeURIComponent(figure.id)}` : target ? href : ''
  if (!figure && (!source || current)) return <span className="course-reference-error">{label} <small>(sin resolver)</small></span>
  const preview = figure ? <>
    <img className="course-reference-image" src={courseImageSource(figure.src, localFigure ? contextSlug : current?.slug)} alt={figure.alt} />
    {figure.caption && <MathText>{figure.caption}</MathText>}
  </> : 'Cargando figura…'
  return <Term href={destination || undefined} definition={preview} wrapReference={Boolean(text)} figureReference>{label}</Term>
}

export function Term({ children, definition, href, wrapReference, figureReference = false }: { children: ReactNode; definition: ReactNode; href?: string; wrapReference?: boolean; figureReference?: boolean }) {
  const [open, setOpen] = useState(false)
  const [showDestination, setShowDestination] = useState(false)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const root = useRef<HTMLSpanElement>(null)
  const tooltip = useRef<HTMLSpanElement>(null)
  const touchTrigger = useRef<HTMLButtonElement>(null)
  const destination = useRef<HTMLAnchorElement>(null)
  const hideTimer = useRef<ReturnType<typeof setTimeout>>()
  const descriptionId = useId()
  const show = () => {
    clearTimeout(hideTimer.current)
    if (open) return
    if (href) document.dispatchEvent(new CustomEvent('course-equation-preview-open', { detail: root.current }))
    setPosition(null)
    setOpen(true)
  }
  const contains = (target: Node | null) => root.current?.contains(target) || tooltip.current?.contains(target)
  const hide = () => { hideTimer.current = setTimeout(() => { if (!contains(document.activeElement)) setOpen(false) }, 180) }
  useEffect(() => () => clearTimeout(hideTimer.current), [])
  useEffect(() => {
    if (!href) return
    const closeOther = (event: Event) => {
      if ((event as CustomEvent).detail === root.current) return
      clearTimeout(hideTimer.current)
      setOpen(false)
      setShowDestination(false)
    }
    document.addEventListener('course-equation-preview-open', closeOther)
    return () => document.removeEventListener('course-equation-preview-open', closeOther)
  }, [href])
  useEffect(() => {
    if (open && showDestination && position) destination.current?.focus({ preventScroll: true })
  }, [open, showDestination, Boolean(position)])
  useEffect(() => {
    if (!open) return
    const place = () => {
      if (!root.current || !tooltip.current) return
      const target = root.current.getBoundingClientRect()
      const box = tooltip.current.getBoundingClientRect()
      const left = Math.max(16, Math.min(target.left + target.width / 2 - box.width / 2, window.innerWidth - box.width - 16))
      const below = target.bottom + 8
      const top = below + box.height <= window.innerHeight - 16 ? below : Math.max(16, target.top - box.height - 8)
      setPosition({ left, top })
    }
    const outside = (event: PointerEvent) => { if (!contains(event.target as Node)) { setOpen(false); setShowDestination(false) } }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (showDestination) touchTrigger.current?.focus()
      setOpen(false)
      setShowDestination(false)
    }
    place()
    const observer = new ResizeObserver(place)
    if (tooltip.current) observer.observe(tooltip.current)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { observer.disconnect(); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, definition, showDestination])
  return <span ref={root} className={cn('course-term', href && 'course-equation-reference', wrapReference && 'course-equation-reference-wrap')} onPointerEnter={event => { if (!href || event.pointerType === 'mouse') show() }} onPointerLeave={event => { if (!href || event.pointerType === 'mouse') hide() }} onBlur={event => {
    if (!contains(event.relatedTarget as Node)) { setOpen(false); setShowDestination(false) }
  }}>
    {href ? <>
      <a className="course-reference" href={href} onFocus={show} aria-describedby={open ? descriptionId : undefined}>{children}</a>
      <button ref={touchTrigger} type="button" className="equation-preview-trigger" aria-expanded={open} aria-controls={open ? descriptionId : undefined} onClick={() => {
        if (open) { setOpen(false); setShowDestination(false); return }
        setShowDestination(true)
        show()
      }}>{children}</button>
    </> : <button type="button" className="course-term-trigger" aria-expanded={open} aria-describedby={open ? descriptionId : undefined} onFocus={show} onClick={show}>{children}</button>}
    {open && createPortal(<span ref={tooltip} id={descriptionId} role={showDestination ? 'group' : 'tooltip'} aria-label={showDestination ? (figureReference ? 'Vista previa de la figura' : 'Vista previa de la ecuación') : undefined} className={`course-term-tooltip${href ? ' course-equation-preview' : ''}`} onMouseEnter={show} onMouseLeave={hide} style={{ left: position?.left ?? 0, top: position?.top ?? 0, visibility: position ? 'visible' : 'hidden' }}>
      <MathText>{definition}</MathText>
      {showDestination && <a ref={destination} className="equation-preview-destination" href={href}>{figureReference ? 'Ir a la figura' : 'Ir a la ecuación'}</a>}
    </span>, document.body)}
  </span>
}

export function Example({ children, title, number }: { children: ReactNode; title?: string; number?: number | string }) {
  const displayTitle = number ? `Ejemplo ${number}${title ? `: ${title}` : ''}` : (title || 'Ejemplo resuelto')
  return <section className="my-8 rounded-r-lg border-y border-r border-l-4 border-y-[#e3caca] dark:border-y-[#3a2022] border-r-[#e3caca] dark:border-r-[#3a2022] border-l-[#8f2525] dark:border-l-[#f87171] bg-[#fdfaf9] dark:bg-[#1c1012] p-5 sm:p-6 shadow-sm"><p className="academic-label mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#8f2525] dark:text-[#fca5a5]"><MathText>{displayTitle}</MathText></p><div className="academic-body text-[#604747] dark:text-[#ead4d2]">{children}</div></section>
}

export function Problem({ children, title, number, image, imageAlt, imageCaption, imageNumber, imageWidth = '38%', imagePosition = 'right', imageLayout = 'auto', imageBorder = true }: { children: ReactNode; title?: string; number?: number | string; image?: string; imageAlt?: string; imageCaption?: string; imageNumber?: string; imageWidth?: string; imagePosition?: 'left' | 'right'; imageLayout?: 'auto' | 'wrap' | 'stacked'; imageBorder?: boolean }) {
  const displayTitle = number ? `Problema ${number}${title ? `: ${title}` : ''}` : (title || 'Problema propuesto')
  const parts = Children.toArray(children)
  const isSolution = (child: ReactNode) => isValidElement<{ 'data-course-kind'?: string }>(child) && (child.type === Solution || child.props['data-course-kind'] === 'solution')
  const width = /^(?:\d+(?:\.\d+)?)(?:px|%|rem|em)$/.test(imageWidth) ? imageWidth : '38%'
  const wideImage = width.endsWith('%') && Number.parseFloat(width) >= 50
  const stacked = imageLayout === 'stacked' || (imageLayout === 'auto' && wideImage)
  return <section className="my-8 rounded-lg border-2 border-dashed border-[#d9aaaa] dark:border-[#4d282b] bg-[#fcf7f5] dark:bg-[#1a0e10] p-5 sm:p-6"><p className="academic-label mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#8a6262] dark:text-[#fca5a5]"><MathText>{displayTitle}</MathText></p><div className="problem-content academic-body text-[#604747] dark:text-[#ead4d2]">
    {image ? <>
      <div className={cn('problem-illustrated', `problem-image-${imagePosition}`, stacked ? 'problem-layout-stacked' : 'problem-layout-wrap')} style={{ '--problem-image-width': width } as CSSProperties}>
        <div className="problem-figure min-w-0 [&>figure]:my-0"><Image src={image} alt={imageAlt || title || 'Figura del problema'} caption={imageCaption} number={imageNumber} border={imageBorder} /></div>
        <div className="problem-statement min-w-0">{parts.filter(child => !isSolution(child))}</div>
      </div>
      {parts.filter(isSolution)}
    </> : children}
  </div></section>
}

export function Solution({ children }: { children?: ReactNode }) {
  return (
    <details className="mt-5 group">
      <summary className="min-h-11 content-center cursor-pointer list-none border-t border-[#e3caca] dark:border-[#382022] pt-4 font-semibold text-[#8f2525] dark:text-[#f87171] text-xs uppercase tracking-[0.16em] hover:text-[#4b1719] dark:hover:text-[#fca5a5] transition-colors">
        <span className="inline-flex items-center gap-1.5">
          <svg className="h-3 w-3 transition-transform group-open:rotate-90" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
          Mostrar Solución
        </span>
      </summary>
      <div className="mt-4 pl-4 border-l-2 border-[#e3caca] dark:border-[#382022] academic-body text-[#604747] dark:text-[#ead4d2]">
        {children}
      </div>
    </details>
  )
}

export function Summary({ children, title = 'Resumen' }: { children: ReactNode; title?: string }) {
  return <section className="my-8 rounded-lg border border-[#dec4c1] dark:border-[#422225] bg-[#f9ebe9] dark:bg-[#251214] p-5 sm:p-6"><p className="academic-label mb-3 text-[10px] font-bold uppercase tracking-[0.16em] text-[#7f0303] dark:text-[#f87171]"><MathText>{title}</MathText></p><div className="academic-body text-[#4d3838] dark:text-[#ead4d2]">{children}</div></section>
}

export function Image({ 
  src, 
  alt, 
  caption, 
  number,
  id,
  slug: propSlug,
  size = 'full',
  align = 'center',
  width,
  height,
  border = true,
  variant = 'figure',
}: { 
  src: string; 
  alt: string; 
  caption?: string; 
  number?: string;
  id?: string;
  slug?: string;
  size?: 'small' | 'medium' | 'large' | 'full';
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  height?: string | number;
  border?: boolean;
  variant?: 'figure' | 'table-cell';
}) {
  const [expanded, setExpanded] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [lightboxFit, setLightboxFit] = useState<{ width: number; height: number } | null>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const lightboxCanvas = useRef<HTMLDivElement>(null)
  const lightboxImage = useRef<HTMLImageElement>(null)
  useModalFocus(expanded, dialog, () => setExpanded(false))
  useEffect(() => {
    if (!expanded) {
      setZoom(1)
      setLightboxFit(null)
    }
  }, [expanded])
  useEffect(() => {
    if (!expanded) return
    const canvas = lightboxCanvas.current
    if (!canvas) return
    const fitImage = () => {
      const image = lightboxImage.current
      if (!image?.naturalWidth || !image.naturalHeight) return
      const styles = getComputedStyle(canvas)
      const horizontalPadding = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight)
      const verticalPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom)
      const availableWidth = Math.max(1, canvas.clientWidth - horizontalPadding)
      const availableHeight = Math.max(1, canvas.clientHeight - verticalPadding)
      const scale = Math.min(availableWidth / image.naturalWidth, availableHeight / image.naturalHeight)
      setLightboxFit({ width: image.naturalWidth * scale, height: image.naturalHeight * scale })
    }
    const observer = new ResizeObserver(fitImage)
    observer.observe(canvas)
    fitImage()
    return () => observer.disconnect()
  }, [expanded])
  const contextSlug = useContentSlug()
  const slug = propSlug || contextSlug
  const anchor = figureAnchor(id, number)
  const resolvedSrc = courseImageSource(src, slug)

  if (variant === 'table-cell') {
    const length = (value?: string | number) => {
      if (typeof value === 'number') return value > 0 ? `${value}px` : undefined
      const clean = value?.trim() || ''
      return /^\d+(?:\.\d+)?(?:px|%|rem|em)$/.test(clean) ? clean : /^\d+(?:\.\d+)?$/.test(clean) ? `${clean}px` : undefined
    }
    return <span className="course-table-image" style={{ width: length(width) || '240px' }}>
      <img src={resolvedSrc} alt={alt} loading="lazy" decoding="async" style={{ maxHeight: length(height) || '160px' }} />
      {caption && <span className="course-table-image-caption"><MathText>{caption}</MathText></span>}
    </span>
  }

  const sizeClasses = {
    small: 'max-w-sm',
    medium: 'max-w-2xl',
    large: 'max-w-4xl',
    full: 'w-full',
  }

  const alignClasses = {
    left: 'mr-auto',
    center: 'mx-auto',
    right: 'ml-auto',
  }

  const maxWidthStyle: React.CSSProperties = {
    ...(width ? { maxWidth: typeof width === 'number' ? `${width}px` : width } : {}),
  }
  const imgStyle: React.CSSProperties = {
    ...(height ? { maxHeight: typeof height === 'number' ? `${height}px` : height, objectFit: 'contain' as const } : {}),
  }

  return (
    <figure
      id={anchor}
      className={cn("course-figure my-8 w-full", alignClasses[align], !width && sizeClasses[size])}
      style={maxWidthStyle}
    >
      <button ref={trigger} type="button" className="course-figure-trigger group relative block w-full rounded-lg text-left" onClick={() => setExpanded(true)} aria-label={`Ampliar imagen: ${alt}`}>
        <img
          src={resolvedSrc}
          alt={alt}
          className={cn('h-auto w-full rounded-lg', border && 'border border-[#e5cfcd]')}
          style={imgStyle}
          loading="lazy"
        />
        <span className="course-figure-zoom-hint" aria-hidden="true"><ZoomIn className="size-4" />Ampliar</span>
      </button>
      {(caption || number) && <figcaption className="course-figure-caption">{number && <><a className="course-reference" href={`#${anchor}`}>Figura {number}</a>{caption ? '. ' : ''}</>}<MathText>{caption}</MathText></figcaption>}
      {expanded && createPortal(<div className="course-lightbox" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setExpanded(false) }}>
        <div ref={dialog} role="dialog" aria-modal="true" aria-label={`Vista ampliada: ${alt}`} tabIndex={-1} className="course-lightbox-dialog">
          <div className="course-lightbox-toolbar font-sans">
            <p className="min-w-0 flex-1 truncate text-sm font-semibold"><MathText>{caption || alt}</MathText></p>
            <output className="text-xs tabular-nums" aria-live="polite">{Math.round(zoom * 100)} %</output>
            <button type="button" onClick={() => setZoom(value => Math.max(.75, value - .25))} disabled={zoom <= .75} aria-label="Alejar imagen" title="Alejar"><ZoomOut className="size-4" /></button>
            <button type="button" onClick={() => setZoom(1)} disabled={zoom === 1} aria-label="Restablecer zoom" title="Restablecer zoom"><RotateCcw className="size-4" /></button>
            <button type="button" onClick={() => setZoom(value => Math.min(3, value + .25))} disabled={zoom >= 3} aria-label="Acercar imagen" title="Acercar"><ZoomIn className="size-4" /></button>
            <button type="button" onClick={() => setExpanded(false)} aria-label="Cerrar imagen ampliada" title="Cerrar"><X className="size-4" /></button>
          </div>
          <div ref={lightboxCanvas} className="course-lightbox-canvas" data-zoomed={zoom > 1 ? 'true' : 'false'}>
            <div className="course-lightbox-media" style={lightboxFit ? { width: lightboxFit.width * zoom, height: lightboxFit.height * zoom } : undefined}>
              <img ref={lightboxImage} src={resolvedSrc} alt={alt} decoding="async" onLoad={() => {
                const canvas = lightboxCanvas.current
                const image = lightboxImage.current
                if (!canvas || !image?.naturalWidth || !image.naturalHeight) return
                const styles = getComputedStyle(canvas)
                const availableWidth = Math.max(1, canvas.clientWidth - Number.parseFloat(styles.paddingLeft) - Number.parseFloat(styles.paddingRight))
                const availableHeight = Math.max(1, canvas.clientHeight - Number.parseFloat(styles.paddingTop) - Number.parseFloat(styles.paddingBottom))
                const scale = Math.min(availableWidth / image.naturalWidth, availableHeight / image.naturalHeight)
                setLightboxFit({ width: image.naturalWidth * scale, height: image.naturalHeight * scale })
              }} />
            </div>
          </div>
        </div>
      </div>, document.body)}
    </figure>
  )
}

export function ImageGrid({ children, columns = 2 }: { children: ReactNode; columns?: 2 | 3 | 4 }) {
  const gridClasses = {
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3',
    4: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4',
  }
  
  return (
    <div className={cn("my-8 grid gap-4 sm:gap-6 items-start [&>figure]:my-0", gridClasses[columns] || gridClasses[2])}>
      {children}
    </div>
  )
}

export interface TableProps {
  children: ReactNode;
  title?: string;
  caption?: string;
  /** Alignment for cell content: 'left', 'center', or 'right'. Default is 'center'. */
  align?: 'left' | 'center' | 'right';
  /** Optional widths for each column, e.g., ['100px', '2fr', 150]. */
  columnWidths?: (string | number)[];
}

export const Table: FC<TableProps> = ({ children, title, caption, align = 'center', columnWidths }) => {
  const displayTitle = title || caption;
  // Build CSS variable style for column widths
  const widthStyle: CSSProperties = {};
  if (columnWidths) {
    columnWidths.forEach((w, i) => {
      const value = typeof w === 'number' ? `${w}px` : w;
      // CSS variable --col-width-0, --col-width-1, ...
      // @ts-ignore
      widthStyle[`--col-width-${i}`] = value;
    });
  }
  return (
    <div className="my-7">
      {displayTitle && (
        <p className="course-table-title mb-2 font-bold text-[#7f0303] dark:text-[#fca5a5]">
          <MathText>{displayTitle}</MathText>
        </p>
      )}
      <div style={{ ...widthStyle, textAlign: align }}>
        {children}
      </div>
    </div>
  );
};

export const mdxComponents = { Definition, Formula, EqRef, FigRef, Term, Example, Problem, Solution, Summary, Image, ImageGrid, Table };

export default mdxComponents;
