import { db } from '@/lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import { chapters as defaultChapters, activeChapters, appendBeamPreview, isChapterList, orderedSections, type Chapter } from '@/lib/course-data';
import { countCourseProblems } from '@/lib/course-headings';
import { matchesPreviousChapterOneRevision } from '@/lib/chapter-one-revision';
import { loadProjectMarkdown } from '@/lib/project-markdown';

const LIVE_CHAPTERS_TTL = 30_000;
const APPROVED_SUBTOPIC_TTL = 30_000;
const PROBLEM_OFFSET_TTL = 30_000;
let liveChaptersCache: { expiresAt: number; value: Promise<Chapter[]> } | undefined;
const approvedSubtopicCache = new Map<string, { expiresAt: number; value: Promise<ApprovedSubtopicContent | null> }>();
const problemOffsetCache = new Map<string, { expiresAt: number; value: Promise<number> }>();

function memoized<T>(cache: Map<string, { expiresAt: number; value: Promise<T> }>, key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const existing = cache.get(key);
  if (existing && existing.expiresAt > Date.now()) return existing.value;
  const entry = { expiresAt: Date.now() + ttl, value: load() };
  cache.set(key, entry);
  entry.value.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
  return entry.value;
}

export function getLiveChapters(): Promise<Chapter[]> {
  if (liveChaptersCache && liveChaptersCache.expiresAt > Date.now()) return liveChaptersCache.value;
  const entry = { expiresAt: Date.now() + LIVE_CHAPTERS_TTL, value: loadLiveChapters() };
  liveChaptersCache = entry;
  entry.value.catch(() => { if (liveChaptersCache === entry) liveChaptersCache = undefined; });
  return entry.value;
}

async function loadLiveChapters(): Promise<Chapter[]> {
  try {
    const snap = await getDoc(doc(db, 'course', 'chapters'));
    if (snap.exists() && isChapterList(snap.data().list)) {
      const catalog = activeChapters(snap.data().list);
      return import.meta.env?.DEV ? appendBeamPreview(catalog) : catalog;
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

async function loadApprovedSubtopic(chapterNumber: string, slug: string, strict = false, latest = false): Promise<ApprovedSubtopicContent | null> {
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

export function getApprovedSubtopic(chapterNumber: string, slug: string, strict = false, latest = false): Promise<ApprovedSubtopicContent | null> {
  // Draft and strict reads always hit Firestore so private editor data and errors stay fresh.
  if (latest || strict) return loadApprovedSubtopic(chapterNumber, slug, strict, latest);
  const cleanSlug = slug.includes('/') ? slug.split('/').pop()! : slug;
  const key = `${chapterNumber}_${cleanSlug}`;
  return memoized(approvedSubtopicCache, key, APPROVED_SUBTOPIC_TTL, async () => {
    const value = await loadApprovedSubtopic(chapterNumber, slug, false, false);
    if (!value) approvedSubtopicCache.delete(key);
    return value;
  });
}

/** Count only published problems in earlier sections of this chapter. */
async function loadChapterProblemOffset(chapter: Chapter, slug: string): Promise<number> {
  const sections = orderedSections(chapter);
  const index = sections.findIndex(section => section.slug === slug || section.id === slug || section.slug?.split('/').pop() === slug);
  if (index < 0) throw new Error('Sección no encontrada');
  const counts = await Promise.all(sections.slice(0, index).map(async section => {
    const content = await getApprovedSubtopic(chapter.number, section.slug || section.id, true);
    return content ? countCourseProblems(content.contentMarkdown) : 0;
  }));
  return counts.reduce((total, count) => total + count, 0);
}

export function getChapterProblemOffset(chapter: Chapter, slug: string): Promise<number> {
  return memoized(problemOffsetCache, `${chapter.number}:${slug}`, PROBLEM_OFFSET_TTL, () => loadChapterProblemOffset(chapter, slug));
}
