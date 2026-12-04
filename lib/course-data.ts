/**
 * Course structure metadata.
 *
 * Firestore's course/chapters document is the editable course catalog.
 * The bundled JSON is only the initial seed and an offline fallback.
 * Creating or renaming chapters in the dashboard never requires editing it.
 */

export interface Section {
  /** Short numeric or alphanumeric id, e.g. "2.1" */
  id: string
  /** Human-readable title shown in the sidebar */
  title: string
  /**
   * Slug path relative to `src/content/resistencia/`.
   * Example: "02-esfuerzo-deformacion/esfuerzo-normal"
   * When `null` the section is listed but marked as "coming soon".
   */
  slug: string | null
  /** Optional organizational group. It never participates in numbering or URLs. */
  groupId?: string
}

export interface SectionGroup {
  /** Stable identifier independent of the visible title and order. */
  id: string
  /** Human-readable heading shown above its sections. */
  title: string
}

export interface Chapter {
  /** Persistent chapter identifier, e.g. "01"; independent of its display position. */
  number: string
  /** Chapter title */
  title: string
  /** Ordered list of sections inside this chapter */
  sections: Section[]
  /** Optional ordered thematic groups. Ungrouped sections remain valid. */
  groups?: SectionGroup[]
  /** Hidden from the public course while its content remains recoverable. */
  archived?: boolean
}

/** Reject malformed browser caches or remote data before rendering chapter cards. */
export function isChapterList(value: unknown): value is Chapter[] {
  return Array.isArray(value) && value.every(chapter => {
    if (!chapter || typeof chapter.number !== 'string' || typeof chapter.title !== 'string' || (chapter.archived !== undefined && typeof chapter.archived !== 'boolean')) return false
    if (chapter.groups !== undefined && (!Array.isArray(chapter.groups) || !chapter.groups.every((group: SectionGroup) => group && typeof group.id === 'string' && typeof group.title === 'string'))) return false
    const groupIds = new Set((chapter.groups || []).map((group: SectionGroup) => group.id))
    return Array.isArray(chapter.sections) && chapter.sections.every((section: Section) => section && typeof section.id === 'string' && typeof section.title === 'string' && (section.slug === null || typeof section.slug === 'string') && (section.groupId === undefined || typeof section.groupId === 'string' && groupIds.has(section.groupId)))
  })
}

export function activeChapters(value: Chapter[]) { return value.filter(chapter => !chapter.archived) }

export function groupedSections(chapter: Chapter) {
  const groups = (chapter.groups || []).map(group => ({ ...group, sections: chapter.sections.filter(section => section.groupId === group.id) }))
  const ungrouped = chapter.sections.filter(section => !section.groupId || !(chapter.groups || []).some(group => group.id === section.groupId))
  return { groups, ungrouped }
}

/** Presentation order: configured groups first, then sections without a group. */
export function orderedSections(chapter: Chapter) {
  const { groups, ungrouped } = groupedSections(chapter)
  return [...groups.flatMap(group => group.sections), ...ungrouped]
}

import chaptersData from './chapters.json';

export const chapters: Chapter[] = chaptersData as Chapter[];

export const beamChapterId = '08'
export const beamSectionSlug = 'calculadora-de-vigas-en-flexion-asimetrica'
export const beamSectionPath = `08-flexion-asimetrica/${beamSectionSlug}`

/** Surface the bundled lesson alongside a saved catalog during local development. */
export function appendBeamPreview(catalog: Chapter[]): Chapter[] {
  const chapter = catalog.find(item => item.number === beamChapterId && !item.archived)
  if (!chapter || chapter.sections.some(section => section.slug?.split('/').pop() === beamSectionSlug)) return catalog
  const section = chapters.find(item => item.number === beamChapterId)?.sections.find(item => item.slug === beamSectionPath)
  if (!section) return catalog
  let position = chapter.sections.length + 1
  while (chapter.sections.some(item => item.id === `8.${position}`)) position++
  return catalog.map(item => item === chapter
    ? { ...item, sections: [...item.sections, { ...section, id: `8.${position}` }] }
    : item)
}

/**
 * Given a slug like "02-esfuerzo-deformacion/esfuerzo-normal",
 * find the section metadata and its neighbours for prev/next navigation.
 */
export function findSectionBySlug(slug: string, catalog: Chapter[] = chapters) {
  const sections = activeChapters(catalog).flatMap(chapter =>
    orderedSections(chapter).map(section => ({ ...section, chapterNumber: chapter.number, chapterTitle: chapter.title }))
  )
  const index = sections.findIndex(section => section.slug === slug || section.id === slug || section.slug?.split('/').pop() === slug)
  if (index === -1) return null
  return {
    section: sections[index],
    previous: sections.slice(0, index).reverse().find(section => section.slug) || null,
    next: sections.slice(index + 1).find(section => section.slug) || null,
  }
}
