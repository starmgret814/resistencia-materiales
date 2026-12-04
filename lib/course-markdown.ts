function attribute(source: string, name: string): string {
  const match = source.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{([^}]*)\\})`))
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? ''
}

export function normalizeLegacyMdx(markdown: string): string {
  // Examples of components inside fenced code must remain literal Markdown.
  const fenced: string[] = []
  markdown = markdown.replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$/gm, block => {
    fenced.push(block)
    return `COURSECODEBLOCK${fenced.length - 1}END`
  })
  markdown = markdown.replace(/(`+)([\s\S]*?)\1(?!`)/g, code => {
    fenced.push(code)
    return `COURSECODEBLOCK${fenced.length - 1}END`
  })
  // Text copied from chats/editors commonly escapes Markdown punctuation and inserts space entities.
  let normalized = markdown
    .replace(/&#x20;|&nbsp;/gi, ' ')
    .replace(/\\([#*<>_])/g, '$1')
    .replace(/\]\\\(((?:\/curso\/[a-z0-9_/-]+)?#(?:eq|fig)-[^\s()\\]+)\\?\)/gi, ']($1)')

  // Accept standard LaTeX delimiters pasted from academic sources, outside code.
  normalized = normalized
    .replace(/(?<!\\)\\\(([\s\S]*?)(?<!\\)\\\)/g, (_match, latex) => `$${latex.trim()}$`)
    .replace(/(?<!\\)\\\[([\s\S]*?)(?<!\\)\\\]/g, (_match, latex) => `\n\n$$\n${latex.trim()}\n$$\n\n`)
    .replace(/^([ \t]*)\$\$([^$\n]+?)\$\$[ \t]*$/gm, (_match, indent, latex) => `${indent}$$\n${indent}${latex.trim()}\n${indent}$$`)

  normalized = normalized.replace(/<Tool\b([^>]*?)\s*\/>/gi, (_match, attrs) => {
    const id = attribute(attrs, 'id')
    const title = attribute(attrs, 'title')
    const properties = `id="${id.replace(/"/g, '&quot;')}"${title ? ` title="${title.replace(/"/g, '&quot;')}"` : ''}`
    return `\n\n::tool{${properties}}\n\n`
  })

  normalized = normalized.replace(/<(Solution)\s*>\s*([\s\S]*?)\s*<\/\1>/gi, (_match, _tag, body) => `:::solution\n${body.trim()}\n:::`)

  normalized = normalized.replace(/<Term\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/Term>/gi, (_match, attrs, body) => {
    const definition = attribute(attrs, 'definition').replace(/"/g, '&quot;')
    return `:term[${body.trim()}]{definition="${definition}"}`
  })

  normalized = normalized.replace(/<(EqRef|FigRef)\b((?:"[^"]*"|'[^']*'|[^'">])*?)\s*\/>/gi, (_match, tag, attrs) => {
    const properties = ['href', 'section', tag.toLowerCase() === 'eqref' ? 'eq' : 'fig', 'text', 'format'].map(name => {
      const raw = attribute(attrs, name)
      const value = (name === 'text' ? raw.replace(/&quot;/g, '"') : raw).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/\\/g, '&#92;').replace(/\|/g, '&#124;')
      return `${name}="${value}"`
    }).join(' ')
    return `:${tag.toLowerCase()}[]{${properties}}`
  })

  normalized = normalized.replace(/<Image\b([\s\S]*?)\/>/gi, (match, attrs, offset, source) => {
    const src = attribute(attrs, 'src')
    const alt = attribute(attrs, 'alt') || 'Imagen del curso'
    const caption = attribute(attrs, 'caption').replace(/"/g, "'")
    const width = attribute(attrs, 'width')
    const height = attribute(attrs, 'height')
    const size = attribute(attrs, 'size')
    const align = attribute(attrs, 'align')
    const number = attribute(attrs, 'number')
    const id = attribute(attrs, 'id')
    const border = attribute(attrs, 'border')

    // A block directive would split a Markdown table into several blocks.
    // Keep images on table rows inline, including their individual dimensions.
    const lineStart = source.lastIndexOf('\n', offset) + 1
    const nextLine = source.indexOf('\n', offset + match.length)
    const line = source.slice(lineStart, nextLine < 0 ? source.length : nextLine)
    if (line.replace(match, '').includes('|')) {
      const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/\|/g, '&#124;')
      const props = Object.entries({ src, alt, caption: attribute(attrs, 'caption'), width, height }).filter(([, value]) => value).map(([key, value]) => `${key}="${escape(value)}"`).join(' ')
      return `:cellimage[]{${props}}`
    }

    if (width || height || size || align || number || id || border) {
      let props = `src="${src}" alt="${alt}"`
      if (caption) props += ` caption="${caption}"`
      if (width) props += ` width="${width}"`
      if (height) props += ` height="${height}"`
      if (size) props += ` size="${size}"`
      if (align) props += ` align="${align}"`
      if (number) props += ` number="${number}"`
      if (id) props += ` id="${id}"`
      if (border) props += ` border="${border}"`
      return `:::image{${props}}\n:::`
    }

    return src ? `![${alt}](${src}${caption ? ` "${caption}"` : ''})` : ''
  })

  normalized = normalized.replace(/<ImageText\b((?:"[^"]*"|'[^']*'|[^'">])*)>\s*([\s\S]*?)\s*<\/ImageText>/gi, (_match, attrs, body) => {
    const properties = ['src', 'alt', 'caption', 'width', 'position', 'border', 'number', 'id'].map(name => {
      const value = attribute(attrs, name)
      return value ? `${name}="${value.replace(/"/g, '&quot;')}"` : ''
    }).filter(Boolean).join(' ')
    return `\n\n::::imagetext${properties ? `{${properties}}` : ''}\n\n${body.trim()}\n\n::::\n\n`
  })

  normalized = normalized.replace(/<ImageGrid([^>]*)>\s*([\s\S]*?)\s*<\/ImageGrid>/gi, (_match, attrs, body) => {
    const columns = attribute(attrs, 'columns') || '2'
    return `::::imagegrid{columns="${columns}"}\n${body.trim()}\n::::`
  })

  normalized = normalized.replace(/<Quiz([^>]*)>\s*([\s\S]*?)\s*<\/Quiz>/gi, (_match, attrs, body) => {
    const question = attribute(attrs, 'question') || 'Pregunta'
    return `:::quiz{question="${question}"}\n${body.trim()}\n:::`
  })

  normalized = normalized.replace(/<TableGrid\b([^>]*)>\s*([\s\S]*?)\s*<\/TableGrid>/gi, (_match, attrs, body) => {
    const columns = attribute(attrs, 'columns') || '2'
    return `\n\n:::::tablegrid{columns="${columns}"}\n\n${body.trim()}\n\n:::::\n\n`
  })

  normalized = normalized.replace(/<Table([^>]*)>\s*([\s\S]*?)\s*<\/Table>/gi, (_match, attrs, body) => {
    const title = attribute(attrs, 'title') || attribute(attrs, 'caption')
    const options = { title, align: attribute(attrs, 'align'), width: attribute(attrs, 'width'), tableWidth: attribute(attrs, 'tableWidth'), columnWidths: attribute(attrs, 'columnWidths'), position: attribute(attrs, 'position'), imageWidth: attribute(attrs, 'imageWidth'), imageHeight: attribute(attrs, 'imageHeight'), minWidth: attribute(attrs, 'minWidth') }
    const properties = Object.entries(options).filter(([, value]) => value).map(([key, value]) => `${key}="${value.replace(/"/g, '&quot;')}"`).join(' ')
    return `\n\n::::table{${properties}}\n\n${body.trim()}\n\n::::\n\n`
  })

  for (const tag of ['Definition', 'Note', 'Example', 'Problem', 'Summary']) {
    const pattern = new RegExp(`<(${tag})([^>]*)>\\s*([\\s\\S]*?)\\s*<\\/${tag}>`, 'gi')
    normalized = normalized.replace(pattern, (_match, _name, attrs, body) => {
      const kind = tag.toLowerCase()
      const title = attribute(attrs, 'title')
      const number = attribute(attrs, 'number')
      const options = { title, number, image: attribute(attrs, 'image'), imageAlt: attribute(attrs, 'imageAlt'), imageCaption: attribute(attrs, 'imageCaption'), imageWidth: attribute(attrs, 'imageWidth'), imagePosition: attribute(attrs, 'imagePosition'), imageLayout: attribute(attrs, 'imageLayout'), imageNumber: attribute(attrs, 'imageNumber'), imageBorder: attribute(attrs, 'imageBorder') }
      const properties = Object.entries(options).filter(([, value]) => value).map(([key, value]) => `${key}="${value.replace(/"/g, '&quot;')}"`).join(' ')
      return `\n\n::::${kind}${properties ? `{${properties}}` : ''}\n\n${body.trim()}\n\n::::\n\n`
    })
  }

  normalized = normalized.replace(/<Formula([^>]*)>\s*([\s\S]*?)\s*<\/Formula>/gi, (_match, attrs, body) => {
    const label = attribute(attrs, 'label')
    const number = attribute(attrs, 'number')
    const legacyNumber = attribute(attrs, 'legacyNumber')
    const boxed = attribute(attrs, 'boxed')
    const bold = attribute(attrs, 'bold')
    const id = attribute(attrs, 'id')
    const latex = body.trim().replace(/^\$\$\s*/, '').replace(/\s*\$\$$/, '')
    const options = [label && `title="${label}"`, number && `number="${number}"`, legacyNumber && `legacyNumber="${legacyNumber}"`, id && `id="${id}"`, boxed && `boxed="${boxed}"`, bold && `bold="${bold}"`].filter(Boolean).join(' ')
    return `:::formula${options ? `{${options}}` : ''}\n$$\n${latex}\n$$\n:::`
  })

  return normalized.replace(/COURSECODEBLOCK(\d+)END/g, (_match, index) => fenced[Number(index)])
}

