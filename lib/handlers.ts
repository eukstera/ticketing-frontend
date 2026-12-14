import { api, isApiError } from '@/lib/api'
import { isAdmin, type AuthUser } from '@/lib/auth'
import { STATUS_ID, isStatus, type HasStatus } from '@/lib/statuses'
import type { HelpRequest, TicketDetail } from '@/types'

// The buddy system: a ticket has one lead (the assignee) plus up to BUDDY_CAP buddies.
// Buddies have the lead's rights. The lead can ask the department for help; the first
// staff member to accept becomes a buddy. The Section Head adds and removes buddies.

export const BUDDY_CAP = 5
export const HELP_NOTE_MAX = 255

/** A list row or the detail, whichever the caller has. The API's is_lead / is_buddy win when present. */
export interface HandlerTicket {
  status: string | { id: number; label: string }
  status_id?: number
  department_id?: number
  /** The detail has an object; list rows carry the name (and department_id). */
  department?: { id: number } | string
  is_lead?: boolean
  is_buddy?: boolean
  assignee?: { id: number } | null
  assigned_activity?: { user_id: number } | null
  handlers?: { id: number; role: 'lead' | 'buddy' }[]
  open_help_request?: HelpRequest | boolean | null
}

type UserRef = Pick<AuthUser, 'id'> | null | undefined

function hasStatus(ticket: HandlerTicket, ...ids: number[]): boolean {
  const s = ticket.status
  const ref: HasStatus = typeof s === 'string' ? { status: s, status_id: ticket.status_id } : { status: s.label, status_id: s.id }
  return isStatus(ref, ...ids)
}

function departmentOf(ticket: HandlerTicket): number | undefined {
  return (typeof ticket.department === 'object' ? ticket.department.id : undefined) ?? ticket.department_id
}

export function isLead(ticket: HandlerTicket, user: UserRef): boolean {
  if (!user) return false
  if (typeof ticket.is_lead === 'boolean') return ticket.is_lead
  const fromHandlers = ticket.handlers?.find(h => h.role === 'lead')
  if (fromHandlers) return fromHandlers.id === user.id
  return (ticket.assignee?.id ?? ticket.assigned_activity?.user_id) === user.id
}

export function isBuddy(ticket: HandlerTicket, user: UserRef): boolean {
  if (!user) return false
  if (typeof ticket.is_buddy === 'boolean') return ticket.is_buddy
  return !!ticket.handlers?.some(h => h.role === 'buddy' && h.id === user.id)
}

/** The lead or a buddy: the people who may hold, resume, complete, comment and reply. */
export function canHandle(ticket: HandlerTicket, user: UserRef): boolean {
  return isLead(ticket, user) || isBuddy(ticket, user)
}

/** The statuses a help request is allowed on: In-progress, Overdue, Pending. */
export function helpAllowedStatus(ticket: HandlerTicket): boolean {
  return hasStatus(ticket, STATUS_ID.IN_PROGRESS, STATUS_ID.OVERDUE, STATUS_ID.PENDING)
}

function hasOpenRequest(ticket: HandlerTicket): boolean {
  return !!ticket.open_help_request
}

/** Only the lead, on an allowed status, with no request already open. */
export function canRequestHelp(ticket: HandlerTicket, user: UserRef): boolean {
  return isLead(ticket, user) && helpAllowedStatus(ticket) && !hasOpenRequest(ticket)
}

/** The lead, or a Section Head of the department, can withdraw the open request. */
export function canCancelHelp(
  ticket: HandlerTicket,
  user: (Pick<AuthUser, 'id' | 'role'> & { department_id?: number }) | null | undefined
): boolean {
  if (!hasOpenRequest(ticket)) return false
  return isLead(ticket, user) || canManageBuddies(ticket, user as AuthUser | null | undefined)
}

/**
 * Any staff of the handling department (Section Heads and the Section Secretary too) who is not
 * already working the ticket. The API has the final say (409 once someone accepted).
 */
export function canAcceptHelp(
  ticket: HandlerTicket,
  user: (Pick<AuthUser, 'id'> & { department_id?: number }) | null | undefined
): boolean {
  if (!user || !hasOpenRequest(ticket) || canHandle(ticket, user)) return false
  const dept = departmentOf(ticket)
  return dept === undefined || user.department_id === undefined || dept === user.department_id
}

/** Section Heads of the handling department add and remove buddies. */
export function canManageBuddies(
  ticket: HandlerTicket,
  user: (AuthUser & { department_id?: number }) | null | undefined
): boolean {
  if (!user || !isAdmin(user)) return false
  const dept = departmentOf(ticket)
  return dept === undefined || dept === user.department_id
}

