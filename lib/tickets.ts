// lib/tickets.ts
import { api } from './api'
import type { CompletionResult, ConfirmationInfo, FalseAlarmInfo, ReopenInfo, TicketDetail, VoidInfo } from '@/types'
import { DEFAULT_JOB_ORDER_FORMAT, JOB_ORDER_FORMATS, type JobOrderFormat } from './jobOrderFormat'
import {
  buildListQuery,
  normalizeListResponse,
  RawTicketListResponse,
  TicketListParams,
  TicketListResult,
} from './ticketList'

export interface TicketComment {
  id: number
  comment: string
  user: { id: number; first_name: string; last_name: string }
  created_at: string
  updated_at: string
}

export interface CreateTicketDevice {
  type: string
  quantity: number
}

export interface CreateTicketPayload {
  service_department: number
  area_supervisor: string
  type_of_concern: string
  devices: CreateTicketDevice[]
  name_of_area: string
  remarks: string
  assigned_user: number
  /** Optional helpers (buddies) of the ticket; left out when none. At most BUDDY_CAP. */
  buddy_ids?: number[]
  priority: number
  requestor: string
  /** Where the confirmation email goes; left out when blank. */
  requestor_email?: string
}

type ListCounts = Pick<TicketListResult, 'statusCounts' | 'priorityCounts'>

async function fetchTicketList(
  endpoint: '/getDepartmentTickets' | '/getMyTickets',
  params: TicketListParams,
  counts?: ListCounts,
  signal?: AbortSignal
): Promise<TicketListResult> {
  // take_late, follow_up and help_needed are only for the department list.
  const sent =
    endpoint === '/getMyTickets' ? { ...params, take_late: false, follow_up: false, help_needed: false } : params
  const res = await api.get<RawTicketListResponse>(
    `${endpoint}?${buildListQuery(sent, counts).toString()}`,
    { signal }
  )
  return normalizeListResponse(res)
}

// `counts` is the previous result's counts; it only matters while the BE still
// uses label filters (see buildListQuery).
export function getDepartmentTickets(params: TicketListParams, counts?: ListCounts, signal?: AbortSignal) {
  return fetchTicketList('/getDepartmentTickets', params, counts, signal)
}

export function getMyTickets(params: TicketListParams, counts?: ListCounts, signal?: AbortSignal) {
  return fetchTicketList('/getMyTickets', params, counts, signal)
}

/**
 * Completes a ticket. Completion notes are required (10..2000, 422 errors.notes):
 * the ticket then waits for the requester's confirmation as "Pending Confirmation".
 */
export function markTicketComplete(ticketId: number, notes: string) {
  return api.post<{ message: string; result: { confirmation: CompletionResult } }>(
    `/tickets/${ticketId}/complete`,
    { notes: notes.trim() }
  )
}

/** Section Heads only: close a ticket waiting for confirmation on the requester's behalf (reason 5..500). */
export function closeTicketOnBehalf(ticketId: number, reason: string) {
  return api.post<{ message: string; result: { confirmation: ConfirmationInfo } }>(
    `/tickets/${ticketId}/confirmation/close`,
    { reason: reason.trim() }
  )
}

/**
 * Section Heads only: soft-deletes a ticket of any status (404 = unknown or already deleted,
 * 422 errors.reason = over 255). The reason is optional and left out when blank.
 */
export function deleteTicket(ticketId: number, reason?: string) {
  const trimmed = reason?.trim()
  return api.delete<{ success: true; message: string; result: Record<string, never> }>(
    `/tickets/${ticketId}`,
    trimmed ? { body: { reason: trimmed } } : undefined
  )
}

/** Sends the requester a new confirmation email with a fresh link (the old one stops working). */
export function resendConfirmation(ticketId: number) {
  return api.post<{ message: string; result: { confirmation: ConfirmationInfo } }>(
    `/tickets/${ticketId}/confirmation/resend`,
    {}
  )
}

/**
 * Adds or changes where the confirmation email goes (403 = not allowed, 404 = deleted,
 * 422 errors.requester_email = bad address). With `resend` and a confirmation pending, the
 * API also issues a new link and sends the email; otherwise it only saves.
 */
