import { formatDuration } from '@/lib/format'
import { STATUS_ID, isStatus, type HasStatus } from '@/lib/statuses'
import type { TicketClocks } from '@/types'

// The "time to take" clock: an Open ticket should be taken within a few working hours.
// The API counts the working time; this only words it.

export type TakeState =
  | { kind: 'within'; label: string }
  | { kind: 'late'; label: 'Late to take'; detail: string | null }

function isNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * What to show on an Open ticket (a remainder of exactly 0 is not late; once late outside
 * working hours the API keeps it at 0 and says is_take_late, so "late by" needs a negative one): "Take within 2h 10m" (working time left) or a
 * "Late to take" with how late. null for any other status, or when the API sent no clock.
 */
export function takeState(ticket: HasStatus & TicketClocks): TakeState | null {
  if (!isStatus(ticket, STATUS_ID.OPEN)) return null
  const left = ticket.take_remaining_minutes
  if (ticket.is_take_late || (isNumber(left) && left < 0)) {
    return { kind: 'late', label: 'Late to take', detail: isNumber(left) && left < 0 ? `late by ${formatDuration(-left)}` : null }
  }
  if (!isNumber(left)) return null
  return { kind: 'within', label: `Take within ${formatDuration(left)}` }
}

/** "Taken in 5h 20m" with "(late)" when it was taken late; null until taken or without the number. */
export function takenText(ticket: { take_minutes?: number | null; was_take_late?: boolean | null }): string | null {
  if (!isNumber(ticket.take_minutes)) return null
  return `Taken in ${formatDuration(ticket.take_minutes)}${ticket.was_take_late ? ' (late)' : ''}`
}

/** "N working days on hold"; null for 0 or no number. */
export function heldDaysText(days: number | null | undefined): string | null {
  if (!isNumber(days) || days <= 0) return null
  return `${days} working ${days === 1 ? 'day' : 'days'} on hold`
}
