import { createMarkdownProcessor } from '@astrojs/markdown-remark'
import remarkDirective from 'remark-directive'
import remarkMath from 'remark-math'
import { normalizeLegacyMdx } from './course-markdown'
import { indexCourseEquations, indexCourseFigures, type CourseEquation, type CourseFigure } from './equation-anchor'

/** Index the same normalized Formula directives and math nodes as ContentRenderer. */
export async function getCourseReferences(markdown: string, section?: string) {
  let equations: CourseEquation[] = []
  let figures: CourseFigure[] = []
  function indexEquations() {
    return (tree: unknown) => {
      equations = [...indexCourseEquations(tree, section).values()]
      figures = [...indexCourseFigures(tree).values()]
    }
  }
  const processor = await createMarkdownProcessor({ syntaxHighlight: false, remarkPlugins: [remarkMath, remarkDirective, indexEquations] })
  await processor.render(normalizeLegacyMdx(markdown))
  return { equations, figures }
}

export async function getCourseEquations(markdown: string, section?: string) {
  return (await getCourseReferences(markdown, section)).equations
}
