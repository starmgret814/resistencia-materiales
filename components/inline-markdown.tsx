import type { ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { visit } from 'unist-util-visit'

export function rehypeClassifyGreekMath() {
  return (tree: unknown) => {
    const greek = /[\u0370-\u03ff\u1f00-\u1fff]/u
    visit(tree as never, 'element', (node: any) => {
      const classes = Array.isArray(node.properties?.className) ? node.properties.className : []
      if (!classes.includes('mathnormal')) return
      const text = (node.children || []).map((child: any) => child.type === 'text' ? child.value : '').join('')
      if (greek.test(text) && !classes.includes('technical-math-greek')) classes.push('technical-math-greek')
    })
  }
}

export function InlineMarkdown({ children }: { children: string }) {
  return <ReactMarkdown
    remarkPlugins={[remarkMath]}
    rehypePlugins={[rehypeKatex, rehypeClassifyGreekMath]}
    components={{ p: ({ children: content }) => <>{content}</> }}
  >
    {children}
  </ReactMarkdown>
}

// Text props stay literal unless they contain math; existing React nodes pass through.
export function MathText({ children }: { children: ReactNode }) {
  return typeof children === 'string' && children.includes('$')
    ? <InlineMarkdown>{children}</InlineMarkdown>
    : <>{children}</>
}
