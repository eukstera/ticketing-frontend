'use client'

import Link from 'next/link'
import { Ban, Mail, Pause, Pencil, Play, Printer, RotateCcw, UserCheck, XCircle } from 'lucide-react'
import { DepartmentTicket } from '@/types'
import { STATUS_ID, isStatus } from '@/lib/statuses'
import { useUser } from '@/hooks/useUser'
import { isEncoder } from '@/lib/auth'
import { canAssign } from '@/lib/assign'
import { canFillBlank, canReprintBlank, canVoid } from '@/lib/blankJobOrder'
import { canCompleteTicket } from '@/lib/complete'
import { canMarkFalseAlarm, canReopen } from '@/lib/falseAlarm'
import { canCloseOnBehalf, canResendConfirmation, isPendingConfirmation } from '@/lib/confirmation'
import { canDownloadJobOrder } from '@/lib/jobOrder'
import type { JobOrderFormat } from '@/lib/jobOrderFormat'
import { btnPrimary, btnSecondary, btnSm, btnSuccess, btnSuccessOutline, btnWarn } from '@/lib/styles'
import JobOrderMenu from './JobOrderMenu'

const nowrap = 'whitespace-nowrap shrink-0'

export default function ActionCell({
  ticket,
  ticketNumber,
  taking = false,
  onAssign,
  onTake,
  onMarkComplete,
  onFalseAlarm,
  onReopen,
  onDownloadJo,
  downloadingJo = false,
  onResend,
  resending = false,
  onCloseOnBehalf,
  onVoid,
  onHold,
  onResume,
}: {
  ticket: Pick<DepartmentTicket, 'id' | 'status' | 'department_id' | 'assigned_activity' | 'can_hold' | 'can_resume' | 'is_lead' | 'is_buddy' | 'can_complete'> & {
    requester_email?: string | null
  }
  /** Used in the buttons' accessible names ("Take ticket 10-001-2026"). */
  ticketNumber?: string
  /** A take request for this ticket is in flight; blocks double submits. */
  taking?: boolean
  onAssign?: (id: number) => void
  onTake?: (id: number) => void
  onMarkComplete?: (id: number) => void
  onFalseAlarm?: (id: number) => void
  /** Section Heads only: put a rejected request back to Open. */
  onReopen?: (id: number) => void
  /** Download the filled job order form as Excel or PDF (IT tickets; staff of the department and Section Heads). */
  onDownloadJo?: (id: number, format: JobOrderFormat) => void
  /** This ticket's job order is downloading; blocks double clicks. */
  downloadingJo?: boolean
  /** Send the requester a new confirmation email (pending confirmations; staff and heads). */
  onResend?: (id: number) => void
  /** A resend for this ticket is in flight. */
  resending?: boolean
  /** Section Heads only: close a pending confirmation for the requester. */
  onCloseOnBehalf?: (id: number) => void
  /** Cancel a Blank ticket (IT staff and Heads). */
  onVoid?: (id: number) => void
  /** Put a Processing or Overdue ticket on hold while it waits for parts (where the API says can_hold). */
  onHold?: (id: number) => void
  /** Take a Pending ticket back to work (where the API says can_resume). */
  onResume?: (id: number) => void
}) {
  const user = useUser()
  const suffix = ticketNumber ? ` ${ticketNumber}` : ''

  // Section Secretaries are department members but read-only, so they can't take.
  const isMember = !!user && !isEncoder(user) && user.department_id === ticket.department_id
  // Assigning is for the handling department's Section Head only; staff just take.
  const showAssign = canAssign(ticket, user)

  // The assignee, the handling department's staff and Section Heads may reject a request.
  const canReject = !!onFalseAlarm && canMarkFalseAlarm(ticket, user)
  const falseAlarmButton = canReject && (
    <button
      type="button"
      onClick={() => onFalseAlarm?.(ticket.id)}
      disabled={taking}
      aria-label={`Mark ticket${suffix} as false alarm`}
      className={`${btnWarn} ${btnSm} ${nowrap}`}
    >
      <Ban size={12} aria-hidden="true" />
      False alarm
    </button>
  )

  const canJo = !!onDownloadJo && canDownloadJobOrder(ticket, user)
  const jobOrderButton = canJo && (
    <JobOrderMenu
      ticketNumber={ticketNumber}
      busy={downloadingJo}
      onDownload={format => onDownloadJo?.(ticket.id, format)}
    />
  )
  // The API decides who may put a ticket on hold or resume it.
  const canHold = !!onHold && !!ticket.can_hold
  const holdButton = canHold && (
    <button
      type="button"
      onClick={() => onHold?.(ticket.id)}
      aria-label={`Put ticket${suffix} on hold`}
      className={`${btnSecondary} ${btnSm} ${nowrap}`}
    >
      <Pause size={12} aria-hidden="true" />
      Put on hold
    </button>
  )
  // Wraps on narrow cards instead of overflowing.
  const row = 'flex flex-wrap items-center gap-2'

  // A Void ticket is finished and has no job order.
  if (isStatus(ticket, STATUS_ID.VOID)) return <span className="text-gray-500 text-xs">—</span>

  // Reserved number, form not filled in yet: fill in, print again, cancel, or reject.
  if (isStatus(ticket, STATUS_ID.BLANK)) {
    const canFill = canFillBlank(ticket, user)
    const canReprint = !!onDownloadJo && canReprintBlank(ticket, user)
    const canCancel = !!onVoid && canVoid(ticket, user)
    if (!canFill && !canReprint && !canCancel && !canReject) return <span className="text-gray-500 text-xs">—</span>
    return (
      <div className={row}>
        {canFill && (
          <Link
            href={`/tickets/${ticket.id}/fill`}
            aria-label={`Fill in ticket${suffix}`}
            className={`${btnPrimary} ${btnSm} ${nowrap}`}
          >
            <Pencil size={12} aria-hidden="true" />
            Fill in
          </Link>
        )}
        {canReprint && (
          <button
            type="button"
            onClick={() => onDownloadJo?.(ticket.id, 'pdf')}
            disabled={downloadingJo}
            aria-label={`Reprint blank job order${suffix}`}
            className={`${btnSecondary} ${btnSm} ${nowrap}`}
          >
            <Printer size={12} aria-hidden="true" />
            {downloadingJo ? 'Printing…' : 'Reprint JO'}
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            onClick={() => onVoid?.(ticket.id)}
            aria-label={`Void ticket${suffix}`}
            className={`${btnSecondary} ${btnSm} ${nowrap} !text-red-700`}
          >
            <XCircle size={12} aria-hidden="true" />
            Void
          </button>
        )}
        {falseAlarmButton}
      </div>
    )
  }

  if (isStatus(ticket, STATUS_ID.OPEN)) {
    if (!isMember && !canReject && !canJo) return null
    return (
      <div className={row}>
        {isMember && onTake && (
          <button
            type="button"
            onClick={() => onTake(ticket.id)}
            disabled={taking}
            aria-label={`Take ticket${suffix}`}
            className={`${btnSuccess} ${btnSm} ${nowrap}`}
          >
            {taking ? 'Taking…' : 'Take ticket'}
          </button>
        )}
        {showAssign && (
          <button
            type="button"
            onClick={() => onAssign?.(ticket.id)}
            disabled={taking}
            aria-label={`Assign ticket${suffix}`}
            className={`${btnPrimary} ${btnSm} ${nowrap}`}
          >
            Assign
          </button>
        )}
        {falseAlarmButton}
        {jobOrderButton}
      </div>
    )
  }

  // Only a Section Head may undo a rejection, never the handling staff.
  if (isStatus(ticket, STATUS_ID.FALSE_ALARM) && onReopen && canReopen(ticket, user)) {
    return (
      <button
        type="button"
        onClick={() => onReopen(ticket.id)}
        aria-label={`Reopen ticket${suffix}`}
        className={`${btnSuccessOutline} ${btnSm} ${nowrap}`}
      >
        <RotateCcw size={12} aria-hidden="true" />
        Reopen
      </button>
    )
  }

  // An overdue request can still be rejected, taken or not.
  if (isStatus(ticket, STATUS_ID.OVERDUE) && (canReject || canJo || canHold)) {
    return (
      <div className={row}>
        {holdButton}
        {falseAlarmButton}
        {jobOrderButton}
      </div>
    )
  }

  if (isStatus(ticket, STATUS_ID.IN_PROGRESS)) {
    const canComplete = canCompleteTicket(ticket, user)
    if (!canComplete && !canJo && !canReject && !canHold) return null
    return (
      <div className={row}>
        {canComplete && (
          <button
            type="button"
            onClick={() => onMarkComplete?.(ticket.id)}
            aria-label={`Complete ticket${suffix}`}
            className={`${btnSuccess} ${btnSm} ${nowrap}`}
          >
            Complete
          </button>
        )}
        {holdButton}
        {falseAlarmButton}
        {jobOrderButton}
      </div>
    )
  }

  // Waiting for parts: nothing to complete until work resumes. The job order still prints.
  if (isStatus(ticket, STATUS_ID.PENDING)) {
    const canContinue = !!onResume && !!ticket.can_resume
    if (!canContinue && !canJo) return <span className="text-gray-500 text-xs">—</span>
    return (
      <div className={row}>
        {canContinue && (
          <button
            type="button"
            onClick={() => onResume?.(ticket.id)}
            aria-label={`Resume work on ticket${suffix}`}
            className={`${btnSuccess} ${btnSm} ${nowrap}`}
          >
            <Play size={12} aria-hidden="true" />
            Resume work
          </button>
        )}
        {jobOrderButton}
      </div>
    )
  }

  // Completed by staff, waiting for the requester: nothing to complete or take, but
  // the email can be resent, a head can close it for the requester, and the job order still prints.
  if (isPendingConfirmation(ticket.status)) {
    const canResend = !!onResend && canResendConfirmation(ticket, user)
    const canClose = !!onCloseOnBehalf && canCloseOnBehalf(ticket, user)
    if (!canResend && !canClose && !canJo) return <span className="text-gray-500 text-xs">—</span>
    return (
      <div className={row}>
        {canResend && (
          <button
            type="button"
            onClick={() => onResend?.(ticket.id)}
            disabled={resending}
            aria-label={`Resend confirmation email${suffix}`}
            className={`${btnSecondary} ${btnSm} ${nowrap}`}
          >
            <Mail size={12} aria-hidden="true" />
            {resending ? 'Sending…' : 'Resend email'}
          </button>
        )}
        {canClose && (
          <button
            type="button"
            onClick={() => onCloseOnBehalf?.(ticket.id)}
            aria-label={`Close ticket${suffix} on behalf of the requester`}
            className={`${btnSuccessOutline} ${btnSm} ${nowrap}`}
          >
            <UserCheck size={12} aria-hidden="true" />
            Close for requester
          </button>
        )}
        {jobOrderButton}
      </div>
    )
  }

  // A finished ticket has nothing left to do, but its job order can still be printed.
  if (isStatus(ticket, STATUS_ID.COMPLETED) && canJo) return jobOrderButton

  if (isStatus(ticket, STATUS_ID.COMPLETED, STATUS_ID.OVERDUE, STATUS_ID.FALSE_ALARM)) {
    return <span className="text-gray-500 text-xs">—</span>
  }

  return null
}