export function setRequesterEmail(ticketId: number, email: string, resend: boolean) {
  return api.patch<{
    success: true
    message: string
    result: { requester_email: string | null; confirmation: ConfirmationInfo | null }
  }>(`/tickets/${ticketId}/requester-email`, { requester_email: email.trim(), resend })
}

/**
 * Section Heads only: hands a started ticket to someone else. The reason is optional and left
 * out when blank. 403 = not a head, 404 = deleted, 409 = Open (use Assign) or not changeable,
 * 422 errors.user_id = not active staff of the department, or the same person.
 */
export function changeAssignee(ticketId: number, userId: number, reason?: string) {
  const trimmed = reason?.trim()
  return api.patch<{ success: true; message: string; result: { ticket: TicketDetail } }>(
    `/tickets/${ticketId}/assignee`,
    trimmed ? { user_id: userId, reason: trimmed } : { user_id: userId }
  )
}

/**
 * Puts a Processing or Overdue ticket on hold while it waits for parts. The reason is required
 * (5..255); the expected date (YYYY-MM-DD, not in the past) is left out when blank. 409 = it can't
 * be put on hold in its status. Returns the updated ticket.
 */
export function holdTicket(ticketId: number, reason: string, expectedDate?: string) {
  const body: { reason: string; expected_date?: string } = { reason: reason.trim() }
  if (expectedDate) body.expected_date = expectedDate
  return api.post<{ success: true; message: string; result: { ticket: TicketDetail } }>(`/tickets/${ticketId}/hold`, body)
}

/** Takes a Pending ticket back to work (Processing, or Overdue if past due). The note is optional. */
export function resumeTicket(ticketId: number, note?: string) {
  const trimmed = note?.trim()
  return api.post<{ success: true; message: string; result: { ticket: TicketDetail } }>(
    `/tickets/${ticketId}/resume`,
    trimmed ? { note: trimmed } : {}
  )
}

export function assignTicket(ticketId: number, userId: number, buddyIds: number[] = []) {
  return api.post(`/tickets/${ticketId}/assign`, buddyIds.length ? { user_id: userId, buddy_ids: buddyIds } : { user_id: userId })
}

// "Take ticket": any employee of the handling department may self-assign.
// The BE has no dedicated endpoint, so this is assign with the caller's own id.
export function takeTicket(ticketId: number, userId: number) {
  return assignTicket(ticketId, userId)
}

/** Rejects an untaken request. 409 = it was taken, completed or already rejected; 422 errors.reason = bad reason. */
export function markFalseAlarm(ticketId: number, reason: string) {
  return api.post<{ message: string; result: { false_alarm: FalseAlarmInfo } }>(
    `/tickets/${ticketId}/false-alarm`,
    { reason: reason.trim() }
  )
}

/**
 * Reserves the next ticket number as a Blank ticket (no body). IT department
 * staff and Section Heads only: 403 otherwise, and Section Secretaries are read-only. Every
 * call burns a number, so callers must not repeat it on a double click.
 */
export function createBlankJobOrder() {
  return api.post<{ result: { ticket: { id: number; ticket_number: string; status: string }; job_order_url?: string } }>(
    '/tickets/blank-job-order',
    {}
  )
}

/** Cancels a Blank ticket. 409 = it isn't Blank (anymore); 422 errors.reason = not 5..255 characters. */
export function voidTicket(ticketId: number, reason: string) {
  return api.post<{ result: { ticket: { id: number; status: string }; void: VoidInfo } }>(
    `/tickets/${ticketId}/void`,
    { reason: reason.trim() }
  )
}

/** Section Heads only. The reason is optional; 409 = it isn't a false alarm (anymore), 403 = not a head. */
export function reopenTicket(ticketId: number, reason?: string) {
  const trimmed = reason?.trim()
  return api.post<{ message: string; result: { reopened: ReopenInfo } }>(
    `/tickets/${ticketId}/reopen`,
    trimmed ? { reason: trimmed } : {}
  )
}

export function getTicketComments(ticketId: number, signal?: AbortSignal) {
  return api.get<{ result: { comments: TicketComment[] } }>(`/tickets/${ticketId}/comments`, { signal })
}

export function addTicketComment(ticketId: number, comment: string) {
  return api.post<{ result: { comment: TicketComment } }>(`/tickets/${ticketId}/comments`, { comment })
}

