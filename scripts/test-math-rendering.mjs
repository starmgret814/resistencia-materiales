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
  for (const [from, to] of replacements) source = source.replace(from, to)
  fs.writeFileSync(path.join(temporary, name), ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText)
}
try {
  compile('components/inline-markdown.tsx', 'inline-markdown.mjs')
  compile('lib/utils.ts', 'utils.mjs')
  compile('lib/content-context.tsx', 'context.mjs')
  compile('lib/use-modal-focus.ts', 'modal-focus.mjs')
  compile('lib/table-tools.ts', 'table-tools.mjs')
  compile('lib/course-markdown.ts', 'markdown.mjs')
  compile('lib/remark-number-headings.ts', 'headings.mjs')
  compile('components/mdx-components.tsx', 'components.mjs', [["'@/lib/utils'", "'./utils.mjs'"], ["'@/lib/content-context'", "'./context.mjs'"], ["'@/lib/use-modal-focus'", "'./modal-focus.mjs'"]])
  compile('components/content-renderer.tsx', 'renderer.mjs', [
    ["'@/lib/use-modal-focus'", "'./modal-focus.mjs'"], ["'@/lib/table-tools'", "'./table-tools.mjs'"],
    ["'@/lib/remark-number-headings'", "'./headings.mjs'"], ["'@/lib/course-markdown'", "'./markdown.mjs'"],
    ["'@/components/mdx-components'", "'./components.mjs'"], ["import { Tool } from '@/components/interactive-tools'", 'const Tool = () => null'],
  ])
  const { ContentRenderer } = await import(pathToFileURL(path.join(temporary, 'renderer.mjs')).href)
  const { normalizeLegacyMdx } = await import(pathToFileURL(path.join(temporary, 'markdown.mjs')).href)
  const render = contentMarkdown => renderToStaticMarkup(React.createElement(ContentRenderer, { document: { contentMarkdown } }))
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
  for (const file of fs.readdirSync(directory, { recursive: true }).filter(file => file.endsWith('.mdx'))) {
    const html = render(fs.readFileSync(path.join(directory, file), 'utf8'))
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
  assert(chapterHtml[3].includes('/resistencia-y-seguridad#eq-factor-seguridad'))
  assert(chapterHtml[3].includes('id="fig-1.4.3"'))
  console.log('PASS: Explicit chapter 1 Markdown resolves all local references and connects problems to theory without automatic annotations.')
  console.log(`PASS: Inline/display math, large integrals, fractions, aligned equations, quizzes, protected code, matching KaTeX assets and ${pages} local sections.`)
} finally {
  if (!temporary.startsWith(path.join(root, '.math-tests-'))) throw new Error('Unexpected test directory')
  fs.rmSync(temporary, { recursive: true, force: true })
}