/** A buddy can leave; the lead cannot (they hand over with Change assignee). */
export function canLeave(ticket: HandlerTicket, user: UserRef): boolean {
  return isBuddy(ticket, user) && !isLead(ticket, user)
}

/** Whether another buddy still fits. */
export function hasBuddyRoom(ticket: Pick<TicketDetail, 'handlers'>): boolean {
  return (ticket.handlers ?? []).filter(h => h.role === 'buddy').length < BUDDY_CAP
}

/** The note is optional. */
export function validateHelpNote(text: string): string | null {
  return text.trim().length > HELP_NOTE_MAX ? `Note must be at most ${HELP_NOTE_MAX} characters.` : null
}

// ---- Messages ----

export const HELP_STATUS_MESSAGE = 'Help can only be requested on Processing, Overdue or Pending tickets'
export const HELP_ALREADY_OPEN_MESSAGE = 'A help request is already open on this ticket.'
export const HELP_ACCEPTED_MESSAGE = 'Someone already accepted'
export const BUDDY_CAP_MESSAGE = `A ticket can have at most ${BUDDY_CAP} buddies.`

/** The two 409s of a help request: told apart by the server's words ("already open" vs a status). */
export function requestHelpErrorMessage(err: unknown): string | null {
  if (!isApiError(err)) return null
  if (err.status === 409) return /already|open/i.test(err.message) && err.fromServer ? HELP_ALREADY_OPEN_MESSAGE : HELP_STATUS_MESSAGE
  if (err.status === 422) return HELP_STATUS_MESSAGE
  return null
}

/**
 * 409 on accept. "Someone already accepted this request." keeps the short toast; the other
 * 409s ("This help request is no longer open.", the buddy cap) show the server's own text.
 */
export function acceptHelpErrorMessage(err: unknown): string | null {
  if (!isApiError(err) || err.status !== 409) return null
  if (err.fromServer && err.message && !/already accepted/i.test(err.message)) return err.message
  return HELP_ACCEPTED_MESSAGE
}

/** 422 on add: the cap or an ineligible person. The server's own text is kept when it has one. */
export function addBuddyErrorMessage(err: unknown): string | null {
  if (!isApiError(err) || err.status !== 422) return null
  if (err.fromServer && err.message) return err.message
  return err.errors?.user_id?.[0] ?? BUDDY_CAP_MESSAGE
}

export function isAlreadyAccepted(err: unknown): boolean {
  return isApiError(err) && err.status === 409
}

// ---- API ----

/** What each mutation returns: the full ticket (handlers included), so the UI swaps its state without a refetch. */
type TicketResult = { success: true; message: string; result: { ticket: TicketDetail } }

async function ticketOf(request: Promise<TicketResult>): Promise<TicketDetail> {
  return (await request).result.ticket
}

/** Lead only. 409 = one is already open, or the status doesn't allow it. */
export function requestHelp(ticketId: number, note?: string): Promise<TicketDetail> {
  const trimmed = note?.trim()
  return ticketOf(api.post<TicketResult>(`/tickets/${ticketId}/help-requests`, trimmed ? { note: trimmed } : {}))
}

/** The lead withdraws their open request. */
export function cancelHelpRequest(ticketId: number, requestId: number): Promise<TicketDetail> {
  return ticketOf(api.delete<TicketResult>(`/tickets/${ticketId}/help-requests/${requestId}`))
}

/** The first to accept becomes a buddy; 409 "Someone already accepted" for the rest. */
export function acceptHelpRequest(requestId: number): Promise<TicketDetail> {
  return ticketOf(api.post<TicketResult>(`/help-requests/${requestId}/accept`, {}))
}

/** Section Head. 422 once the cap is reached. */
export function addBuddy(ticketId: number, userId: number): Promise<TicketDetail> {
  return ticketOf(api.post<TicketResult>(`/tickets/${ticketId}/buddies`, { user_id: userId }))
}

/** Section Head removes a buddy, or a buddy removes themselves. */
export function removeBuddy(ticketId: number, userId: number): Promise<TicketDetail> {
  return ticketOf(api.delete<TicketResult>(`/tickets/${ticketId}/buddies/${userId}`))
}

/** The department's open help requests (for a banner). */
export interface OpenHelpItem {
  id: number
  ticket_id: number
  ticket_number: string
  note: string | null
  requested_by: string | { id: number; name: string } | null
  created_at: string
}

export async function fetchOpenHelpRequests(signal?: AbortSignal): Promise<OpenHelpItem[]> {
  const res = await api.get<{ result?: { help_requests?: OpenHelpItem[] } | OpenHelpItem[] }>('/help-requests/open', { signal })
  const r = res.result
  if (Array.isArray(r)) return r
  return Array.isArray(r?.help_requests) ? r.help_requests : []
}

