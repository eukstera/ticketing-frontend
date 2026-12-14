'use client'

import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, FileQuestion, Lock, Trash2 } from 'lucide-react'
import Navbar from '@/components/NavBar'
import AssignModal from '@/components/AssignModal'
import ConfirmModal from '@/components/ConfirmModal'
import FalseAlarmModal from '@/components/FalseAlarmModal'
import CompleteModal from '@/components/CompleteModal'
import CloseOnBehalfModal from '@/components/CloseOnBehalfModal'
import ConfirmationPanel from '@/components/ConfirmationPanel'
import ConversationPanel from '@/components/ConversationPanel'
import HoldTicketModal from '@/components/HoldTicketModal'
import ResumeTicketModal from '@/components/ResumeTicketModal'
import RequesterEmailEdit from '@/components/ui/RequesterEmailEdit'
import RequesterEmailModal from '@/components/RequesterEmailModal'
import ChangeAssigneeModal from '@/components/ChangeAssigneeModal'
import ReopenModal from '@/components/ReopenModal'
import VoidModal from '@/components/VoidModal'
import DeleteTicketModal from '@/components/DeleteTicketModal'
import ActionCell from '@/components/department-tickets/ActionCell'
import TimelineStepper from '@/components/department-tickets/TimelineStepper'
import CommentThread from '@/components/comments/CommentThread'
import EmptyState from '@/components/ui/EmptyState'
import ErrorState from '@/components/ui/ErrorState'
import { CardSkeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/Toast'
import { useAuthGuard } from '@/hooks/useAuthGuard'
import { useUser } from '@/hooks/useUser'
import { useJobOrderDownload } from '@/hooks/useJobOrderDownload'
import { ApiError, getErrorMessage, isAbortError, isApiError } from '@/lib/api'
import {
  assignTicket,
  changeAssignee,
  closeTicketOnBehalf,
  deleteTicket,
  getTicket,
  holdTicket,
  markFalseAlarm,
  resumeTicket,
  reopenTicket,
  voidTicket,
  resendConfirmation,
  setRequesterEmail,
  takeTicket,
} from '@/lib/tickets'
import { BLANK_STATUS, VOID_STATUS } from '@/lib/blankJobOrder'
import { completeTicket } from '@/lib/complete'
import {
  acceptHelpErrorMessage,
  acceptHelpRequest,
  addBuddy,
  addBuddyErrorMessage,
  BUDDY_CAP,
  BUDDY_CAP_MESSAGE,
  canAcceptHelp,
  canCancelHelp,
  canHandle,
  canManageBuddies,
  canRequestHelp,
  cancelHelpRequest,
  hasBuddyRoom,
  removeBuddy,
  requestHelp,
  requestHelpErrorMessage,
} from '@/lib/handlers'
import AskForHelpModal from '@/components/AskForHelpModal'
import AddHandlerModal from '@/components/AddHandlerModal'
import HandlersSection from '@/components/handlers/HandlersSection'
import HelpRequestBanner from '@/components/handlers/HelpRequestBanner'
import type { Handler } from '@/types'
import { ALREADY_DELETED_MESSAGE, TICKET_GONE_TITLE, canDeleteTicket, isTicketGone } from '@/lib/deleteTicket'
import { canCloseOnBehalf, canResendConfirmation, completionMessage } from '@/lib/confirmation'
import TakeTimer from '@/components/department-tickets/TakeTimer'
import { heldDaysText, takeState, takenText } from '@/lib/take'
import { holdBannerText, onHoldDaysText } from '@/lib/hold'
import { STATUS_ID, statusLabel } from '@/lib/statuses'
import { canChangeAssignee } from '@/lib/changeAssignee'
import type { Employee } from '@/lib/employees'
import {
  EMAIL_SAVED_AND_SENT_MESSAGE,
  EMAIL_SAVED_MESSAGE,
  canEditRequesterEmail,
  canSendConfirmationNow,
} from '@/lib/requesterEmail'
import { PRIORITY_FALLBACK, PRIORITY_STYLES, badgeBase, btnDanger, btnSm, statusBadgeClass } from '@/lib/styles'
import { formatDateTimeText, slaLabel } from '@/lib/format'
import { canDownloadJobOrder, takeThenJobOrder } from '@/lib/jobOrder'
import type { JobOrderFormat } from '@/lib/jobOrderFormat'
import { DateActivity, DepartmentTicket, TicketDetail } from '@/types'

interface DetailState {
  id: number
  ticket: TicketDetail | null
  status: number | null // HTTP status of a failed load
  error: string
}

function personName(p: { first_name: string; last_name: string } | { name: string } | null) {
  if (!p) return null
  return 'name' in p ? p.name : `${p.first_name} ${p.last_name}`
}

// TimelineStepper reads the list-row activity shape; adapt the detail timeline.
function toActivities(ticket: TicketDetail): DateActivity[] {
  return ticket.timeline.map(t => ({
    id: t.id,
    ticket_id: ticket.id,
    date_category_id: t.category_id ?? 0,
    user_id: 0,
    status: 1,
    created_at: t.created_at,
    date_category: { id: 0, category: t.category },
    user: t.user,
    remarks: t.remarks ?? null,
  }))
}

// ActionCell only reads these fields of a list row.
function toActionTicket(
  ticket: TicketDetail
): Pick<DepartmentTicket, 'id' | 'status' | 'department_id' | 'assigned_activity' | 'can_hold' | 'can_resume' | 'is_lead' | 'is_buddy' | 'can_complete'> & { requester_email?: string | null } {
  return {
    id: ticket.id,
    can_hold: ticket.can_hold,
    can_resume: ticket.can_resume,
    is_lead: ticket.is_lead,
    is_buddy: ticket.is_buddy,
    can_complete: ticket.can_complete,
    requester_email: ticket.requester_email,
    status: ticket.status.label,
    department_id: ticket.department.id,
    assigned_activity: ticket.assignee
      ? { id: 0, created_at: '', user: personName(ticket.assignee) ?? '', user_id: ticket.assignee.id }
      : null,
  }
}

// Who asked: the request's own requester, else the lead.
function helpRequesterName(ticket: TicketDetail): string | null {
  const by = ticket.open_help_request?.requested_by
  if (typeof by === 'string') return by
  if (by) return by.name
  return personName(ticket.assignee)
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === '') return null
  return (
    <div>
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-700">{children}</dd>
    </div>
  )
}

