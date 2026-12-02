import type { APIRoute } from 'astro'
import { resolveEquationSection } from '@/lib/equation-anchor'
import { getApprovedSubtopic, getLiveChapters } from '@/lib/course-service'
import { getCourseReferences } from '@/lib/course-equations'

export const GET: APIRoute = async ({ url }) => {
  const slug = url.searchParams.get('section') || ''
  if (!slug.trim() || slug.length > 250 || /[\u0000-\u001f\\]/.test(slug) || /^[a-z]+:\/\//i.test(slug)) return Response.json({ error: 'Sección inválida.' }, { status: 400 })
  try {
    const section = resolveEquationSection(slug.trim(), await getLiveChapters())
    if (!section?.slug) return Response.json({ error: 'Sección no disponible o ambigua.' }, { status: 404 })
    const content = await getApprovedSubtopic(section.chapterNumber, section.slug!, true, true);
    if (!content) return Response.json({ error: 'Contenido no publicado.' }, { status: 404 })
    return Response.json({ ...await getCourseReferences(content.contentMarkdown, section.sectionNumber), slug: section.slug }, { headers: { 'Cache-Control': 'no-cache' } })
  } catch {
    return Response.json({ error: 'No se pudieron consultar las ecuaciones.' }, { status: 503 })
  }
}
