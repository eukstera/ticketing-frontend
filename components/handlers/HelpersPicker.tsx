// components/handlers/HelpersPicker.tsx
import { Users } from 'lucide-react'
import Field from '@/components/ui/Field'
import type { Employee } from '@/lib/employees'
import { BUDDY_CAP } from '@/lib/handlers'

/** Drops the lead from the picked helpers (the lead can never be their own helper). */
export function withoutLead(ids: number[], leadId: number | null | undefined): number[] {
  return leadId == null ? ids : ids.filter(id => id !== leadId)
}

interface Props {
  /** The id of the control: the form focuses it on a 422 (default f-buddy_ids). */
  id?: string
  employees: Employee[]
  value: number[]
  onChange: (ids: number[]) => void
  /** The lead (Personnel Assigned) is not offered. */
  leadId?: number | null
  /** The employees are still loading. */
  loading?: boolean
  disabled?: boolean
  /** The API's 422 message for buddy_ids / buddy_ids.N. */
  error?: string
  label?: string
}

/**
 * Optional multi-select of department staff to add as helpers (buddies) of a new or handed-over ticket.
 * Up to BUDDY_CAP; at the cap the unpicked people are disabled and a hint says why.
 */
export default function HelpersPicker({
  id = 'f-buddy_ids',
  employees,
  value,
  onChange,
  leadId,
  loading = false,
  disabled = false,
  error,
  label = 'Helpers (optional)',
}: Props) {
  const options = employees.filter(e => e.id !== leadId)
  const picked = withoutLead(value, leadId)
  const atCap = picked.length >= BUDDY_CAP

  function toggle(personId: number) {
    onChange(picked.includes(personId) ? picked.filter(i => i !== personId) : atCap ? picked : [...picked, personId])
  }

  return (
    <Field
      id={id}
      icon={Users}
      label={label}
      error={error}
      hint={
        atCap
          ? `You can add at most ${BUDDY_CAP} helpers.`
          : `They work this ticket with the lead, with the same rights. Up to ${BUDDY_CAP}. ${picked.length} selected.`
      }
    >
      {control => (
        <div
          id={control.id}
          role="group"
          aria-label={label}
          aria-describedby={control['aria-describedby']}
          tabIndex={-1}
          className={`max-h-44 overflow-y-auto rounded-lg border bg-white p-1 ${
            control['aria-invalid'] ? 'border-red-400' : 'border-gray-300'
          }`}
        >
          {loading ? (
            <p className="px-2 py-2 text-sm text-gray-500">Loading…</p>
          ) : options.length === 0 ? (
            <p className="px-2 py-2 text-sm text-gray-500">No personnel available</p>
          ) : (
            options.map(person => {
              const checked = picked.includes(person.id)
              const blocked = disabled || (!checked && atCap)
              return (
                <label
                  key={person.id}
                  className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                    blocked ? 'cursor-not-allowed text-gray-400' : 'cursor-pointer text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={blocked}
                    onChange={() => toggle(person.id)}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
                  />
                  <span className="min-w-0 truncate">
                    {person.first_name} {person.last_name}
                  </span>
                </label>
              )
            })
          )}
        </div>
      )}
    </Field>
  )
}
