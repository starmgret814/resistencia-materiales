import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import * as icons from 'lucide-react'

const exports = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/editor-navigation.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { exports })
const catalog = [
  { number: '01', title: 'Esfuerzo y deformación', sections: [{ id: '1.1', title: 'Introducción', slug: '01-esfuerzo/introduccion' }, { id: '1.2', title: 'Próximamente', slug: null }] },
  { number: '02', title: 'Torsión', sections: [{ id: '2.1', title: 'Ángulo de giro', slug: '02-torsion/angulo-de-giro' }, { id: '2.2', title: 'Sección circular', slug: '02-torsion/seccion especial' }] },
  { number: '03', title: 'Archivado', archived: true, sections: [{ id: '3.1', title: 'Oculto', slug: '03-archivo/oculto' }] },
]
const sections = exports.editorSections(catalog)
assert.equal(sections.length, 3)
assert.equal(sections[1].chapter, '02', 'Previous/next follows catalog order across chapter boundaries.')
assert.equal(sections[1].slug, 'angulo-de-giro')
assert.equal(sections[1].fullSlug, '02-torsion/angulo-de-giro')
assert.equal(sections[2].href, '/workspace-mc361/content/chapters/02/edit?slug=seccion%20especial')
assert.equal(exports.searchEditorSections(sections, 'torsion angulo').length, 1)
assert.equal(exports.searchEditorSections(sections, '2.2')[0].title, 'Sección circular')
assert.equal(exports.searchEditorSections(sections, 'no existe').length, 0)
assert.equal(exports.searchEditorSections(sections, '').length, 3)
const assigned = exports.editorSections(catalog.filter(chapter => chapter.number === '01'))
assert.equal(assigned.length, 1, 'A collaborator navigation remains within their assigned chapters.')
const slots = []
let cursor = 0
const destinations = []
const react = {
  useState(initial) { const index = cursor++; if (!(index in slots)) slots[index] = initial; return [slots[index], value => { slots[index] = value }] },
  useRef(initial) { const index = cursor++; return slots[index] ??= { current: initial } },
  useMemo: factory => factory(), useEffect() {},
}
const module = { exports: {} }
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../components/editor-navigation.tsx', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
  exports: module.exports,
  require: name => ({ react, 'react/jsx-runtime': jsx, 'lucide-react': icons, '@/lib/editor-navigation': exports, '@/components/editor-select': { default: 'editor-select' } })[name],
})
const props = { chapters: catalog, chapter: '01', slug: 'introduccion', dirty: false, disabled: false, onNavigate: href => destinations.push(href) }
function render() { cursor = 0; return module.exports.default(props) }
function find(node, predicate) {
  if (!node || typeof node !== 'object') return undefined
  if (predicate(node)) return node
  for (const child of [node.props?.children].flat(Infinity)) { const result = find(child, predicate); if (result) return result }
}
let tree = render()
assert(find(tree, node => node.type === 'summary' && node.props['aria-label']?.includes('Actual: 1.1')))
assert.equal(find(tree, node => node.props?.role === 'status').props['data-state'], 'clean')
assert.equal(find(tree, node => node.props?.accessibleLabel === 'Elegir tema'), undefined, 'Only one list of topics is shown.')
find(tree, node => node.props?.accessibleLabel === 'Elegir cap\u00edtulo').props.onChange('02')
tree = render()
assert.equal(destinations.length, 0, 'Filtering a chapter does not navigate.')
const results = find(tree, node => node.props?.className === 'editor-document-results')
const topic = find(results, node => node.type === 'button' && node.props.children?.[1]?.props?.children === sections[1].title)
assert(topic, 'Topics from the selected chapter are shown in a single list.')
assert.equal(find(results, node => node.props?.['aria-current'] === 'page'), undefined, 'Topics from other chapters are filtered out.')
find(tree, node => node.props?.['aria-label'] === 'Buscar tema').props.onChange({ target: { value: 'circular' } })
assert.equal(find(render(), node => node.type === 'button' && node.props.children?.[1]?.props?.children === sections[1].title), undefined)
find(render(), node => node.props?.['aria-label'] === 'Buscar tema').props.onChange({ target: { value: '' } })
topic.props.onClick()
assert.deepEqual(destinations, [sections[1].href])
props.disabled = true
assert(find(render(), node => node.props?.accessibleLabel === 'Elegir cap\u00edtulo').props.disabled)
find(render(), node => node.props?.['aria-label'] === `Siguiente: ${sections[1].title}`).props.onClick()
assert.equal(destinations.length, 1, 'Busy navigation cannot open another topic.')
props.disabled = false
props.dirty = true
assert.equal(find(render(), node => node.props?.role === 'status').props['data-state'], 'dirty')
props.saving = true
assert.equal(find(render(), node => node.props?.role === 'status').props['data-state'], 'saving')
console.log('PASS: one topic list, chapter filtering, search, direct navigation, busy guards, save states, encoded destinations and assignment boundaries.')
