import { isApiError } from '@/lib/api'
import { isAdmin, type AuthUser } from '@/lib/auth'

/** The API rejects a longer reason with a 422. */
export const DELETE_REASON_MAX = 255

/** Shown in the delete dialog when the API says 404. */
export const ALREADY_DELETED_MESSAGE = "This ticket was already deleted or doesn't exist."

/** Shown on the ticket page when the ticket is gone. */
export const TICKET_GONE_TITLE = "This ticket was deleted or doesn't exist."

/** Toast on the ticket list when an action meets a deleted ticket. */
export const TICKET_GONE_TOAST = 'That ticket was deleted.'

/** Section Heads only (Section Secretaries are read-only; the API answers 403 for everyone else). */
export function canDeleteTicket(user: AuthUser | null | undefined): boolean {
  return isAdmin(user)
}

/** The reason is optional; when given it may be at most 255 characters. */
export function validateDeleteReason(text: string): string | null {
  return text.trim().length > DELETE_REASON_MAX ? `Reason must be at most ${DELETE_REASON_MAX} characters.` : null
}

/** A 404 on a ticket action: it was deleted (or never existed) since the page loaded. */
export function isTicketGone(err: unknown): boolean {
  return isApiError(err) && err.status === 404
}
