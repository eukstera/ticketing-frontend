// components/SoundPicker.tsx
'use client'

import { Play } from 'lucide-react'
import Field, { fieldClass } from '@/components/ui/Field'
import { BUILTIN_SOUNDS, previewSound } from '@/lib/alarm'
import type { RingtoneOption } from '@/lib/ringtones'
import { btnSecondary, btnSm } from '@/lib/styles'

/** The built-in sounds plus the active uploads, as a list of picks. */
export function soundChoices(uploads: RingtoneOption[]): { key: string; name: string; group: 'Built-in' | 'Uploaded' }[] {
  return [
    ...BUILTIN_SOUNDS.map(b => ({ key: b.key, name: b.name, group: 'Built-in' as const })),
    ...uploads
      .filter(u => u.type === 'uploaded' && u.active)
      .map(u => ({ key: u.key, name: u.name, group: 'Uploaded' as const })),
  ]
}

/** A sound dropdown with a Preview button next to it. */
export default function SoundPicker({
  id,
  label,
  value,
  onChange,
  uploads,
  volume,
  disabled,
  error,
  hint,
  defaultLabel,
  fallbackKey,
}: {
  id: string
  label: string
  value: string
  onChange: (key: string) => void
  uploads: RingtoneOption[]
  /** 0-100; the preview plays at this level. */
  volume?: number
  disabled?: boolean
  error?: string
  hint?: string
  /** What the Preview button plays while the "" option is selected (the sound that would apply). */
  fallbackKey?: string
  /** Adds a first option with an empty value ("") meaning no choice of one's own, e.g. "Use department default". */
  defaultLabel?: string
}) {
  const choices = soundChoices(uploads)
  const builtin = choices.filter(c => c.group === 'Built-in')
  const uploaded = choices.filter(c => c.group === 'Uploaded')
  // A pick that is no longer offered (a deactivated upload) stays visible until changed.
  const missing = value && !choices.some(c => c.key === value)
  const toPlay = value || fallbackKey

  return (
    <Field id={id} label={label} error={error} hint={hint}>
      {control => (
        <div className="flex items-center gap-2">
          <select
            {...control}
            value={value}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            className={fieldClass(!!error)}
          >
            {defaultLabel && <option value="">{defaultLabel}</option>}
            {missing && <option value={value}>Removed sound (the default plays)</option>}
            <optgroup label="Built-in">
              {builtin.map(c => (
                <option key={c.key} value={c.key}>
                  {c.name}
                </option>
              ))}
            </optgroup>
            {uploaded.length > 0 && (
              <optgroup label="Uploaded">
                {uploaded.map(c => (
                  <option key={c.key} value={c.key}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
          <button
            type="button"
            onClick={() => void previewSound(toPlay!, volume)}
            disabled={!toPlay}
            aria-label={`Preview ${label.toLowerCase()}`}
            className={`${btnSecondary} ${btnSm} whitespace-nowrap shrink-0`}
          >
            <Play size={12} aria-hidden="true" />
            Preview
          </button>
        </div>
      )}
    </Field>
  )
}
