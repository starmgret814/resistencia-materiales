/** Export only the selected table, preserving its rendered text, math and images. */
export function openTableDocument(table: HTMLTableElement, title: string, print = false) {
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('El navegador bloqueó la ventana. Permite ventanas emergentes para esta página.')
  popup.opener = null
  const doc = popup.document
  doc.title = title
  doc.documentElement.lang = 'es'
  for (const sheet of document.querySelectorAll('link[rel="stylesheet"], style')) doc.head.append(sheet.cloneNode(true))
  const style = doc.createElement('style')
  style.textContent = `body{margin:0;padding:24px;background:white;color:#302525}main{max-width:none!important}table{margin:24px auto!important;max-width:none!important}h1,p{font-family:system-ui}h1{font-size:20px}nav{display:flex;gap:16px;align-items:center;font:14px system-ui}button{padding:8px 12px;cursor:pointer}@page{size:landscape;margin:12mm}@media print{nav{display:none}body{padding:0}thead{display:table-header-group}tr{break-inside:avoid}}`
  doc.head.append(style)
  const nav = doc.createElement('nav')
  const back = doc.createElement('a')
  back.href = window.location.href
  back.textContent = 'Volver al capítulo'
  const button = doc.createElement('button')
  button.textContent = 'Imprimir / guardar como PDF'
  button.onclick = () => popup.print()
  nav.append(back, button)
  const heading = doc.createElement('h1')
  heading.textContent = title
  const main = doc.createElement('main')
  main.className = 'mdx-content course-reading-defaults'
  const clone = table.cloneNode(true) as HTMLTableElement
  clone.style.width = `${table.getBoundingClientRect().width}px`
  clone.style.minWidth = clone.style.width
  const printStyle = doc.createElement('style')
  printStyle.textContent = `@media print{main{zoom:${Math.min(1, 1000 / Math.max(1, table.scrollWidth, table.getBoundingClientRect().width))}}}`
  doc.head.append(printStyle)
  main.append(clone)
  const source = doc.createElement('p')
  source.textContent = `Fuente: ${window.location.href}`
  doc.body.replaceChildren(nav, heading, main, source)
  if (print) {
    button.textContent = 'Preparando impresión…'
    const resources = [...doc.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].map(link => link.sheet ? Promise.resolve() : new Promise(resolve => { link.onload = resolve; link.onerror = resolve }))
    void Promise.all(resources).then(async () => {
      await Promise.all([...doc.images].map(image => image.decode().catch(() => {})))
      await doc.fonts.ready
      button.textContent = 'Imprimir / guardar como PDF'
      popup.print()
    })
  }
}

