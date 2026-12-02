import { Select } from '@base-ui/react/select'
import { Check, ChevronDown } from 'lucide-react'
import type { RefObject } from 'react'

export interface EditorSelectOption { value: string; label: string; disabled?: boolean }

export default function EditorSelect({ label, accessibleLabel, value, options, disabled, onChange, onOpenChange, portalContainer, autoFocus }: {
  label: string; accessibleLabel: string; value: string; options: EditorSelectOption[]; disabled?: boolean
  onChange: (value: string) => void; onOpenChange: (open: boolean) => void
  portalContainer?: RefObject<HTMLElement | null>
  autoFocus?: boolean
}) {
  return <div className="editor-select-field">
    <Select.Root value={value} items={options} disabled={disabled} modal={false}
      onValueChange={next => { if (next !== null) onChange(next) }} onOpenChange={onOpenChange}>
      <Select.Label className="editor-select-label">{label}</Select.Label>
      <Select.Trigger className="editor-select-trigger" aria-label={accessibleLabel} data-modal-autofocus={autoFocus || undefined}>
        <Select.Value className="editor-select-value" />
        <Select.Icon><ChevronDown size={17} aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portalContainer}>
        <Select.Positioner className="editor-select-positioner" align="start" sideOffset={6} alignItemWithTrigger={false}>
          <Select.Popup className="editor-select-popup" data-editor-select-popup>
            <Select.List className="editor-select-list">
              {options.map(option => <Select.Item key={option.value} value={option.value} disabled={option.disabled} className="editor-select-option">
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator className="editor-select-check"><Check size={16} aria-hidden="true" /></Select.ItemIndicator>
              </Select.Item>)}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  </div>
}
