import { toYmd } from '@/lib/consolidation'
import { formatDateTimeText } from '@/lib/format'
import type { HoldInfo } from '@/types'

// Putting a ticket on hold while it waits for parts (status "Pending"), and resuming it.

export const HOLD_REASON_MIN = 5
export const HOLD_REASON_MAX = 255
export const RESUME_NOTE_MAX = 255

/** The reason is required (5..255, 422 errors.reason). */
export function validateHoldReason(text: string): string | null {
  const length = text.trim().length
  if (length === 0) return 'Enter a reason.'
  if (length < HOLD_REASON_MIN) return `Reason must be at least ${HOLD_REASON_MIN} characters.`
  if (length > HOLD_REASON_MAX) return `Reason must be at most ${HOLD_REASON_MAX} characters.`
  return null
}

/** The expected date is optional, but not in the past (422 errors.expected_date). */
export function validateExpectedDate(value: string, today: Date = new Date()): string | null {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return 'Enter a valid date.'
  return value < toYmd(today) ? "The expected date can't be in the past." : null
}

/** The resume note is optional. */
export function validateResumeNote(text: string): string | null {
  return text.trim().length > RESUME_NOTE_MAX ? `Note must be at most ${RESUME_NOTE_MAX} characters.` : null
}

/** "2026-12-20" as "20 December 2026". */
function formatExpected(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** The banner on a Pending ticket: "On hold since <date> by <name>: <reason>. Expected <date>." */
export function holdBannerText(hold: HoldInfo): string {
  const by = hold.held_by?.name ? ` by ${hold.held_by.name}` : ''
  const expected = hold.expected_date ? ` Expected ${formatExpected(hold.expected_date)}.` : ''
  const reason = hold.reason.replace(/[.\s]+$/, '')
  return `On hold since ${formatDateTimeText(hold.held_at)}${by}: ${reason}.${expected}`
}

/** "On hold for 3 working days"; null when the API sent no count or it is 0. */
export function onHoldDaysText(days: number | null | undefined): string | null {
  if (typeof days !== 'number' || !Number.isFinite(days) || days <= 0) return null
  return `On hold for ${days} working ${days === 1 ? 'day' : 'days'}`
}
