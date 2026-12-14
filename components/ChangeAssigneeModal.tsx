// components/ChangeAssigneeModal.tsx
'use client'

import { FormEvent, useEffect, useId, useRef, useState } from 'react'
import { UserCheck } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Field, { fieldClass } from '@/components/ui/Field'
import ErrorState from '@/components/ui/ErrorState'
import { getEmployees, type Employee } from '@/lib/employees'
import { getErrorMessage, isAbortError, isApiError } from '@/lib/api'
import { ASSIGNEE_REASON_MAX, CREDIT_NOTE, creditsMove, validateAssigneeReason } from '@/lib/changeAssignee'
import { btnPrimary, btnSecondary } from '@/lib/styles'

interface Props {
  isOpen: boolean
  ticketId: number | null
  ticketStatus: string
  /** The handling department's staff are offered. */
  departmentId: number
  /** The current assignee is left out of the list. */
  currentAssigneeId?: number | null
  /** Named in the note that the current lead stays on as a helper. */
  currentAssigneeName?: string | null
  onClose: () => void
  /** Saves the change. Throw to keep the dialog open; the message is shown inline. */
  onSubmit: (ticketId: number, employee: Employee, reason: string) => Promise<void>
}

/** Section Heads only: pick who the ticket is handed to, with an optional reason. Mount-on-open. */
export default function ChangeAssigneeModal({ isOpen, ticketId, ...rest }: Props) {
  if (!isOpen || ticketId == null) return null
  return <Dialog key={ticketId} ticketId={ticketId} {...rest} />
}

function Dialog({
  ticketId,
  ticketStatus,
  departmentId,
  currentAssigneeId,
  currentAssigneeName,
  onClose,
  onSubmit,
}: Omit<Props, 'isOpen' | 'ticketId'> & { ticketId: number }) {
  const formId = useId()
  const [employees, setEmployees] = useState<Employee[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)
  const [userId, setUserId] = useState('')
  const [reason, setReason] = useState('')
  const [userError, setUserError] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [banner, setBanner] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // A ref, not `submitting`: a fast double-click fires before React re-renders.
  const inFlight = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    getEmployees(departmentId, controller.signal)
      .then(res => setEmployees(res.result.users ?? []))
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setLoadError("Couldn't load the department's staff.")
      })
    return () => controller.abort()
  }, [departmentId, reloadToken])

  const options = (employees ?? []).filter(e => e.id !== currentAssigneeId)
  const remaining = ASSIGNEE_REASON_MAX - reason.length

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (inFlight.current) return
    setBanner('')

    const person = options.find(o => String(o.id) === userId)
    const userProblem = person ? '' : 'Select the new assigned personnel.'
    const reasonProblem = validateAssigneeReason(reason) ?? ''
    setUserError(userProblem)
    setReasonError(reasonProblem)
    if (!person || reasonProblem) return

    inFlight.current = true
    setSubmitting(true)
    try {
      await onSubmit(ticketId, person, reason.trim())
      onClose()
    } catch (err) {
      console.error(err)
      const errors = isApiError(err) ? err.errors : undefined
      if (errors?.user_id?.[0] || errors?.reason?.[0]) {
        setUserError(errors.user_id?.[0] ?? '')
        setReasonError(errors.reason?.[0] ?? '')
      } else {
        setBanner(getErrorMessage(err, "Couldn't change the assigned personnel. Try again."))
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen
      // A request is in flight: don't let Escape / X / backdrop dismiss it
      onClose={submitting ? () => {} : onClose}
      title="Change assigned personnel"
      size="md"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form={formId} disabled={submitting || !employees} className={btnPrimary}>
            <UserCheck size={14} aria-hidden="true" />
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      {currentAssigneeId != null && (
        <p className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          {currentAssigneeName ? `${currentAssigneeName}, the current lead,` : 'The current lead'} will stay on this ticket as a helper.
        </p>
      )}
      {creditsMove(ticketStatus) && (
        <p className="mb-4 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">{CREDIT_NOTE}</p>
      )}

      {loadError ? (
        <ErrorState
          message={loadError}
          onRetry={() => {
            setLoadError('')
            setReloadToken(t => t + 1)
          }}
        />
      ) : (
        <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
          {banner && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {banner}
            </p>
          )}

          <Field label="Assigned personnel" required error={userError}>
            {control => (
              <select
                {...control}
                value={userId}
                onChange={e => {
                  setUserId(e.target.value)
                  if (userError) setUserError('')
                }}
                disabled={!employees || submitting}
                autoFocus
                className={fieldClass(control['aria-invalid'])}
              >
                <option value="">{employees ? '-- Select Personnel --' : 'Loading…'}</option>
                {options.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.first_name} {p.last_name}
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field
            label="Reason (optional)"
            error={reasonError}
            hint={
              <span className="flex justify-between gap-3">
                <span>Recorded in the ticket history.</span>
                <span
                  className={`tabular-nums ${remaining <= 20 ? 'font-medium text-amber-700' : ''}`}
                  aria-label={`${remaining} characters left`}
                >
                  {reason.length}/{ASSIGNEE_REASON_MAX}
                </span>
              </span>
            }
          >
            {control => (
              <textarea
                {...control}
                value={reason}
                onChange={e => {
                  setReason(e.target.value)
                  if (reasonError) setReasonError('')
                }}
                maxLength={ASSIGNEE_REASON_MAX}
                rows={3}
                disabled={submitting}
                className={`${fieldClass(control['aria-invalid'])} resize-y`}
              />
            )}
          </Field>
        </form>
      )}
    </Modal>
  )
}
