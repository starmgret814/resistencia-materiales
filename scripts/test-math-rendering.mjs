import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const root = path.resolve(import.meta.dirname, '..')
const temporary = fs.mkdtempSync(path.join(root, '.math-tests-'))
function compile(file, name, replacements = []) {
  let source = fs.readFileSync(path.join(root, file), 'utf8')
  source = source.replaceAll("'@/components/inline-markdown'", "'./inline-markdown.mjs'")
  source = source.replaceAll("'@/lib/equation-anchor'", "'./equation-anchor.mjs'")
  for (const [from, to] of replacements) source = source.replace(from, to)
  fs.writeFileSync(path.join(temporary, name), ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText)
}
try {
  compile('lib/equation-anchor.ts', 'equation-anchor.mjs')
  compile('components/inline-markdown.tsx', 'inline-markdown.mjs')
  compile('lib/utils.ts', 'utils.mjs')
  compile('lib/content-context.tsx', 'context.mjs')
  compile('lib/use-modal-focus.ts', 'modal-focus.mjs')
  compile('lib/table-tools.ts', 'table-tools.mjs')
  compile('lib/course-markdown.ts', 'markdown.mjs')
  compile('lib/course-equations.ts', 'equations.mjs', [["'./course-markdown'", "'./markdown.mjs'"], ["'./equation-anchor'", "'./equation-anchor.mjs'"]])
  compile('lib/migrate-equation-links.ts', 'migration.mjs', [["'./equation-anchor'", "'./equation-anchor.mjs'"], ["'./course-markdown'", "'./markdown.mjs'"]])
  compile('lib/remark-number-headings.ts', 'headings.mjs')
  compile('components/mdx-components.tsx', 'components.mjs', [["'@/lib/utils'", "'./utils.mjs'"], ["'@/lib/content-context'", "'./context.mjs'"], ["'@/lib/use-modal-focus'", "'./modal-focus.mjs'"]])
  compile('components/content-renderer.tsx', 'renderer.mjs', [
    ["'@/lib/use-modal-focus'", "'./modal-focus.mjs'"], ["'@/lib/table-tools'", "'./table-tools.mjs'"],
    ["'@/lib/remark-number-headings'", "'./headings.mjs'"], ["'@/lib/course-markdown'", "'./markdown.mjs'"],
    ["'@/components/mdx-components'", "'./components.mjs'"], ["import { Tool } from '@/components/interactive-tools'", 'const Tool = () => null'],
  ])
  const { ContentRenderer } = await import(pathToFileURL(path.join(temporary, 'renderer.mjs')).href)
  const render = (contentMarkdown, headingPrefix) => renderToStaticMarkup(React.createElement(ContentRenderer, { document: { contentMarkdown }, headingPrefix }))
  const { normalizeLegacyMdx } = await import(pathToFileURL(path.join(temporary, 'markdown.mjs')).href)
  const { getCourseEquations } = await import(pathToFileURL(path.join(temporary, 'equations.mjs')).href)
  const { equationTarget, findCourseEquation, resolveEquationSection } = await import(pathToFileURL(path.join(temporary, 'equation-anchor.mjs')).href)
  const equationCatalog = [{ number: '01', sections: [{ title: 'Concepto de esfuerzo', slug: '01-esfuerzos-falla/subtema-inicial' }] }]
  const { migrateEquationLinks } = await import(pathToFileURL(path.join(temporary, 'migration.mjs')).href)
  const oldLinks = 'Los extremos se buscan derivando la [ecuación (4.1.9)](#eq-4.1.9).  [ecuación (4.1.10)]\\(#eq-4.1.10)\r\n\r\n' +
    '[**esfuerzo**](/curso/01-esfuerzos-falla/subtema-inicial#eq-esfuerzo) y [figura](#fig-1).\r\n\r\n' +
    '\x60[literal](#eq-1)\x60\r\n\r\n~~~mdx\r\n[ejemplo](#eq-2)\r\n~~~'
  const migrated = migrateEquationLinks(oldLinks, equationCatalog)
  assert.equal(migrated.count, 4)
  assert.equal(migrated.markdown, oldLinks
    .replace('[ecuación (4.1.9)](#eq-4.1.9)', '<EqRef eq="4.1.9" />')
    .replace('[ecuación (4.1.10)]\\(#eq-4.1.10)', '<EqRef eq="4.1.10" />')
    .replace('[**esfuerzo**](/curso/01-esfuerzos-falla/subtema-inicial#eq-esfuerzo)', '<EqRef section="1.1" eq="esfuerzo" text="**esfuerzo**" />')
    .replace('[figura](#fig-1)', '<FigRef fig="1" text="figura" />'))
  assert.deepEqual(migrateEquationLinks(migrated.markdown, equationCatalog), { markdown: migrated.markdown, count: 0 })
  const stressCatalog = [{ number: '04', sections: [{ slug: '04/transformacion' }, { slug: '04/principales' }] }]
  const stressDraft = '<EqRef eq="4.1.9" /> y [ecuación (4.1.10)](#eq-4.1.10). Según <EqRef eq="4.1.14" />.\n\n<Formula number="4.1.14">$$x^2$$</Formula>'
  const stressMigration = migrateEquationLinks(stressDraft, stressCatalog, '4.2')
  assert.equal(stressMigration.count, 4)
  assert(stressMigration.markdown.includes('<Formula number="true" id="eq-4.1.14">'))
  assert.equal(migrateEquationLinks('<EqRef href="/curso/04/transformacion#eq-4.1.9" text="esfuerzo" />', stressCatalog, '4.2').markdown,
    '<EqRef section="4.1" eq="4.1.9" text="esfuerzo" />')
  assert.match(stressMigration.markdown, /^<EqRef section="4\.1" eq="4\.1\.9" \/> y <EqRef section="4\.1" eq="4\.1\.10" \/>. Según <EqRef section="4\.2" eq="4\.1\.14" \/>/)
  assert.match(render(stressMigration.markdown, '4.2'), /href="#eq-4.1.14">ecuación \(4\.2\.1\)<\/a>/)
  const flags = '<Formula number="false">$$x$$</Formula>\n\n<Formula>$$y$$</Formula>\n\n' +
    '<Formula number="true" label="">$$z$$</Formula>\n\n<Formula id="eq-cortante" number="4.1.15">$$w$$</Formula>\n\n' +
    '<EqRef section="4.2" eq="4.1.15" />'
  const migratedFlags = migrateEquationLinks(flags, stressCatalog, '4.2').markdown
  assert(migratedFlags.includes('<Formula id="eq-cortante" number="true" legacyNumber="4.1.15">'))
  const flagsHtml = render(migratedFlags, '4.2')
  assert.match(flagsHtml, /id="eq-4\.2\.1"/)
  assert.match(flagsHtml, /href="#eq-cortante">ecuación \(4\.2\.2\)<\/a>/)
  assert.equal((flagsHtml.match(/class="formula-number"/g) || []).length, 2)
  const withIds = '<Formula number="true">$$x$$</Formula>\n\n<Formula id="eq-4.2.1" number="true">$$y$$</Formula>'
  const assigned = migrateEquationLinks(withIds, stressCatalog, '4.2')
  assert.match(assigned.markdown, /^<Formula number="true" id="eq-f-[\da-f]{16}">/)
  assert(assigned.markdown.includes('<Formula id="eq-4.2.1" number="true">'))
  assert.equal(migrateEquationLinks(assigned.markdown, stressCatalog, '4.2').count, 0)
  const note = '<Note title="Planos">\nSegún la [ecuación (4.1.9)]\\(#eq-4.1.9) y la [Figura 3]\\(#fig-3).\n</Note>'
  assert.equal(migrateEquationLinks(note, stressCatalog, '4.2').markdown,
    '<Note title="Planos">\nSegún la <EqRef section="4.1" eq="4.1.9" /> y la <FigRef section="4.2" fig="3" />.\n</Note>')
  const figures = render('<FigRef section="4.2" fig="3" />\n\n<Image src="planos.png" alt="Planos principales" number="3" />', '4.2')
  assert.match(figures, /class="course-reference" href="#fig-3">Figura 3<\/a>/)
  assert.match(render('<EqRef section="4.2" eq="4.1.9" />', '4.2'), /class="course-reference-error"[^>]*>ecuación \(4\.1\.9\) <small>\(sin resolver\)<\/small>/)
  assert.equal(resolveEquationSection('1.1', equationCatalog).slug, '01-esfuerzos-falla/subtema-inicial')
  assert.equal(resolveEquationSection('Concepto de esfuerzo', equationCatalog).slug, '01-esfuerzos-falla/subtema-inicial')
  assert.equal(resolveEquationSection('concepto-de-esfuerzo', equationCatalog).slug, '01-esfuerzos-falla/subtema-inicial')
  assert.equal(resolveEquationSection('Concepto de esfuerzo', [...equationCatalog, { number: '02', sections: equationCatalog[0].sections }]), null, 'Ambiguous titles need a section number')
  assert.equal(resolveEquationSection('1.1', [{ ...equationCatalog[0], archived: true }]), null)
  const equationSource = String.raw`<Formula id="eq-axial" number="4.5.1" label="Esfuerzo $\sigma$">
$$
\sigma = \frac{N}{A}
$$
</Formula>

:::formula{number="8.2"}
$$
E = mc^2
$$
:::
`
  const indexed = await getCourseEquations(equationSource + '\n```mdx\n<Formula number="99">$$x$$</Formula>\n```\n`<Formula number="98">$$y$$</Formula>`')
  assert.deepEqual(indexed.map(item => [item.id, item.number]), [['eq-axial', '4.5.1'], ['eq-8.2', '8.2']])
  assert.equal(indexed[0].latex, String.raw`\sigma = \frac{N}{A}`)
  assert.equal(indexed[0].label, String.raw`Esfuerzo $\sigma$`)
  assert.equal((await getCourseEquations(equationSource + equationSource)).length, 0, 'Ambiguous IDs cannot resolve to the wrong equation')
  assert.equal((await getCourseEquations(equationSource.replace('4.5.1', '4.5.7')))[0].number, '4.5.7', 'Reference number comes from the original')
  assert.equal(equationTarget('https://example.invalid/#eq-a'), null)
  assert.equal(equationTarget('/curso/a/../b#eq-a'), null)
  assert.deepEqual(equationTarget('/curso/04-transformacion-esfuerzos/tema#eq-axial'), { slug: '04-transformacion-esfuerzos/tema', id: 'eq-axial', path: '/curso/04-transformacion-esfuerzos/tema' })
  const crossReference = render('Según la <EqRef href="/curso/04-transformacion-esfuerzos/tema#eq-axial" />, seguimos.')
  assert.match(crossReference, /<p>Según la <span class="course-term course-equation-reference"><a[^>]*href="\/curso\/04-transformacion-esfuerzos\/tema#eq-axial"/)
  assert.match(crossReference, /class="equation-preview-trigger" aria-expanded="false">ecuación/)
  const legacyReference = render('[ecuación (4.1.9)]\\(#eq-4.1.9) y [factor de seguridad](/curso/04/tema#eq-factor).\n\n<Formula number="4.1.9">$$x^2$$</Formula>\n\n[figura](#fig-1)')
  assert.match(legacyReference, /class="course-reference" href="#eq-4.1.9">ecuación \(4\.1\.9\)<\/a>/)
  assert.match(legacyReference, /class="course-reference" href="\/curso\/04\/tema#eq-factor">factor de seguridad<\/a>/)
  assert(legacyReference.includes('<a href="#fig-1">figura</a>'))
  const localReference = render(String.raw`<EqRef eq="4.1.9" /> y <EqRef eq="4.1.9" text="la expresión $\sigma\,=N/A$" />.

<Formula id="eq-esfuerzo" number="4.1.9">$$x^2$$</Formula>`)
  assert.match(localReference, /href="#eq-esfuerzo">ecuación \(4\.1\.9\)<\/a>/)
  assert.match(localReference, /href="#eq-esfuerzo">la expresión <span class="katex">/)
  assert(localReference.includes(String.raw`\sigma\,=N/A`))
  assert(render('<EqRef section="1.1" eq="1.1.2" />').includes('ecuación (1.1.2)'))
  assert(normalizeLegacyMdx('<EqRef section="Concepto de esfuerzo" eq="1.1.2" />').includes('section="Concepto de esfuerzo"'))
  assert.equal(normalizeLegacyMdx('`<EqRef href="/curso/a#eq-a" />`'), '`<EqRef href="/curso/a#eq-a" />`')
  assert(render('<EqRef href="javascript:alert(1)" />').includes('Referencia de ecuación inválida'))
  compile('src/pages/api/course-equations.ts', 'equations-api.mjs', [
    ["import { getApprovedSubtopic, getLiveChapters } from '@/lib/course-service'", 'const getLiveChapters = async () => [{number:"04",sections:[{id:"4.1",slug:"04/tema",title:"Tema"}]}]; const getApprovedSubtopic = async () => globalThis.testEquationPublication'],
    ["'@/lib/course-equations'", "'./equations.mjs'"],
  ])
  const { GET: equationApi } = await import(pathToFileURL(path.join(temporary, 'equations-api.mjs')).href)
  const requestEquations = section => equationApi({ url: new URL(`http://localhost/api/course-equations?section=${encodeURIComponent(section)}`) })
  globalThis.testEquationPublication = { contentMarkdown: equationSource + '\n\n<Image src="planos.png" alt="Planos principales" number="3" />', authorEmail: 'private@example.invalid' }
  assert.deepEqual((await (await requestEquations('04/tema')).json()).equations,
    indexed.map((equation, index) => ({ ...equation, legacyNumber: equation.number, number: '4.1.' + (index + 1) })))
  assert.deepEqual((await (await requestEquations('04/tema')).json()).figures,
    [{ id: 'fig-3', number: '3', src: 'planos.png', alt: 'Planos principales', caption: '' }])
  assert.equal((await (await requestEquations('4.1')).json()).slug, '04/tema')
  assert.equal((await (await requestEquations('Tema')).json()).slug, '04/tema')
  assert(!(await (await requestEquations('04/tema')).text()).includes('private@example.invalid'))
  globalThis.testEquationPublication = null
  assert.equal((await requestEquations('04/tema')).status, 404, 'Unpublished destinations cannot leak draft content')
  assert.equal((await requestEquations('hidden/tema')).status, 404)
  assert.equal((await requestEquations('https://example.invalid')).status, 400)
  delete globalThis.testEquationPublication
  console.log('PASS: Cross-section references preserve links, use original numbers/math, exclude code, duplicate IDs, unpublished sections and private metadata.')
  const fixtures = [
    String.raw`Inercias $I_z + I_y$ y $\sigma_x$.`,
    String.raw`\(I_z + I_y\)`,
    String.raw`\[N(x) = \int_{A(x)} \sigma\,dA\]`,
    String.raw`$$\frac{P}{A}$$`,
    String.raw`$$C = (\sigma_{\mathrm{prom}},0)$$ donde $$\sigma_{\mathrm{prom}} = \frac{\sigma_x + \sigma_y}{2}$$`,
    String.raw`<Formula number="8.3.1" boxed="true">
$$
N(x) = \int_{A(x)} \sigma\,dA
$$
</Formula>`,
    String.raw`$$
\begin{aligned}
\sigma_x &= \frac{P}{A} \\
\tau &= \sqrt{x^2 + y^2}
\end{aligned}
$$`,
    String.raw`<Quiz question="¿Cambia $I_z + I_y$?">
No, $J_O = I_z + I_y$.
</Quiz>`,
    String.raw`<Formula number="3.2.6" id="eq-carga-lineal-limitada" boxed="true">
$$
\begin{aligned}
q(x)={}&k\langle x-a\rangle^1\\
&-k\langle x-b\rangle^1\\
&-k(b-a)\langle x-b\rangle^0.
\end{aligned}
$$
</Formula>`,
  ]
  for (const fixture of fixtures) {
    const html = render(fixture)
    assert(html.includes('class="katex"'), fixture)
    assert(html.includes('katex-html'), 'Visual HTML must accompany the accessible MathML')
    assert(!html.includes('katex-error'), fixture)
  }
  assert(render(fixtures[2]).includes('katex-display'), 'Bracket delimiters produce display math')
  assert(render(fixtures[2]).includes('large-op'), 'Display integrals use the large LaTeX operator')
  const technicalMath = render(String.raw`$σ = N/A$`)
  assert(technicalMath.includes('mdx-content course-reading-defaults'), 'Academic content uses the approved reading defaults.')
  assert(technicalMath.includes('mathnormal technical-math-greek'), 'Greek variables are classified for the italic mathematical face.')
  assert(render(fixtures[3]).includes('katex-display'), 'Standalone same-line dollars produce display math')
  assert(render(fixtures[5]).includes('id="eq-8.3.1"'))
  const alignedBox = render(fixtures.at(-1))
  assert(alignedBox.includes('id="eq-carga-lineal-limitada"'))
  assert.match(alignedBox, /class="formula-equation"><div class="formula-surface formula-equation-boxed">/, 'The framed equation must sit inside the outer overflow wrapper')
  const references = render(String.raw`Consulta la [ecuación (8.3.2)](#eq-axial) y la [Figura 8.3.3](#fig-8.3.3).

<Formula id="eq-axial" number="8.3.2" boxed="true">
$$
\sigma = \frac{N}{A}
$$
</Formula>

<Image src="barra.png" alt="Barra a tracción" number="8.3.3" caption="Carga axial" />

El <Term definition="Supera el límite cuando $\sigma > \sigma_y$.">esfuerzo normal</Term> se mide en MPa.`)
  assert(references.includes('href="#eq-axial"'))
  assert(references.includes('id="eq-axial"'))
  assert(references.includes('formula-equation-boxed'))
  assert(references.includes('href="#fig-8.3.3"'))
  assert(references.includes('id="fig-8.3.3"'))
  assert(references.includes('Figura 8.3.3</a>. Carga axial'))
  assert.match(references, /<p>El <span class="course-term"><button[^>]*class="course-term-trigger"[^>]*>esfuerzo normal<\/button><\/span> se mide en MPa\.<\/p>/, 'Inline terms remain inside their paragraph and are keyboard accessible')
  // Exercise both direct MDX components and the legacy MDX-to-Markdown routes.
  const components = await import(pathToFileURL(path.join(temporary, 'components.mjs')).href)
  const mathCaption = String.raw`Esfuerzo $\sigma = \frac{N}{A}$ y área $A$.`
  const assertInlineMath = html => {
    assert(html.includes('class="katex"'), html)
    assert(html.includes('<math') && html.includes('katex-html'), 'MathML and visual math remain available')
    assert(!html.includes('katex-error') && !html.includes('katex-display'), 'Caption math stays inline')
    assert(!/<(?:figcaption|span|p)[^>]*>\s*<p>/.test(html), 'No nested paragraphs in text props')
  }
  for (const variant of ['figure', 'table-cell']) {
    const html = renderToStaticMarkup(React.createElement(components.Image, { src: '/barra.png', alt: 'Barra axial', caption: mathCaption, number: '4.2', variant }))
    assertInlineMath(html)
    assert(html.includes('alt="Barra axial"'))
    if (variant === 'figure') {
      assert(html.includes('class="course-figure-caption"') && html.includes('Figura 4.2</a>. Esfuerzo'))
      assert(html.includes('href="#fig-4.2"'))
    } else assert(html.includes('class="course-table-image-caption"'))
  }
  assertInlineMath(renderToStaticMarkup(React.createElement(components.Image, { src: '/barra.png', alt: 'Barra', caption: String.raw`$\sigma$` })))
  for (const props of [{ caption: 'Texto *literal* y <seguro>' }, {}, { number: '4.2' }]) {
    const html = renderToStaticMarkup(React.createElement(components.Image, { src: '/barra.png', alt: 'Descripción', ...props }))
    assert(!html.includes('class="katex"'))
    assert(html.includes('alt="Descripción"'))
    if (props.caption) assert(html.includes('Texto *literal* y &lt;seguro&gt;'))
    if (!props.caption && !props.number) assert(!html.includes('<figcaption'))
  }
  for (const source of [
    `<Image src="barra.png" alt="Barra axial" caption="${mathCaption}" />`,
    `<Image src="barra.png" alt="Barra axial" caption="${mathCaption}" number="4.2" />`,
    `| Figura |\n| --- |\n| <Image src="barra.png" alt="Barra axial" caption="${mathCaption}" /> |`,
    `<Problem image="barra.png" imageCaption="${mathCaption}">\n\nEnunciado.\n\n</Problem>`,
    ...['Definition', 'Note', 'Example', 'Problem', 'Summary'].map(tag => `<${tag} title="área $A$">\n\nContenido.\n\n</${tag}>`),
    '<Table title="área $A$">\n\n| Dato |\n| --- |\n| 1 |\n\n</Table>',
    '<Quiz question="¿Área $A$?">Respuesta.</Quiz>',
  ]) assertInlineMath(render(source))
  const labeledFormula = render(String.raw`<Formula label="Esfuerzo $\sigma$">$$N/A$$</Formula>`)
  assertInlineMath(labeledFormula.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/)?.[0] || '')
  for (const [name, prop] of [['Definition', 'title'], ['Formula', 'label'], ['Example', 'title'], ['Problem', 'title'], ['Summary', 'title'], ['Table', 'caption']]) {
    assertInlineMath(renderToStaticMarkup(React.createElement(components[name], { [prop]: mathCaption }, 'Contenido')))
  }
  console.log('PASS: Math in figure/table captions, formula labels and block titles preserves inline markup, numbering, alt and literal text.')
  const customFigure = render('<Image id="fig-barra" src="barra.png" alt="Diagrama" number="1.2" />')
  assert(customFigure.includes('id="fig-barra"'))
  assert(customFigure.includes('href="#fig-barra"'))
  assert(customFigure.includes('aria-label="Ampliar imagen: Diagrama"'), 'Course figures expose the image viewer trigger.')
  const imageClass = source => render(source).match(/<img[^>]*class="([^"]*)"/)?.[1] || ''
  for (const option of ['border="false"', 'border={false}']) {
    assert(!imageClass(`<Image src="diagrama.svg" alt="Diagrama" ${option} />`).split(' ').includes('border'), 'The no-border option must survive Markdown normalization even without size attributes.')
  }
  assert(imageClass('<Image src="diagrama.svg" alt="Diagrama" />').split(' ').includes('border'), 'Existing images keep their default border.')
  assert(imageClass('<Image src="diagrama.svg" alt="Diagrama" border="true" />').split(' ').includes('border'))
  const transparentFigure = render('<Image src="diagrama.svg" alt="Diagrama" border="false" number="2.1" caption="Explicación" width="300px" />')
  assert(transparentFigure.includes('id="fig-2.1"') && transparentFigure.includes('Explicación') && transparentFigure.includes('max-width:300px'), 'Removing the border must preserve sizing, captions and references.')
  assert(!imageClass('<Problem image="diagrama.svg" imageBorder="false">\n\nEnunciado.\n\n</Problem>').split(' ').includes('border'))
  assert(imageClass('<Problem image="diagrama.svg">\n\nEnunciado.\n\n</Problem>').split(' ').includes('border'))
  assert(normalizeLegacyMdx(`<Term definition="Una explicación con apóstrofo: l'acier.">acero</Term>`).includes("l'acier"))
  const termCode = '`<Term definition="No transformar">ejemplo</Term>`'
  assert.equal(normalizeLegacyMdx(termCode), termCode)
  const literal = String.raw`\(x\)`
  assert.equal(normalizeLegacyMdx('`' + literal + '`'), '`' + literal + '`', 'Inline code is never treated as an equation')
  const fenced = '```latex\n' + literal + '\n```'
  assert.equal(normalizeLegacyMdx(fenced), fenced, 'Code examples remain untouched')
  const req = createRequire(import.meta.url)
  const rendererReq = createRequire(req.resolve('rehype-katex'))
  assert.equal(req('katex/package.json').version, rendererReq('katex/package.json').version, 'Local CSS and both renderers must share one KaTeX version')
  let pages = 0
  const errors = []
  const directory = path.join(root, 'src/content/resistencia')
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'lib/chapters.json'), 'utf8'))
  const crossTargets = new Map()
  for (const file of fs.readdirSync(directory, { recursive: true }).filter(file => file.endsWith('.mdx'))) {
    const source = fs.readFileSync(path.join(directory, file), 'utf8')
    const slug = path.dirname(file).replace(/\\/g, '/')
    const headingPrefix = resolveEquationSection(slug, catalog)?.sectionNumber
    const html = render(source, headingPrefix)
    assert(!html.includes('class="course-reference-error"'), `${file}: unresolved local equation reference`)
    for (const [, section, eq] of source.matchAll(/<EqRef section="([^"]+)" eq="([^"]+)"/g)) {
      const target = resolveEquationSection(section, catalog)
      assert(target?.slug, `${file}: unresolved section ${section}`)
      if (!crossTargets.has(target.slug)) {
        const items = await getCourseEquations(fs.readFileSync(path.join(directory, target.slug, 'index.mdx'), 'utf8'))
        crossTargets.set(target.slug, new Map(items.map(item => [item.id, item])))
      }
      assert(findCourseEquation(crossTargets.get(target.slug), eq), `${file}: unresolved cross-section equation ${eq}`)
    }
    if (html.includes('katex-error')) errors.push(`${file}: ${html.match(/<span[^>]*class="katex-error"[^>]*>/g)?.join('; ')}`)
    pages++
  }
  assert.equal(errors.length, 0, `Invalid LaTeX in local sections: ${errors.join(', ')}`)
  const chapterPages = [['subtema-inicial', '1.1'], ['fundamentos-del-esfuerzo', '1.2'], ['resistencia-y-seguridad', '1.3'], ['problemas', '1.4'], ['xd', '1.6']]
  const chapterHtml = []
  for (const [slug, prefix] of chapterPages) {
    const original = fs.readFileSync(path.join(directory, '01-esfuerzos-falla', slug, 'index.mdx'), 'utf8')
    const html = renderToStaticMarkup(React.createElement(ContentRenderer, { document: { contentMarkdown: original, chapterId: '01', slug }, headingPrefix: prefix }))
    const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1])
    assert.equal(new Set(ids).size, ids.length, `${slug}: anchors must be unique`)
    for (const match of html.matchAll(/href="#((?:eq-|fig-)[^"]+)"/g)) assert(ids.includes(match[1]), `${slug}: broken reference ${match[1]}`)
    assert(!html.includes('katex-error'))
    assert(html.includes('course-term-trigger'), `${slug}: terms should be explained`)
    chapterHtml.push(html)
  }
  assert(chapterHtml[0].includes('id="eq-concepto-esfuerzo-normal"'))
  assert(chapterHtml[0].includes('href="#fig-1"'))
  assert(chapterHtml[2].includes('id="eq-factor-seguridad"'))
  assert(chapterHtml[3].includes('>factor de seguridad</button>'))
  assert(chapterHtml[3].includes('id="fig-1.4.3"'))
  const discontinuities = fs.readFileSync(path.join(directory, '10-funciones-discontinuidad', 'subtema-inicial', 'index.mdx'), 'utf8')
  const discontinuitiesHtml = renderToStaticMarkup(React.createElement(ContentRenderer, {
    document: { contentMarkdown: discontinuities, chapterId: '10', slug: 'subtema-inicial' },
    headingPrefix: '10.1',
  }))
  for (const [, id] of discontinuities.matchAll(/\]\(#(10-1-4-\d-tabla-de-reglas-de-[a-z]+)\)/g)) {
    assert(discontinuitiesHtml.includes(`id="${id}"`), `Missing heading destination ${id}`)
  }
  console.log('PASS: Explicit chapter 1 Markdown resolves all local references and connects problems to theory without automatic annotations.')
  console.log(`PASS: Inline/display math, large integrals, fractions, aligned equations, quizzes, protected code, matching KaTeX assets and ${pages} local sections.`)
} finally {
  if (!temporary.startsWith(path.join(root, '.math-tests-'))) throw new Error('Unexpected test directory')
  fs.rmSync(temporary, { recursive: true, force: true })
}
