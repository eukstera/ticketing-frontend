import { isApiError } from '@/lib/api'
import { isEncoder, type AuthUser } from '@/lib/auth'
import { isPendingConfirmation } from '@/lib/confirmation'
import { STATUS_ID, isStatus } from '@/lib/statuses'
import { getTicket, markTicketComplete } from '@/lib/tickets'
import type { CompletionResult, DepartmentTicket } from '@/types'

/**
 * Only the member who took the ticket may complete it: no bypass for heads or
 * other staff, and none on an untaken ticket (the API answers 403).
 */
export function canCompleteTicket(
  ticket: Pick<DepartmentTicket, 'status' | 'assigned_activity'>,
  user: AuthUser | null | undefined
): boolean {
  return !!user && !isEncoder(user) && isStatus(ticket, STATUS_ID.IN_PROGRESS) && ticket.assigned_activity?.user_id === user.id
}

/** How long a completion may run before the dialog tells staff it is still saving. */
export const SLOW_COMPLETE_MS = 5000

export const SLOW_COMPLETE_HINT =
  "Still saving. The requester's confirmation email is being sent; please keep this window open."

/** No answer came back (offline, dropped connection) or a gateway gave up waiting. Never a 4xx. */
function isLostResponse(err: unknown): boolean {
  if (isApiError(err)) return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504
  return err instanceof TypeError
}

/**
 * Completes a ticket. The server may send the confirmation email before it answers
 * (unless mail is queued), so a slow save can drop the response although the ticket
 * was completed. When the
 * response is lost, ask the server what the ticket is now: "Pending Confirmation"
 * means it went through. Anything else rethrows the original error.
 */
export async function completeTicket(
  ticketId: number,
  notes: string
): Promise<{ confirmation: Pick<CompletionResult, 'requester_email' | 'mail'> | null }> {
  try {
    const res = await markTicketComplete(ticketId, notes)
    return { confirmation: res.result?.confirmation ?? null }
  } catch (err) {
    if (!isLostResponse(err)) throw err
    let ticket
    try {
      ticket = (await getTicket(ticketId)).result.ticket
    } catch {
      throw err
    }
    if (!isPendingConfirmation(ticket.status.label)) throw err
    return { confirmation: ticket.confirmation ?? null }
  }
}