export default function TicketDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: rawId } = use(params)
  const ticketId = Number(rawId)
  const authed = useAuthGuard()
  const user = useUser()
  const router = useRouter()

  const [state, setState] = useState<DetailState | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const [assignOpen, setAssignOpen] = useState(false)
  const [completeOpen, setCompleteOpen] = useState(false)
  const [resendOpen, setResendOpen] = useState(false)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState('')
  const [closeOpen, setCloseOpen] = useState(false)
  const [emailOpen, setEmailOpen] = useState(false)
  const [reassignOpen, setReassignOpen] = useState(false)
  const [holdOpen, setHoldOpen] = useState(false)
  const [resumeOpen, setResumeOpen] = useState(false)
  const [taking, setTaking] = useState(false)
  const [falseAlarmOpen, setFalseAlarmOpen] = useState(false)
  const [reopenOpen, setReopenOpen] = useState(false)
  const [voidOpen, setVoidOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [askOpen, setAskOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  // A help-request or buddy call is running; the buttons wait.
  const [handlersBusy, setHandlersBusy] = useState(false)
  // An action met a 404: the ticket was deleted while this page was open.
  const [gone, setGone] = useState(false)
  const jobOrder = useJobOrderDownload({ onGone: () => setGone(true) })

  const validId = Number.isInteger(ticketId) && ticketId > 0
  const loadedNumber = state?.ticket?.ticket_number

  useEffect(() => {
    if (!loadedNumber) return
    const previous = document.title
    document.title = `Ticket ${loadedNumber}`
    return () => {
      document.title = previous
    }
  }, [loadedNumber])
  const loading = validId && state?.id !== ticketId

  useEffect(() => {
    if (!authed || !validId) return
    const controller = new AbortController()
    getTicket(ticketId, controller.signal)
      .then(res => setState({ id: ticketId, ticket: res.result.ticket, status: null, error: '' }))
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setState(prev => ({
          id: ticketId,
          // keep showing the last good ticket if only a refresh failed
          ticket: prev?.id === ticketId ? prev.ticket : null,
          status: isApiError(err) ? err.status : null,
          error: getErrorMessage(err, 'Failed to load this ticket'),
        }))
      })
    return () => controller.abort()
  }, [authed, ticketId, validId, reloadToken])

  function refresh() {
    setReloadToken(t => t + 1)
  }

  // Taking a ticket also downloads its job order (IT tickets). The download
  // starts only after the take succeeded and can never undo or hide it.
  async function handleTake() {
    if (!user || taking) return
    setTaking(true)
    const current = state?.ticket
    const result = await takeThenJobOrder(ticketId, user.id, {
      take: takeTicket,
      onTaken: () => {
        toast('Ticket assigned to you')
        setTaking(false)
        refresh()
      },
      downloadJobOrder: async id => {
        if (current && canDownloadJobOrder({ status: current.status.label, department_id: current.department.id }, user)) {
          await jobOrder.download(id, current.ticket_number, { auto: true })
        }
      },
    })
    if (!result.taken) {
      console.error(result.error)
      if (isTicketGone(result.error)) setGone(true)
      else toast(getErrorMessage(result.error, 'Failed to take ticket'), 'error')
      setTaking(false)
      refresh()
    }
  }

  async function handleAssign(id: number, userId: number, buddyIds?: number[]) {
    try {
      if (buddyIds?.length) await assignTicket(id, userId, buddyIds)
      else await assignTicket(id, userId)
    } catch (err) {
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    refresh()
  }

  // Throws on failure so the dialog stays open and shows the message inline.
  async function handleFalseAlarm(id: number, reason: string) {
    try {
      await markFalseAlarm(id, reason)
    } catch (err) {
      // 409: it was taken, completed or already rejected; show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast('Request rejected as a false alarm')
    refresh()
  }

  // Section Heads only (the button is hidden for everyone else; the API says 403 anyway).
  async function handleReopen(id: number, reason: string) {
    try {
      await reopenTicket(id, reason)
    } catch (err) {
      // 409: it was already reopened or isn't a false alarm; show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast('Ticket reopened')
    refresh()
  }

  // Throws on failure so the dialog stays open and shows the message inline.
  async function handleVoid(id: number, reason: string) {
    try {
      await voidTicket(id, reason)
    } catch (err) {
      // 409: it isn't Blank anymore (filled in or rejected); show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast(`Ticket ${state?.ticket?.ticket_number ?? ''} voided`.replace('  ', ' '))
    refresh()
  }

  // Completing needs notes and leaves the ticket "Pending Confirmation" until the
  // requester answers. Throws on failure so the dialog stays open with the message.
  async function handleComplete(id: number, notes: string) {
    let confirmation: Awaited<ReturnType<typeof completeTicket>>['confirmation']
    try {
      confirmation = (await completeTicket(id, notes)).confirmation
    } catch (err) {
      // 409: it was already completed or is waiting for confirmation; show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast(completionMessage(confirmation), 'success', 8000)
    refresh()
  }

  // Section Heads only (the button is hidden for everyone else; the API says 403 anyway).
  // Throws on failure so the dialog stays open and shows the message inline.
  async function handleDelete(id: number, reason: string) {
    try {
      await deleteTicket(id, reason)
    } catch (err) {
      // 404: someone else deleted it first; reload so the page shows that.
      if (isTicketGone(err)) {
        refresh()
        throw new ApiError(404, ALREADY_DELETED_MESSAGE)
      }
      throw err
    }
    toast(`Ticket ${state?.ticket?.ticket_number ?? ''} deleted`.replace('  ', ' '))
    router.replace('/tickets')
  }

  // The buddy calls answer with the whole updated ticket: show it instead of loading it again.
  // An answer without one (an older API) falls back to a reload.
  function applyTicket(result: unknown) {
    const next = result as Partial<TicketDetail> | null | undefined
    if (next && typeof next === 'object' && typeof next.id === 'number' && next.status) {
      setState({ id: ticketId, ticket: next as TicketDetail, status: null, error: '' })
    } else {
      refresh()
    }
  }

  // Lead only. Throws on failure so the dialog stays open and shows the message.
  async function handleAskForHelp(id: number, note: string) {
    let next: unknown
    try {
      next = await requestHelp(id, note)
    } catch (err) {
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      const message = requestHelpErrorMessage(err)
      throw message && isApiError(err) ? new ApiError(err.status, message) : err
    }
    toast('Help requested. Department staff can now accept.')
    applyTicket(next)
  }

  // Runs one buddy call with the shared busy flag, the 404 and the toast on failure.
  async function runHandlerAction(action: () => Promise<unknown>, done: string, failure: (err: unknown) => string | null) {
    if (handlersBusy) return
    setHandlersBusy(true)
    try {
      applyTicket(await action())
      toast(done)
    } catch (err) {
      console.error(err)
      if (isTicketGone(err)) setGone(true)
      else toast(failure(err) ?? getErrorMessage(err, "Couldn't update the handlers. Try again."), 'error')
      // Show what the ticket is now (someone may have been first).
      if (!isTicketGone(err)) refresh()
    } finally {
      setHandlersBusy(false)
    }
  }

  function handleCancelRequest() {
    const request = state?.ticket?.open_help_request
    if (!request) return
    void runHandlerAction(() => cancelHelpRequest(ticketId, request.id), 'Help request cancelled', () => null)
  }

  function handleAcceptHelp() {
    const request = state?.ticket?.open_help_request
    if (!request) return
    void runHandlerAction(() => acceptHelpRequest(request.id), 'You joined this ticket as a helper', acceptHelpErrorMessage)
  }

  function handleRemoveBuddy(handler: Handler) {
    void runHandlerAction(() => removeBuddy(ticketId, handler.id), `${handler.name} removed from this ticket`, () => null)
  }

  function handleLeave(handler: Handler) {
    void runHandlerAction(() => removeBuddy(ticketId, handler.id), 'You left this ticket', () => null)
  }

  // Section Heads only. Throws on failure so the dialog stays open and shows the message.
  async function handleAddHandler(id: number, person: Employee) {
    let next: unknown
    try {
      next = await addBuddy(id, person.id)
    } catch (err) {
      if (isTicketGone(err)) return setGone(true)
      const message = addBuddyErrorMessage(err)
      if (isApiError(err) && err.status === 422) refresh()
      throw message && isApiError(err) ? new ApiError(err.status, message) : err
    }
    toast(`${person.first_name} ${person.last_name} added as a helper`)
    applyTicket(next)
  }

  async function handleConfirmResend() {
    if (resending) return
    setResending(true)
    setResendError('')
    try {
      await resendConfirmation(ticketId)
      setResendOpen(false)
      toast('A new confirmation email is on its way')
      refresh()
    } catch (err) {
      console.error(err)
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) {
        setResendOpen(false)
        return setGone(true)
      }
      setResendError(getErrorMessage(err, "Couldn't resend the confirmation email."))
    } finally {
      setResending(false)
    }
  }

  // Put on hold while waiting for parts. Throws on failure so the dialog stays open and shows the message.
  async function handleHold(id: number, reason: string, expectedDate: string) {
    try {
      await holdTicket(id, reason, expectedDate)
    } catch (err) {
      // 409: it can't be put on hold in its current status; show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast('Ticket put on hold')
    refresh()
  }

  async function handleResume(id: number, note: string) {
    try {
      await resumeTicket(id, note)
    } catch (err) {
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast('Work resumed')
    refresh()
  }

  // Section Heads only. Throws on failure so the dialog stays open and shows the message.
  async function handleReassign(id: number, person: Employee, reason: string) {
    try {
      await changeAssignee(id, person.id, reason)
    } catch (err) {
      // 409: it is Open or no longer changeable; show what it is now.
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast(`Assigned personnel changed to ${person.first_name} ${person.last_name}`)
    refresh()
  }

  // Add or change the requester's email. Throws on failure so the dialog stays open and shows the message.
  async function handleSaveEmail(id: number, email: string, resend: boolean) {
    try {
      await setRequesterEmail(id, email, resend)
    } catch (err) {
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast(resend ? EMAIL_SAVED_AND_SENT_MESSAGE : EMAIL_SAVED_MESSAGE)
    refresh()
  }

  // Section Heads only (the button is hidden for everyone else; the API says 403 anyway).
  async function handleCloseOnBehalf(id: number, reason: string) {
    try {
      await closeTicketOnBehalf(id, reason)
    } catch (err) {
      if (isApiError(err) && err.status === 409) refresh()
      if (isTicketGone(err)) return setGone(true)
      throw err
    }
    toast("Ticket closed on the requester's behalf")
    refresh()
  }

  if (!authed) return null

  const ticket = state?.ticket ?? null
  const failed = !loading && state && state.error
  const notFound = !validId || gone || (failed && state.status === 404)
  const forbidden = failed && state.status === 403

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main id="main" className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <h1 className="sr-only">Ticket</h1>
        <Link
          href="/tickets"
          onClick={e => {
            // Return to wherever the user came from (keeps list filters); fall
            // back to the link's href when this page was opened directly.
            if (window.history.length > 1) {
              e.preventDefault()
              router.back()
            }
          }}
          className="mb-4 inline-flex items-center gap-1.5 rounded text-sm text-gray-500 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to tickets
        </Link>

        {notFound ? (
          <EmptyState
            icon={FileQuestion}
            title={TICKET_GONE_TITLE}
            description="It may have been removed, or the link is wrong."
            action={{ label: 'Back to tickets', href: '/tickets' }}
            className="rounded-xl border border-gray-200 bg-white"
          />
        ) : forbidden ? (
          <EmptyState
            icon={Lock}
            title="You don't have access to this ticket"
            action={{ label: 'Back to tickets', href: '/tickets' }}
            className="rounded-xl border border-gray-200 bg-white"
          />
        ) : loading ? (
          <div className="space-y-4" aria-busy="true">
            <CardSkeleton lines={2} />
            <CardSkeleton lines={5} />
            <CardSkeleton lines={4} />
          </div>
        ) : !ticket ? (
          <ErrorState
            message={state?.error || 'Failed to load this ticket'}
            onRetry={() => {
              setState(null)
              refresh()
            }}
          />
        ) : (
          <TicketBody
            ticket={ticket}
            refreshError={failed ? state.error : ''}
            onRetry={refresh}
            taking={taking}
            onTake={handleTake}
            onAssign={() => setAssignOpen(true)}
            onFalseAlarm={() => setFalseAlarmOpen(true)}
            onReopen={() => setReopenOpen(true)}
            onDownloadJo={format => void jobOrder.download(ticketId, ticket.ticket_number, { format })}
            downloadingJo={jobOrder.busyId === ticketId}
            onComplete={() => setCompleteOpen(true)}
            resending={resending}
            onResend={() => {
              setResendError('')
              setResendOpen(true)
            }}
            onCloseOnBehalf={() => setCloseOpen(true)}
            onEditEmail={() => setEmailOpen(true)}
            onChangeAssignee={() => setReassignOpen(true)}
            onHold={() => setHoldOpen(true)}
            onResume={() => setResumeOpen(true)}
            onVoid={() => setVoidOpen(true)}
            canDelete={canDeleteTicket(user)}
            onDelete={() => setDeleteOpen(true)}
            onGone={() => setGone(true)}
            handlersBusy={handlersBusy}
            onAskForHelp={() => setAskOpen(true)}
            onCancelRequest={handleCancelRequest}
            onAcceptHelp={handleAcceptHelp}
            onAddHandler={() => setAddOpen(true)}
            onRemoveBuddy={handleRemoveBuddy}
            onLeave={handleLeave}
          />
        )}
      </main>

      <AskForHelpModal
        isOpen={askOpen && !gone}
        ticketId={askOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setAskOpen(false)}
        onSubmit={handleAskForHelp}
      />

      <AddHandlerModal
        isOpen={addOpen && !gone}
        ticketId={addOpen ? ticketId : null}
        departmentId={ticket?.department.id ?? 0}
        handlerIds={(ticket?.handlers ?? []).map(h => h.id).concat(ticket?.assignee ? [ticket.assignee.id] : [])}
        atCap={!!ticket && !hasBuddyRoom(ticket)}
        capHint={BUDDY_CAP_MESSAGE}
        onClose={() => setAddOpen(false)}
        onAdd={handleAddHandler}
      />

      <AssignModal
        isOpen={assignOpen && !gone}
        ticketId={assignOpen ? ticketId : null}
        onClose={() => setAssignOpen(false)}
        onAssign={handleAssign}
      />

      <FalseAlarmModal
        isOpen={falseAlarmOpen && !gone}
        ticketId={falseAlarmOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setFalseAlarmOpen(false)}
        onSubmit={handleFalseAlarm}
      />

      <ReopenModal
        isOpen={reopenOpen && !gone}
        ticketId={reopenOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        rejectionReason={ticket?.false_alarm?.reason}
        rejectedBy={personName(ticket?.false_alarm?.marked_by ?? null)}
        onClose={() => setReopenOpen(false)}
        onSubmit={handleReopen}
      />

      <VoidModal
        isOpen={voidOpen && !gone}
        ticketId={voidOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setVoidOpen(false)}
        onSubmit={handleVoid}
      />

      <DeleteTicketModal
        isOpen={deleteOpen && !gone}
        ticketId={deleteOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setDeleteOpen(false)}
        onSubmit={handleDelete}
      />

      <CompleteModal
        isOpen={completeOpen && !gone}
        ticketId={completeOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        requesterEmail={ticket?.requester_email}
        onClose={() => setCompleteOpen(false)}
        onSubmit={handleComplete}
      />

      <ConfirmModal
        isOpen={resendOpen && !gone}
        title="Resend the confirmation email?"
        message={`A new email with a fresh link goes to ${ticket?.confirmation?.requester_email ?? ticket?.requester_email ?? 'the requester'}. The link in the previous email stops working.`}
        confirmLabel="Resend email"
        loading={resending}
        error={resendError}
        onConfirm={handleConfirmResend}
        onCancel={() => setResendOpen(false)}
      />

      <HoldTicketModal
        isOpen={holdOpen && !gone}
        ticketId={holdOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setHoldOpen(false)}
        onSubmit={handleHold}
      />

      <ResumeTicketModal
        isOpen={resumeOpen && !gone}
        ticketId={resumeOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        onClose={() => setResumeOpen(false)}
        onSubmit={handleResume}
      />

      <ChangeAssigneeModal
        isOpen={reassignOpen && !gone}
        ticketId={reassignOpen ? ticketId : null}
        ticketStatus={ticket?.status.label ?? ''}
        departmentId={ticket?.department.id ?? 0}
        currentAssigneeId={ticket?.assignee?.id}
        currentAssigneeName={personName(ticket?.assignee ?? null)}
        onClose={() => setReassignOpen(false)}
        onSubmit={handleReassign}
      />

      <RequesterEmailModal
        isOpen={emailOpen && !gone}
        ticketId={emailOpen ? ticketId : null}
        currentEmail={ticket?.confirmation?.requester_email ?? ticket?.requester_email}
        canSendNow={!!ticket && canSendConfirmationNow(ticket.status.label)}
        onClose={() => setEmailOpen(false)}
        onSubmit={handleSaveEmail}
      />

      <CloseOnBehalfModal
        isOpen={closeOpen && !gone}
        ticketId={closeOpen ? ticketId : null}
        ticketNumber={ticket?.ticket_number}
        requesterEmail={ticket?.confirmation?.requester_email ?? ticket?.requester_email}
        onClose={() => setCloseOpen(false)}
        onSubmit={handleCloseOnBehalf}
      />
    </div>
  )
}

function TicketBody({
  ticket,
  refreshError,
  taking,
  onRetry,
  onTake,
  onAssign,
  onFalseAlarm,
  onReopen,
  onDownloadJo,
  downloadingJo,
  onComplete,
  resending,
  onResend,
  onCloseOnBehalf,
  onEditEmail,
  onChangeAssignee,
  onHold,
  onResume,
  onVoid,
  canDelete,
  onDelete,
  onGone,
  handlersBusy,
  onAskForHelp,
  onCancelRequest,
  onAcceptHelp,
  onAddHandler,
  onRemoveBuddy,
  onLeave,
}: {
  ticket: TicketDetail
  refreshError: string
  taking: boolean
  onRetry: () => void
  onTake: () => void
  onAssign: () => void
  onFalseAlarm: () => void
  onReopen: () => void
  onDownloadJo: (format: JobOrderFormat) => void
  downloadingJo: boolean
  onComplete: () => void
  resending: boolean
  onResend: () => void
  onCloseOnBehalf: () => void
  onEditEmail: () => void
  onChangeAssignee: () => void
  onHold: () => void
  onResume: () => void
  onVoid: () => void
  canDelete: boolean
  onDelete: () => void
  onGone: () => void
  handlersBusy: boolean
  onAskForHelp: () => void
  onCancelRequest: () => void
  onAcceptHelp: () => void
  onAddHandler: () => void
  onRemoveBuddy: (handler: Handler) => void
  onLeave: (handler: Handler) => void
}) {
  const user = useUser()
  const priorityStyle = PRIORITY_STYLES[ticket.priority.level] ?? PRIORITY_FALLBACK
  const d = ticket.details
  const isIT = ticket.type === 'IT'
  const concern = isIT ? d.type_of_concern : d.nature_of_work === 'Others' ? d.other_nature_of_work : d.nature_of_work
  const requester = personName(ticket.requester)
  const assignee = personName(ticket.assignee)
  // The resolve due date already includes the days on hold; older servers only send due_at.
  const dueAt = ticket.resolve_due_at ?? ticket.due_at
  const take = takeState({ ...ticket, status: ticket.status.label, status_id: ticket.status.id })
  const taken = takenText(ticket)
  // A Pending ticket says it in its banner.
  const heldDays = ticket.status.id === STATUS_ID.PENDING ? null : heldDaysText(ticket.on_hold_days)
  const editEmail = canEditRequesterEmail({ status: ticket.status.label, department_id: ticket.department.id }, user)
    ? onEditEmail
    : undefined

  return (
    <div className="space-y-4">
      {refreshError && <ErrorState message={refreshError} onRetry={onRetry} />}

      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-gray-800">{ticket.ticket_number}</h2>
            <p className="mt-0.5 text-sm text-gray-500">
              {ticket.department.name} &middot; requested {formatDateTimeText(ticket.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ActionCell
              ticket={toActionTicket(ticket)}
              ticketNumber={ticket.ticket_number}
              taking={taking}
              onTake={onTake}
              onAssign={onAssign}
              onFalseAlarm={onFalseAlarm}
              onReopen={onReopen}
              onDownloadJo={(_id, format) => onDownloadJo(format)}
              downloadingJo={downloadingJo}
              onMarkComplete={onComplete}
              onVoid={onVoid}
              onHold={onHold}
              onResume={onResume}
            />
            {canDelete && (
              <button
                type="button"
                onClick={onDelete}
                aria-label={`Delete ticket ${ticket.ticket_number}`}
                className={`${btnDanger} ${btnSm} whitespace-nowrap shrink-0`}
              >
                <Trash2 size={12} aria-hidden="true" />
                Delete
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className={statusBadgeClass(ticket.status.label)}>{statusLabel(ticket.status.label)}</span>
          <span className={`${badgeBase} ${priorityStyle.badge}`}>
            {ticket.priority.level}
          </span>
          {ticket.is_overdue && ticket.status.id !== STATUS_ID.OVERDUE && ticket.status.id !== STATUS_ID.OPEN && (
            <span className={`${badgeBase} bg-red-100 text-red-700`}>
              Overdue
            </span>
          )}
          <span className="text-xs text-gray-500">
            {slaLabel(ticket.priority.sla_days)}
            {dueAt ? ` · due ${formatDateTimeText(dueAt)}` : ''}
          </span>
        </div>

        {(take || taken || heldDays) && (
          <ul aria-label="Service clocks" className="mt-2 space-y-0.5 text-sm text-gray-600">
            {take && (
              <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <TakeTimer ticket={{ ...ticket, status: ticket.status.label, status_id: ticket.status.id }} />
                {ticket.take_due_at && <span className="text-xs text-gray-500">Take by {formatDateTimeText(ticket.take_due_at)}</span>}
              </li>
            )}
            {taken && <li>{taken}</li>}
            {heldDays && <li>{heldDays}</li>}
          </ul>
        )}

        {ticket.hold && ticket.status.id === STATUS_ID.PENDING && (
          <p
            role="status"
            className="mt-4 whitespace-pre-wrap rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900"
          >
            {holdBannerText(ticket.hold)}
            {onHoldDaysText(ticket.on_hold_days) && (
              <span className="block text-xs text-orange-800">{onHoldDaysText(ticket.on_hold_days)}</span>
            )}
          </p>
        )}

        {ticket.status.label === BLANK_STATUS && (
          <p role="status" className="mt-4 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
            This ticket number is reserved. It has no details yet.
            {ticket.blank_job_order?.printed_at && (
              <span className="text-gray-500"> Blank job order printed {formatDateTimeText(ticket.blank_job_order.printed_at)}.</span>
            )}
          </p>
        )}

        {ticket.status.label === VOID_STATUS && (
          <p role="status" className="mt-4 whitespace-pre-wrap rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
            <span className="font-medium">Voided: </span>
            {ticket.void?.reason ?? 'no reason on file'}
            {ticket.void && (
              <span className="block text-xs text-gray-500">
                by {personName(ticket.void.voided_by) ?? 'a former user'} on {formatDateTimeText(ticket.void.voided_at)}
              </span>
            )}
          </p>
        )}

        {ticket.reopened && (
          <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
            <p className="font-medium">
              Reopened by {personName(ticket.reopened.reopened_by) ?? 'a former user'}
              <span className="font-normal text-green-800">
                {' '}on {formatDateTimeText(ticket.reopened.reopened_at)}
              </span>
            </p>
            {ticket.reopened.reason && (
              <p className="mt-1 whitespace-pre-wrap">
                <span className="font-medium">Reason: </span>
                {ticket.reopened.reason}
              </p>
            )}
          </div>
        )}

        {ticket.false_alarm && (
          <div className="mt-4 rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
            <p className="font-medium">
              Rejected as a false alarm by {personName(ticket.false_alarm.marked_by) ?? 'a former user'}
              <span className="font-normal text-violet-800">
                {' '}on {formatDateTimeText(ticket.false_alarm.marked_at)}
              </span>
            </p>
            <p className="mt-1 whitespace-pre-wrap">
              <span className="font-medium">Reason: </span>
              {ticket.false_alarm.reason}
            </p>
          </div>
        )}
      </section>

      {ticket.open_help_request && canAcceptHelp(ticket, user) && (
        <HelpRequestBanner
          leadName={helpRequesterName(ticket) ?? 'The lead'}
          note={ticket.open_help_request.note}
          accepting={handlersBusy}
          onAccept={onAcceptHelp}
        />
      )}

      <HandlersSection
        handlers={ticket.handlers ?? []}
        currentUserId={user?.id}
        canManage={canManageBuddies(ticket, user)}
        atCap={!hasBuddyRoom(ticket)}
        capHint={`This ticket already has ${BUDDY_CAP} helpers, the most it can have. Remove one to add another.`}
        canAsk={canRequestHelp(ticket, user)}
        waitingRequest={canCancelHelp(ticket, user) ? (ticket.open_help_request ?? null) : null}
        busy={handlersBusy}
        onAsk={onAskForHelp}
        onCancelRequest={onCancelRequest}
        onAdd={onAddHandler}
        onRemove={onRemoveBuddy}
        onLeave={onLeave}
      />

      {ticket.confirmation && (
        <ConfirmationPanel
          confirmation={ticket.confirmation}
          canResend={canResendConfirmation(
            {
              status: ticket.status.label,
              department_id: ticket.department.id,
              requester_email: ticket.confirmation.requester_email ?? ticket.requester_email,
            },
            user
          )}
          resending={resending}
          onResend={onResend}
          canClose={canCloseOnBehalf({ status: ticket.status.label }, user)}
          onCloseOnBehalf={onCloseOnBehalf}
          onEditEmail={editEmail}
        />
      )}

      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Details</h2>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          <Field label={isIT ? 'Type of concern' : 'Nature of work'}>{concern}</Field>
          <Field label="Type of tech support">{isIT ? d.type_of_tech_support : null}</Field>
          <Field label="Area">{d.name_of_area}</Field>
          <Field label="Area supervisor">{d.area_supervisor}</Field>
          <Field label="Requester">{requester}</Field>
          {ticket.requester_email !== undefined && (
            <div>
              <dt className="text-xs text-gray-500">Requester email</dt>
              <dd className="mt-0.5 text-sm text-gray-700">
                <RequesterEmailEdit email={ticket.requester_email} onEdit={editEmail} />
              </dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-gray-500">Assigned to</dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700">
              {assignee ?? <span className="text-gray-500">Unassigned</span>}
              {canChangeAssignee({ status: ticket.status.label }, user) && (
                <button
                  type="button"
                  onClick={onChangeAssignee}
                  aria-label="Change assigned personnel"
                  className="rounded text-xs text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Change
                </button>
              )}
            </dd>
          </div>
        </dl>
        <dl className="mt-3 space-y-3">
          <Field label={isIT ? 'Remarks' : 'Scope of work'}>
            <span className="whitespace-pre-wrap">{isIT ? d.remarks : d.scope_of_work}</span>
          </Field>
          {d.devices && d.devices.length > 0 && (
            <Field label={d.devices.length > 1 ? 'Devices' : 'Device'}>
              {d.devices.map(dev => `${dev.name} (${dev.qty})`).join(', ')}
            </Field>
          )}
        </dl>
      </section>

      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-gray-800">Timeline</h2>
        <TimelineStepper activities={toActivities(ticket)} />
      </section>

      {ticket.status.label !== BLANK_STATUS && (
        <ConversationPanel ticketId={ticket.id} onChanged={onRetry} onGone={onGone} />
      )}

      {ticket.status.label !== BLANK_STATUS && (
        <section className="rounded-xl border border-gray-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-gray-800">Comments</h2>
          <CommentThread ticketId={ticket.id} initialComments={ticket.comments} onGone={onGone} canHandle={canHandle(ticket, user)} />
        </section>
      )}
    </div>
  )
}
