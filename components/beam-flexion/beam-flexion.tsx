'use client'

import { useEffect, useRef } from 'react'
import 'katex/dist/katex.min.css'
import katexStyles from 'katex/dist/katex.min.css?inline'
import beamStyles from './beam-flexion.css?inline'
import { beamTemplate } from './beam-template'
import { mountBeamFlexion } from './beam-runtime.js'

export default function BeamFlexion({ title }: { title?: string }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = host.current
    if (!container) return
    const root = container.shadowRoot ?? container.attachShadow({ mode: 'open' })
    const style = container.ownerDocument.createElement('style')
    style.textContent = katexStyles + beamStyles
    const template = container.ownerDocument.createElement('template')
    template.innerHTML = beamTemplate
    root.replaceChildren(style, template.content)
    const unmount = mountBeamFlexion(root)
    return () => {
      unmount()
      root.replaceChildren()
    }
  }, [])

  return <div ref={host} role="region" aria-label={title || 'Calculadora de vigas en flexión asimétrica'} />
}
