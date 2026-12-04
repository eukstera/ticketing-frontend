import { isAdmin, type AuthUser } from '@/lib/auth'
import type { DepartmentTicket } from '@/types'

// A Section Head can hand a started ticket to someone else (the person who took it
// is not always the one who did the work). Open tickets use Assign instead.

/** The API rejects a longer reason with a 422. */
export const ASSIGNEE_REASON_MAX = 255

const CHANGEABLE_STATUSES = ['In-progress', 'Overdue', 'Pending Confirmation', 'Completed']

/** Section Heads only, on In-progress, Overdue, Pending Confirmation and Completed tickets. */
export function canChangeAssignee(ticket: Pick<DepartmentTicket, 'status'>, user: AuthUser | null | undefined): boolean {
  return isAdmin(user) && CHANGEABLE_STATUSES.includes(ticket.status)
}

/** On a finished ticket the credit moves too, so the dialog says so. */
export function creditsMove(status: string): boolean {
  return status === 'Pending Confirmation' || status === 'Completed'
}

export const CREDIT_NOTE =
  "The work is credited to the new person: Completed by and the Accomplishment Report change. The requester's confirmation is not affected."

/** The reason is optional; when given it may be at most 255 characters. */
export function validateAssigneeReason(text: string): string | null {
  return text.trim().length > ASSIGNEE_REASON_MAX ? `Reason must be at most ${ASSIGNEE_REASON_MAX} characters.` : null
}
