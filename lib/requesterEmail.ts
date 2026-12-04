import { isAdmin, isEncoder, type AuthUser } from '@/lib/auth'
import { PENDING_CONFIRMATION_STATUS } from '@/lib/confirmation'
import { isValidEmail } from '@/lib/fillBlank'
import { BLANK_STATUS, VOID_STATUS } from '@/lib/blankJobOrder'
import type { DepartmentTicket } from '@/types'

// The address the confirmation email goes to. It can be given when the ticket is
// created, or added or changed later from the ticket page.

/** The API rejects a longer address with a 422. */
export const REQUESTER_EMAIL_MAX = 255

export const REQUESTER_EMAIL_HINT = 'The confirmation email goes here when the ticket is completed.'

export const INVALID_EMAIL_MESSAGE = 'Enter a valid email address.'

/** Message for a blank or malformed address, else null. Use `validateOptionalEmail` where blank is fine. */
export function validateRequesterEmail(value: string): string | null {
  const email = value.trim()
  if (!email) return 'Enter an email address.'
  if (email.length > REQUESTER_EMAIL_MAX) return `Email must be at most ${REQUESTER_EMAIL_MAX} characters.`
  return isValidEmail(email) ? null : INVALID_EMAIL_MESSAGE
}

/** Like `validateRequesterEmail`, but a blank value is fine. */
export function validateOptionalEmail(value: string): string | null {
  return value.trim() ? validateRequesterEmail(value) : null
}

type EditableTicket = Pick<DepartmentTicket, 'status' | 'department_id'>

/**
 * "Add email" / "Change": the people who can resend the confirmation (handling
 * department staff and Section Heads, never a Section Secretary), but at any stage
 * of a real ticket, not only while a confirmation is pending. A reserved (Blank)
 * or voided ticket has no requester yet.
 */
export function canEditRequesterEmail(ticket: EditableTicket, user: AuthUser | null | undefined): boolean {
  if (!user || isEncoder(user) || ticket.status === BLANK_STATUS || ticket.status === VOID_STATUS) return false
  return user.department_id === ticket.department_id || isAdmin(user)
}

/** The "Send the confirmation email now" choice only makes sense while a confirmation is waiting. */
export function canSendConfirmationNow(status: string): boolean {
  return status === PENDING_CONFIRMATION_STATUS
}

export const EMAIL_SAVED_MESSAGE = 'Requester email saved'
export const EMAIL_SAVED_AND_SENT_MESSAGE = 'Requester email saved and confirmation sent'
