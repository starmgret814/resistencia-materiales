import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { chapters as defaultChapters, activeChapters, isChapterList, orderedSections, type Chapter } from '@/lib/course-data';
import { countCourseProblems } from '@/lib/course-headings';
import { matchesPreviousChapterOneRevision } from '@/lib/chapter-one-revision';
import { loadProjectMarkdown } from '@/lib/project-markdown';

export async function getLiveChapters(): Promise<Chapter[]> {
  try {
    const snap = await getDoc(doc(db, 'course', 'chapters'));
    if (snap.exists() && isChapterList(snap.data().list)) {
      return activeChapters(snap.data().list);
    }
  } catch (err) {
    console.warn('No se pudo cargar el temario desde Firestore, usando respaldo estático:', err);
  }
  return activeChapters(defaultChapters);
}

export interface ApprovedSubtopicContent {
  title: string;
  chapterId: string;
  slug: string;
  contentMarkdown: string;
  updatedAt?: string;
  authorEmail?: string;
}

/** Shared by public rendering and review, including the existing legacy-source bridge. */
export async function effectiveCourseMarkdown(chapterNumber: string, cleanSlug: string, text: string): Promise<string> {
  let contentMarkdown = text;
  if (await matchesPreviousChapterOneRevision(chapterNumber, cleanSlug, text)) {
    try { contentMarkdown = await loadProjectMarkdown(chapterNumber, cleanSlug) || text; }
    catch { /* Keep the published content if the project source is unavailable. */ }
  }
  return contentMarkdown;
}

export async function approvedSubtopicFromData(data: Record<string, any>, chapterNumber: string, cleanSlug: string): Promise<ApprovedSubtopicContent | null> {
  const publishedText = data.publishedContent || (data.status === 'approved' ? data.contentMarkdown : null);
  if (!publishedText) return null;
  const contentMarkdown = await effectiveCourseMarkdown(chapterNumber, cleanSlug, publishedText);
  return {
    title: data.publishedTitle || data.title,
    chapterId: data.chapterId,
    slug: data.slug,
    contentMarkdown,
    updatedAt: data.publishedAt || data.updatedAt,
    authorEmail: data.publishedBy || data.authorEmail,
  };
}

export async function getApprovedSubtopic(chapterNumber: string, slug: string, strict = false, latest = false): Promise<ApprovedSubtopicContent | null> {
  try {
    const cleanSlug = slug.includes('/') ? slug.split('/').pop()! : slug;
    const docId = `${chapterNumber}_${cleanSlug}`;
    
    // 1. Consultar en drafts (donde reside el contenido aprobado / publicado con permisos ya otorgados)
    const snap = await getDoc(doc(db, 'drafts', docId));
    if (snap.exists()) {
      const data = snap.data();
      if (latest) {
        const draftUpdated = data.updatedAt || data.publishedAt || '';
        const publishedUpdated = data.publishedAt || '';
        const useDraft = !data.publishedContent || (draftUpdated && publishedUpdated && draftUpdated > publishedUpdated) || !data.publishedContent;
        if (useDraft && data.contentMarkdown) {
          const contentMarkdown = await effectiveCourseMarkdown(chapterNumber, cleanSlug, data.contentMarkdown);
          return {
            title: data.title,
            chapterId: data.chapterId,
            slug: data.slug,
            contentMarkdown,
            updatedAt: data.updatedAt || data.publishedAt,
            authorEmail: data.authorEmail,
          };
        }
      }
      return await approvedSubtopicFromData(data, chapterNumber, cleanSlug);
    }
  } catch (err) {
    if (strict) throw err;
    console.warn(`No se pudo cargar contenido publicado de Firestore para ${chapterNumber}_${slug}:`, err);
  }
  return null;
}

/** Count only published problems in earlier sections of this chapter. */
export async function getChapterProblemOffset(chapter: Chapter, slug: string): Promise<number> {
  const sections = orderedSections(chapter);
  const index = sections.findIndex(section => section.slug === slug || section.id === slug || section.slug?.split('/').pop() === slug);
  if (index < 0) throw new Error('Sección no encontrada');
  const counts = await Promise.all(sections.slice(0, index).map(async section => {
    const content = await getApprovedSubtopic(chapter.number, section.slug || section.id, true);
    return content ? countCourseProblems(content.contentMarkdown) : 0;
  }));
  return counts.reduce((total, count) => total + count, 0);
}
