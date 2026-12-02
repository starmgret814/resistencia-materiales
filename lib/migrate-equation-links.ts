import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkDirective from 'remark-directive'
import { visit } from 'unist-util-visit'
import type { Chapter } from './course-data'
import { equationTarget, findCourseEquation, indexCourseEquations, localEquationId } from './equation-anchor'
import { normalizeLegacyMdx } from './course-markdown'

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(remarkDirective)

export function createEquationId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8))
  return 'eq-f-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Update course citations and formulas using source offsets, keeping the surrounding prose intact. */
export function migrateEquationLinks(source: string, catalog: Chapter[], currentSection?: string) {
  if (!/#(?:eq|fig)-|<EqRef\b|<Formula\b|:{2,}formula\b/i.test(source)) return { markdown: source, count: 0 }
  const sections = new Map<string, string>()
  for (const chapter of catalog) {
    if (chapter.archived) continue
    chapter.sections.forEach((section, index) => {
      if (section.slug) sections.set(section.slug, `${Number(chapter.number)}.${index + 1}`)
    })
  }
  let local: ReturnType<typeof indexCourseEquations> | undefined
  const sectionNumbers = new Set(sections.values())
  const sectionForLocalReference = (key: string) => {
    if (!currentSection) return undefined
    local ??= indexCourseEquations(parser.parse(normalizeLegacyMdx(source)))
    if (findCourseEquation(local, key)) return currentSection
    // Older content sometimes used local fragments to cite the preceding section.
    const prefix = key.match(/^(\d+\.\d+)\.\d+$/)?.[1]
    return prefix && sectionNumbers.has(prefix) ? prefix : currentSection
  }
  const edits: { start: number; end: number; replacement: string }[] = []
  const formulas: { attributes: string; start: number }[] = []
  const addEdit = (start: number, end: number, url: string, label: string) => {
    const target = equationTarget(url)
    const id = target?.id || localEquationId(url)
    if (!id || !/^(?:eq|fig)-[\w.-]+$/.test(id)) return
    const isFigure = id.startsWith('fig-')
    const key = id.replace(/^(?:eq|fig)-/, '')
    const section = target ? sections.get(target.slug) : isFigure ? currentSection : sectionForLocalReference(key)
    let attributes = `${isFigure ? 'fig' : 'eq'}="${key}"`
    if (section) attributes = `section="${section}" ${attributes}`
    else if (target) attributes = `href="${url}"`
    if (!isFigure && label === `(${key})`) attributes += ' format="number"'
    else if (label !== (isFigure ? `Figura ${key}` : `ecuación (${key})`)) attributes += ` text="${label.replace(/"/g, '&quot;')}"`
    edits.push({ start, end, replacement: `<${isFigure ? 'FigRef' : 'EqRef'} ${attributes} />` })
  }

  // Markdown treats an entire MDX block as raw HTML until the first blank
  // line. Mask only its component tags, at the same offsets, to parse the prose.
  const rawBlocks: { start: number; end: number }[] = []
  const blockTags = /<\/?(?:Definition|Note|Example|Problem|Summary|Solution|Quiz|Table|TableGrid|ImageGrid)\b(?:"[^"]*"|'[^']*'|[^'">])*?>/gi
  visit(parser.parse(source), 'html', node => {
    if (!/^<\/?(?:Definition|Note|Example|Problem|Summary|Solution|Quiz|Table|TableGrid|ImageGrid)\b/i.test(node.value)) return
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start !== undefined && end !== undefined) rawBlocks.push({ start, end })
  })
  let parsingSource = source
  for (const { start, end } of rawBlocks.reverse()) {
    const masked = source.slice(start, end).replace(blockTags, tag => tag.replace(/[^\r\n]/g, ' ').replace(/^ /, '.'))
    parsingSource = parsingSource.slice(0, start) + masked + parsingSource.slice(end)
  }
  const tree = parser.parse(parsingSource)
  visit(tree, 'html', node => {
    const start = node.position?.start.offset
    if (start === undefined || node.value.startsWith('<!--')) return
    for (const match of node.value.matchAll(/<Formula\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
      formulas.push({ attributes: match[1], start: start + match.index + '<Formula'.length })
    }
    for (const match of node.value.matchAll(/<EqRef\b((?:"[^"]*"|'[^']*'|[^'">])*?)\/>/gi)) {
      const attributes = match[1]
      if (/(?:^|\s)section\s*=/.test(attributes)) continue
      const eq = attributes.match(/(?:^|\s)eq\s*=\s*(?:"([\w.-]+)"|'([\w.-]+)')/)
      const href = attributes.match(/\s+href\s*=\s*(?:"([^"]+)"|'([^']+)')/)
      if (href) {
        const target = equationTarget(href[1] || href[2])
        const section = target && sections.get(target.slug)
        if (eq || !target || !section || !/^eq-[\w.-]+$/.test(target.id)) continue
        const offset = start + match.index + '<EqRef'.length + (href.index ?? 0)
        edits.push({ start: offset, end: offset + href[0].length, replacement: ` section="${section}" eq="${target.id.slice(3)}"` })
        continue
      }
      const section = eq && sectionForLocalReference((eq[1] || eq[2]).replace(/^eq-/, ''))
      if (!section) continue
      const offset = start + match.index + '<EqRef'.length
      edits.push({ start: offset, end: offset, replacement: ` section="${section}"` })
    }
  })
  visit(tree, 'containerDirective', node => {
    const start = node.position?.start.offset
    if (node.name !== 'formula' || start === undefined) return
    const header = /^:+formula\{([^\r\n]*)\}/.exec(source.slice(start, node.position?.end.offset))
    if (header) formulas.push({ attributes: header[1], start: start + header[0].indexOf('{') + 1 })
  })
  if (currentSection) {
    const numbered = formulas.sort((first, second) => first.start - second.start).map(formula => {
      const setting = /(^|\s)number\s*=\s*(?:"([\d.]+|auto|true)"|'([\d.]+|auto|true)'|\{\s*([\d.]+|true)\s*\})/i.exec(formula.attributes)
      const idAttribute = /(^|\s)id\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/.exec(formula.attributes)
      const id = idAttribute && (idAttribute[2] || idAttribute[3] || idAttribute[4])
      const previous = setting && (setting[2] || setting[3] || setting[4])
      const legacyNumber = previous && /^\d+(?:\.\d+)*$/.test(previous) ? previous : ''
      return { ...formula, setting, idAttribute, id, legacyNumber }
    })
    const reserved = new Set(numbered.flatMap(({ id, legacyNumber }) => id ? [id] : legacyNumber ? ['eq-' + legacyNumber] : []))
    let ordinal = 0
    for (const { attributes, start, setting, idAttribute, id, legacyNumber } of numbered) {
      if (!setting) continue
      ordinal++
      let anchor = id
      if (!anchor) {
        const positional = `eq-${currentSection}.${ordinal}`
        anchor = legacyNumber ? 'eq-' + legacyNumber : reserved.has(positional) ? createEquationId() : positional
        reserved.add(anchor)
        if (idAttribute) {
          const offset = start + idAttribute.index
          edits.push({ start: offset, end: offset + idAttribute[0].length, replacement: idAttribute[1] + 'id="' + anchor + '"' })
        }
      }
      let replacement = setting[1] + 'number="true"'
      if (!idAttribute) replacement += ' id="' + anchor + '"'
      if (legacyNumber && anchor !== 'eq-' + legacyNumber && !/(?:^|\s)legacyNumber\s*=/.test(attributes)) {
        replacement += ' legacyNumber="' + legacyNumber + '"'
      }
      if (replacement === setting[0]) continue
      const offset = start + setting.index
      edits.push({ start: offset, end: offset + setting[0].length, replacement })
    }
  }
  visit(tree, 'link', (node) => {
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined || node.title || node.children.some(child => child.type === 'image')) return
    const match = source.slice(start, end).match(/^\[([^\r\n]+)\]\([^\r\n]+\)$/)
    if (match) addEdit(start, end, node.url, match[1])
  })
  visit(tree, 'text', (node, _index, parent) => {
    if (parent?.type === 'link' || parent?.type === 'linkReference') return
    const start = node.position?.start.offset
    const end = node.position?.end.offset
    if (start === undefined || end === undefined) return
    const escaped = /\[([^\]\r\n]+)\]\\\(((?:\/curso\/[a-z0-9_/-]+)?#(?:eq|fig)-[\w.-]+)\\?\)/gi
    for (const match of source.slice(start, end).matchAll(escaped)) {
      addEdit(start + match.index, start + match.index + match[0].length, match[2], match[1])
    }
  })
  let markdown = source
  for (const { start, end, replacement } of edits.sort((first, second) => second.start - first.start)) {
    markdown = markdown.slice(0, start) + replacement + markdown.slice(end)
  }
  return { markdown, count: edits.length }
}