export function updateTicketComment(ticketId: number, commentId: number, comment: string) {
  // ticketId is unused by the route (PATCH /tickets/comments/{comment}) but kept
  // so callers don't change.
  return api.patch<{ result: { comment: TicketComment } }>(
    `/tickets/comments/${commentId}`,
    { comment }
  )
}

export function getTicket(ticketId: number, signal?: AbortSignal) {
  return api.get<{ result: { ticket: TicketDetail } }>(`/tickets/${ticketId}`, { signal })
}

// Author or admin only (403 otherwise). TODO(BE-phase2): endpoint not live yet.
export function deleteTicketComment(commentId: number) {
  return api.delete<{ result: Record<string, never> }>(`/tickets/comments/${commentId}`)
}

export function createTicket(payload: CreateTicketPayload) {
  return api.post<{ message: string }>('/saveRequestTicketIT', payload)
}

export interface AccomplishmentReportResult {
  blob: Blob
  filename: string
}

const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export interface ReportSignatory {
  id: number
  name: string
  title: string
  is_default: boolean
  status: boolean
}

/** A saved signatory by id, or a one-off name + title (the BE needs both). Omit for the default. */
export type SignatoryChoice = { id: number } | { name: string; title: string }

export const SIGNATORY_MAX_LENGTH = 255

// Active signatories only, default first. Open to any logged-in user.
export function getReportSignatories(signal?: AbortSignal) {
  return api.get<{ result: { signatories: ReportSignatory[] } }>('/report-signatories', { signal })
}

// userId is admin-only on the BE (a non-admin passing another id gets 403).
export async function downloadAccomplishmentReport(
  dateFrom: string,
  dateTo: string,
  signal?: AbortSignal,
  userId?: number,
  signatory?: SignatoryChoice
): Promise<AccomplishmentReportResult> {
  const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo })
  if (userId) query.set('user_id', String(userId))
  if (signatory) {
    if ('id' in signatory) {
      query.set('signatory_id', String(signatory.id))
    } else {
      query.set('signatory_name', signatory.name)
      query.set('signatory_title', signatory.title)
    }
  }
  const { blob, filename } = await api.getBlob(
    `/reports/accomplishment?${query.toString()}`,
    DOCX_MIME,
    { signal }
  )
  if (!filename) {
    // A proxy can strip Content-Disposition; the file itself is still good.
    console.warn('Content-Disposition missing from the report response; using a generic filename.')
  }
  return { blob, filename: filename ?? `accomplishment-report_${dateFrom}_${dateTo}.docx` }
}

/**
 * The filled IT Job Order form for a ticket, as Excel or PDF. The format is
 * always sent explicitly (so the client and API can't disagree about the
 * default); an unknown one is a 422 errors.format. 409 = a false-alarm or
 * Engineering ticket has none; 403 = not handling-department staff or a
 * Section Head. The filename and extension come from Content-Disposition.
 */
export async function downloadJobOrder(
  ticketId: number,
  signal?: AbortSignal,
  ticketNumber?: string,
  format: JobOrderFormat = DEFAULT_JOB_ORDER_FORMAT
): Promise<AccomplishmentReportResult> {
  const { mime, ext } = JOB_ORDER_FORMATS[format]
  const { blob, filename } = await api.getBlob(
    `/tickets/${ticketId}/job-order?${new URLSearchParams({ format })}`,
    mime,
    { signal }
  )
  if (!filename) {
    // A proxy can strip Content-Disposition; the file itself is still good.
    console.warn('Content-Disposition missing from the job order response; using a generic filename.')
  }
  return { blob, filename: filename ?? `JO ${ticketNumber ?? ticketId}.${ext}` }
}

export interface Designation {
  id: number
  department_id: number
  designation: string
  status: boolean
}
 
export function getDesignations(departmentId: number) {
  const query = new URLSearchParams({ department_id: String(departmentId) })
  return api.get<{ result: { designations: Designation[] } }>(`/designations?${query.toString()}`)
}
 
export function createDesignation(departmentId: number, designation: string) {
  return api.post<{ result: { designation: Designation } }>('/designations', {
    department_id: departmentId,
    designation,
  })
}