// components/HoldTicketModal.tsx
'use client'

import { FormEvent, useId, useRef, useState } from 'react'
import { Pause } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Field, { fieldClass } from '@/components/ui/Field'
import { getErrorMessage, isApiError } from '@/lib/api'
import { HOLD_REASON_MAX, HOLD_REASON_MIN, validateExpectedDate, validateHoldReason } from '@/lib/hold'
import { toYmd } from '@/lib/consolidation'
import { btnPrimary, btnSecondary } from '@/lib/styles'

interface Props {
  isOpen: boolean
  ticketId: number | null
  ticketNumber?: string
  onClose: () => void
  /** Puts it on hold. Throw to keep the dialog open; the message is shown inline. */
  onSubmit: (ticketId: number, reason: string, expectedDate: string) => Promise<void>
}

/** Put a Processing or Overdue ticket on hold while it waits for parts. Mount-on-open. */
export default function HoldTicketModal({ isOpen, ticketId, ticketNumber, onClose, onSubmit }: Props) {
  if (!isOpen || ticketId == null) return null
  return <Dialog key={ticketId} ticketId={ticketId} ticketNumber={ticketNumber} onClose={onClose} onSubmit={onSubmit} />
}

function Dialog({
  ticketId,
  ticketNumber,
  onClose,
  onSubmit,
}: Omit<Props, 'isOpen' | 'ticketId'> & { ticketId: number }) {
  const formId = useId()
  const [reason, setReason] = useState('')
  const [expected, setExpected] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [dateError, setDateError] = useState('')
  const [banner, setBanner] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // A ref, not `submitting`: a fast double-click fires before React re-renders.
  const inFlight = useRef(false)
  const remaining = HOLD_REASON_MAX - reason.length

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (inFlight.current) return
    setBanner('')

    const reasonProblem = validateHoldReason(reason) ?? ''
    const dateProblem = validateExpectedDate(expected) ?? ''
    setReasonError(reasonProblem)
    setDateError(dateProblem)
    if (reasonProblem || dateProblem) return

    inFlight.current = true
    setSubmitting(true)
    try {
      await onSubmit(ticketId, reason.trim(), expected)
      onClose()
    } catch (err) {
      console.error(err)
      const errors = isApiError(err) ? err.errors : undefined
      if (errors?.reason?.[0] || errors?.expected_date?.[0]) {
        setReasonError(errors.reason?.[0] ?? '')
        setDateError(errors.expected_date?.[0] ?? '')
      } else {
        setBanner(getErrorMessage(err, "Couldn't put this ticket on hold. Try again."))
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
      title={`Put ticket ${ticketNumber ?? ''} on hold`.replace('  ', ' ')}
      size="md"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form={formId} disabled={submitting} className={btnPrimary}>
            <Pause size={14} aria-hidden="true" />
            {submitting ? 'Saving…' : 'Put on hold'}
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-gray-600">
        The ticket stays open but waits, for example for parts. Its timer pauses until you resume the work.
      </p>
      <form id={formId} onSubmit={handleSubmit} noValidate className="space-y-4">
        {banner && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {banner}
          </p>
        )}

        <Field
          label="Reason"
          required
          error={reasonError}
          hint={
            <span className="flex justify-between gap-3">
              <span>
                {HOLD_REASON_MIN}–{HOLD_REASON_MAX} characters.
              </span>
              <span
                className={`tabular-nums ${remaining <= 20 ? 'font-medium text-amber-700' : ''}`}
                aria-label={`${remaining} characters left`}
              >
                {reason.length}/{HOLD_REASON_MAX}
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
              maxLength={HOLD_REASON_MAX}
              rows={3}
              disabled={submitting}
              autoFocus
              className={`${fieldClass(control['aria-invalid'])} resize-y`}
            />
          )}
        </Field>

        <Field label="Expected date (optional)" error={dateError} hint="When the parts or the work are expected.">
          {control => (
            <input
              {...control}
              type="date"
              min={toYmd(new Date())}
              value={expected}
              onChange={e => {
                setExpected(e.target.value)
                if (dateError) setDateError('')
              }}
              disabled={submitting}
              className={fieldClass(control['aria-invalid'])}
            />
          )}
        </Field>
      </form>
    </Modal>
  )
}
