import { orderedSections, type Chapter } from './course-data'

export function editorSections(chapters: Chapter[]) {
  return chapters.filter(chapter => !chapter.archived).flatMap(chapter => orderedSections(chapter).filter(section => section.slug).map(section => ({
    chapter: chapter.number,
    chapterTitle: chapter.title,
    number: section.id,
    title: section.title,
    groupId: section.groupId,
    groupTitle: chapter.groups?.find(group => group.id === section.groupId)?.title,
    slug: section.slug!.split('/').at(-1)!,
    fullSlug: section.slug!,
    href: `/workspace-mc361/content/chapters/${encodeURIComponent(chapter.number)}/edit?slug=${encodeURIComponent(section.slug!.split('/').at(-1)!)}`,
  })))
}

export function searchEditorSections<T extends { chapter: string; chapterTitle: string; number: string; title: string; groupTitle?: string }>(sections: T[], query: string) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
  return sections.filter(section => terms.every(term => normalize(`${section.chapter} ${section.chapterTitle} ${section.groupTitle || ''} ${section.number} ${section.title}`).includes(term)))
}