async function renderTableCanvas(table: HTMLTableElement, title: string, padding = 16, scale = 2) {
  await document.fonts.ready
  const clone = table.cloneNode(true) as HTMLTableElement
  const originals = [table, ...table.querySelectorAll('*')]
  const copies = [clone, ...clone.querySelectorAll('*')]
  const computedStyles = originals.map(element => getComputedStyle(element))
  originals.forEach((_element, index) => {
    const style = computedStyles[index]
    const copy = copies[index] as HTMLElement
    copy.style.cssText = Array.from(style).map(key => `${key}:${style.getPropertyValue(key)};`).join('')
  })
  const imageSources = [...clone.querySelectorAll('img')]
  const imageCache = new Map<string, Promise<string>>()
  const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const prepareImage = async (image: HTMLImageElement) => {
    image.loading = 'eager'
    image.removeAttribute('srcset')
    const source = image.src
    let pending = imageCache.get(source)
    if (!pending) {
      pending = fetch(source).then(response => {
        if (!response.ok) throw new Error('No se pudo incluir una imagen de la tabla. Comprueba tu conexión e inténtalo de nuevo.')
        return response.blob()
      }).then(toDataUrl)
      imageCache.set(source, pending)
    }
    image.src = await pending
  }
  // Limit simultaneous requests so large tables do not spike network and memory use.
  const imageWorkers = Array.from({ length: Math.min(4, imageSources.length) }, async (_unused, workerIndex) => {
    for (let index = workerIndex; index < imageSources.length; index += Math.min(4, imageSources.length)) await prepareImage(imageSources[index])
  })
  await Promise.all(imageWorkers)
  const width = Math.ceil(Math.max(table.scrollWidth, table.getBoundingClientRect().width))
  const height = Math.ceil(Math.max(table.scrollHeight, table.getBoundingClientRect().height))
  clone.style.width = `${width}px`
  clone.style.margin = '0'
  // Embed math font files too: downloaded images must not depend on the website.
  let fonts = ''
  const families = new Set(computedStyles.flatMap(style => style.fontFamily.split(',').map(name => name.trim().replace(/["']/g, ''))))
  const fontRules = (rules: CSSRuleList, base: string) => {
    for (const rule of rules) {
      if (rule instanceof CSSFontFaceRule && families.has(rule.style.fontFamily.replace(/["']/g, ''))) {
        fonts += rule.cssText.replace(/url\(["']?([^"')]+)["']?\)/g, (_match, url) => `url("${new URL(url, base).href}")`)
      } else if ('cssRules' in rule) fontRules((rule as CSSGroupingRule).cssRules, base)
    }
  }
  for (const sheet of document.styleSheets) {
    try { fontRules(sheet.cssRules, sheet.href || document.baseURI) } catch { /* Cross-origin styles are not readable. */ }
  }
  const urls = [...new Set([...fonts.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(match => match[1]))]
  const embeddedFonts = await Promise.all(urls.map(async url => {
    const response = await fetch(new URL(url, document.baseURI))
    if (!response.ok) throw new Error('No se pudo preparar una fuente de la tabla. Inténtalo de nuevo.')
    const buffer = new Uint8Array(await response.arrayBuffer())
    let binary = ''
    const chunkSize = 0x8000
    for (let offset = 0; offset < buffer.length; offset += chunkSize) binary += String.fromCharCode(...buffer.subarray(offset, offset + chunkSize))
    return [url, `data:font/woff2;base64,${btoa(binary)}`] as const
  }))
  for (const [url, dataUrl] of embeddedFonts) fonts = fonts.split(url).join(dataUrl)
  const root = document.createElement('div')
  root.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml')
  root.style.cssText = `background:white;padding:${padding}px;color:#302525;`
  const style = document.createElement('style')
  style.textContent = fonts
  const heading = document.createElement('div')
  heading.style.cssText = 'font:bold 18px sans-serif;margin-bottom:16px;'
  heading.textContent = title
  root.append(style)
  if (title) root.append(heading)
  root.append(clone)
  const outputWidth = width + padding * 2
  const outputHeight = height + padding * 2 + (title ? 64 : 0)
  if (outputWidth * outputHeight * scale * scale * 4 > 64000000) throw new Error('Esta tabla supera el tamaño de exportación. Reduce sus dimensiones o divídela en tablas menores.')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outputWidth}" height="${outputHeight}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(root)}</foreignObject></svg>`
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(outputWidth * scale)
  canvas.height = Math.ceil(outputHeight * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('El navegador no pudo crear la imagen.')
  context.scale(scale, scale)
  context.drawImage(image, 0, 0)
  return canvas
}

function saveBlob(blob: Blob, title: string, extension: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${title.replace(/[^\p{L}\p{N} -]/gu, '').slice(0, 80) || 'tabla'}.${extension}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadTableImage(table: HTMLTableElement, title: string) {
  const canvas = await renderTableCanvas(table, title)
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('No se pudo crear la imagen.')), 'image/png'))
  saveBlob(blob, title, 'png')
}

/** Keep complete rows together; an oversized row gets its own scaled page. */
export function tablePageSlices(bottoms: number[], height: number, capacity: number, header = 0) {
  if (height <= 0 || capacity <= 0 || header < 0 || header > height) throw new Error('Dimensiones de tabla no válidas.')
  const edges = [...new Set([...bottoms, height])].filter(edge => edge > header && edge <= height).sort((a, b) => a - b)
  const pages: { start: number; end: number }[] = []
  let start = header
  while (start < height) {
    const fitting = edges.filter(edge => edge > start && edge - start <= capacity)
    const end = fitting.at(-1) ?? edges.find(edge => edge > start) ?? height
    pages.push({ start, end })
    start = end
  }
  return pages.length ? pages : [{ start: 0, end: height }]
}

export async function buildTablePdf(canvas: HTMLCanvasElement, title: string, header: number, rows: number[], source: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4', compress: true })
  doc.setProperties({ title, subject: 'Tabla de Resistencia de Materiales', creator: 'Plataforma de Resistencia de Materiales' })
  const margin = 32
  const pageWidth = doc.internal.pageSize.getWidth()
  const pageHeight = doc.internal.pageSize.getHeight()
  const availableWidth = pageWidth - margin * 2
  const availableHeight = pageHeight - 116
  const ratio = availableWidth / canvas.width
  const pages = tablePageSlices(rows, canvas.height, Math.max(1, availableHeight / ratio - header), header)
  for (const [index, page] of pages.entries()) {
    if (index) doc.addPage()
    const includeHeader = page.start >= header && header > 0
    const slice = document.createElement('canvas')
    slice.width = canvas.width
    slice.height = page.end - page.start + (includeHeader ? header : 0)
    const context = slice.getContext('2d')
    if (!context) throw new Error('No se pudo preparar una página del PDF.')
    if (includeHeader) context.drawImage(canvas, 0, 0, canvas.width, header, 0, 0, canvas.width, header)
    context.drawImage(canvas, 0, page.start, canvas.width, page.end - page.start, 0, includeHeader ? header : 0, canvas.width, page.end - page.start)
    const scale = Math.min(ratio, availableHeight / slice.height)
    doc.setTextColor(65, 55, 55)
    doc.setFontSize(13)
    const titleLines = doc.splitTextToSize(title, availableWidth) as string[]
    doc.text(titleLines.slice(0, 2), margin, 28)
    const png = await new Promise<Blob>((resolve, reject) => slice.toBlob(blob => blob ? resolve(blob) : reject(new Error('No se pudo preparar una página del PDF.')), 'image/png'))
    doc.addImage(new Uint8Array(await png.arrayBuffer()), 'PNG', (pageWidth - slice.width * scale) / 2, 62, slice.width * scale, slice.height * scale)
    doc.setFontSize(8)
    doc.setTextColor(110, 100, 100)
    doc.text(`Página ${index + 1} de ${pages.length}`, pageWidth - margin, pageHeight - 20, { align: 'right' })
    doc.textWithLink('Consultar el capítulo original', margin, pageHeight - 20, { url: source })
  }
  return doc
}

export async function downloadTablePdf(table: HTMLTableElement, title: string) {
  const bounds = table.getBoundingClientRect()
  // Target ~180 dpi at the final A4 width, capped at the original retina scale.
  // Very wide tables no longer allocate pixels that PDF must immediately discard.
  const pdfScale = Math.min(2, Math.max(1, (750 / Math.max(1, bounds.width)) * 2.5))
  const canvas = await renderTableCanvas(table, '', 0, pdfScale)
  const pixels = canvas.height / Math.max(1, bounds.height)
  const header = Math.round((table.tHead?.getBoundingClientRect().height || 0) * pixels)
  const rows = Array.from(table.rows).map(row => Math.min(canvas.height, Math.round((row.getBoundingClientRect().bottom - bounds.top) * pixels)))
  const doc = await buildTablePdf(canvas, title, header, rows, window.location.href)
  saveBlob(doc.output('blob'), title, 'pdf')
}
