import type { Chapter } from './course-data'
import { visit } from 'unist-util-visit'

/** Shared by Formula and the published equation index. */
export function equationAnchor(id?: string, number?: string) {
  return id || (number && !/^(?:true|false|auto)$/i.test(number) ? `eq-${number}` : undefined)
}

export interface CourseEquation {
  id: string
  number: string
  legacyNumber?: string
  latex: string
  label: string
}

/** Read equations from the normalized Markdown tree, excluding ambiguous anchors. */
export function indexCourseEquations(tree: unknown, section?: string, applyNumbers = false) {
  const equations = new Map<string, CourseEquation>()
  const seen = new Set<string>()
  let ordinal = 0
  visit(tree as never, 'containerDirective', (node: any) => {
    if (node.name !== 'formula') return
    const setting = String(node.attributes?.number || '').trim()
    const numbered = Boolean(setting && setting.toLowerCase() !== 'false')
    const previousNumber = numbered && !/^(?:true|auto)$/i.test(setting) ? setting : ''
    const legacyNumber = node.attributes?.legacyNumber || previousNumber
    const number = numbered && section && /^\d+\.\d+$/.test(section) ? `${section}.${++ordinal}` : previousNumber
    const id = equationAnchor(node.attributes?.id, legacyNumber || number)
    if (applyNumbers) node.attributes = { ...node.attributes, id, number }
    if (!id) return
    if (seen.has(id)) { equations.delete(id); return }
    seen.add(id)
    const math: string[] = []
    visit(node, 'math', (child: any) => { math.push(child.value) })
    if (math.length) equations.set(id, { id, number, ...(legacyNumber && number !== legacyNumber ? { legacyNumber } : {}), latex: math.join('\n'), label: node.attributes?.title || '' })
  })
  return equations
}

export function localEquationId(href: string) {
  if (!/^#[^\s#]+$/.test(href)) return undefined
  try { return decodeURIComponent(href.slice(1)) }
  catch { return undefined }
}

/** Prefer the actual anchor, then allow a unique displayed number as a shortcut. */
export function findCourseEquation(equations: Map<string, CourseEquation>, reference: string) {
  if (!reference) return undefined
  const byId = equations.get(reference) || equations.get(`eq-${reference}`)
  if (byId) return byId
  const number = reference.replace(/^eq-/, '')
  const legacy = [...equations.values()].filter(equation => equation.legacyNumber === number)
  if (legacy.length) return legacy.length === 1 ? legacy[0] : undefined
  const matches = [...equations.values()].filter(equation => equation.number === number)
  return matches.length === 1 ? matches[0] : undefined
}

export interface CourseFigure { id: string; number: string; src: string; alt: string; caption: string }

export function figureAnchor(id?: string, number?: string) {
  return id || (number ? `fig-${number}` : undefined)
}

export function indexCourseFigures(tree: unknown) {
  const figures = new Map<string, CourseFigure>()
  const seen = new Set<string>()
  visit(tree as never, ['containerDirective', 'leafDirective'], (node: any) => {
    const attrs = node.attributes
    if (!attrs || !['image', 'imagetext', 'problem'].includes(node.name)) return
    const isImage = node.name !== 'problem'
    const number = (isImage ? attrs.number : attrs.imageNumber) || ''
    const id = figureAnchor(isImage ? attrs.id : undefined, number)
    const src = isImage ? attrs.src : attrs.image
    if (!id || !src) return
    if (seen.has(id)) { figures.delete(id); return }
    seen.add(id)
    figures.set(id, { id, number, src, alt: (isImage ? attrs.alt : attrs.imageAlt) || 'Figura del curso', caption: (isImage ? attrs.caption : attrs.imageCaption) || '' })
  })
  return figures
}

/** Resolve author-facing section numbers or titles without exposing historic storage slugs. */
export function resolveEquationSection(value: string, chapters: Chapter[]) {
  const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^\d+(?:\.\d+)*[.\s]+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const sections = chapters.filter(chapter => !chapter.archived).flatMap(chapter => chapter.sections.map((section, index) => ({
    slug: section.slug, chapterNumber: chapter.number, sectionNumber: `${Number(chapter.number)}.${index + 1}`, title: section.title,
  }))).filter(section => section.slug)
  const matches = sections.filter(section => section.slug === value || section.sectionNumber === value || normalize(section.title) === normalize(value))
  return matches.length === 1 ? matches[0] : null
}

export function equationTarget(href: string) {
  const match = href.match(/^\/curso\/([a-z0-9_/-]+)#([^\s#]+)$/i)
  if (!match || match[1].split('/').some(part => !part || part === '.' || part === '..')) return null
  try { return { slug: match[1], id: decodeURIComponent(match[2]), path: `/curso/${match[1]}` } }
  catch { return null }
}

