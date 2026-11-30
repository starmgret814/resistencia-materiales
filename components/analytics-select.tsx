/**
 * Custom accessible Select component.
 * Renders a styled dropdown with listbox pattern — no native <select> appearance.
 * Uses .an-select-* CSS classes from analytics.css.
 */
import { useEffect, useRef, useState, useId } from 'react'
import { ChevronDown } from 'lucide-react'

export interface SelectOption<T extends string = string> {
  value: T
  label: string
}

interface SelectProps<T extends string> {
  options: SelectOption<T>[]
  value: T
  onChange: (value: T) => void
  'aria-label'?: string
  disabled?: boolean
  id?: string
}

export function Select<T extends string>({ options, value, onChange, 'aria-label': ariaLabel, disabled, id: propId }: SelectProps<T>) {
  const uid = useId()
  const id = propId || uid
  const listboxId = `${id}-listbox`
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState<T>(value)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listboxRef = useRef<HTMLUListElement>(null)
  const selected = options.find(o => o.value === value)

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (event: MouseEvent) => {
      if (!triggerRef.current?.closest('.an-select')?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Focus the selected item when opening
  useEffect(() => {
    if (open) {
      setFocused(value)
      // Scroll into view
      requestAnimationFrame(() => {
        listboxRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
      })
    }
  }, [open])

  const choose = (val: T) => {
    onChange(val)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return
    const index = options.findIndex(o => o.value === focused)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!open) { setOpen(true); return }
      const next = Math.min(index + 1, options.length - 1)
      setFocused(options[next].value)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!open) { setOpen(true); return }
      const next = Math.max(index - 1, 0)
      setFocused(options[next].value)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (open) choose(focused)
      else setOpen(true)
    } else if (event.key === 'Escape') {
      setOpen(false)
      triggerRef.current?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      setFocused(options[0].value)
    } else if (event.key === 'End') {
      event.preventDefault()
      setFocused(options[options.length - 1].value)
    }
  }

  return (
    <div className={`an-select${open ? ' is-open' : ''}${disabled ? ' is-disabled' : ''}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        className="an-select-trigger"
        onClick={() => !disabled && setOpen(prev => !prev)}
        onKeyDown={onKeyDown}
      >
        <span className="an-select-value">{selected?.label ?? ''}</span>
        <ChevronDown size={14} className="an-select-chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={listboxRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="an-select-listbox"
        >
          {options.map(option => (
            <li
              key={option.value}
              role="option"
              aria-selected={option.value === value}
              data-focused={option.value === focused || undefined}
              className={`an-select-option${option.value === value ? ' is-selected' : ''}${option.value === focused ? ' is-focused' : ''}`}
              onMouseEnter={() => setFocused(option.value)}
              onMouseDown={event => { event.preventDefault(); choose(option.value) }}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
