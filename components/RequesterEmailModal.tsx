// components/RequesterEmailModal.tsx
'use client'

import { FormEvent, useId, useRef, useState } from 'react'
import { Mail } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Field, { fieldClass } from '@/components/ui/Field'
import { getErrorMessage, isApiError } from '@/lib/api'
import { REQUESTER_EMAIL_HINT, REQUESTER_EMAIL_MAX, validateRequesterEmail } from '@/lib/requesterEmail'
import { btnPrimary, btnSecondary } from '@/lib/styles'

// On a Pending Confirmation ticket the hint follows the checkbox.
const SEND_NOW_HINT = 'A new confirmation link is sent to this address.'
const SAVE_ONLY_HINT = 'Saved for the next confirmation email.'

interface Props {
  isOpen: boolean
  ticketId: number | null
  /** The address on file, if any: the box starts with it ("Change"). */
  currentEmail?: string | null
  /** The ticket is Pending Confirmation: offer to send the confirmation email right away. */
  canSendNow: boolean
  onClose: () => void
  /** Saves the address. Throw to keep the dialog open; the message is shown inline. */
  onSubmit: (ticketId: number, email: string, resend: boolean) => Promise<void>
}

/**
 * Add or change the requester's email on an existing ticket. While the ticket waits
 * for the requester's confirmation, a checkbox (on by default) also sends the email.
 * Mount-on-open, so the box starts from the saved address each time.
 */
export default function RequesterEmailModal({ isOpen, ticketId, currentEmail, canSendNow, onClose, onSubmit }: Props) {
  if (!isOpen || ticketId == null) return null
  return (
    <Dialog
      key={ticketId}
      ticketId={ticketId}
      currentEmail={currentEmail}
      canSendNow={canSendNow}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  )
}

function Dialog({
  ticketId,
  currentEmail,
  canSendNow,
  onClose,
  onSubmit,
}: Omit<Props, 'isOpen' | 'ticketId'> & { ticketId: number }) {
  const formId = useId()
  const [email, setEmail] = useState(currentEmail ?? '')
  const [send, setSend] = useState(true)
  const [fieldError, setFieldError] = useState('')
  const [banner, setBanner] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // A ref, not `submitting`: a fast double-click fires before React re-renders.
  const inFlight = useRef(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (inFlight.current) return
    setBanner('')

    const problem = validateRequesterEmail(email)
    if (problem) {
      setFieldError(problem)
      return
    }
    setFieldError('')

    inFlight.current = true
    setSubmitting(true)
    try {
      await onSubmit(ticketId, email.trim(), canSendNow && send)
      onClose()
    } catch (err) {
      console.error(err)
      const serverMessage = isApiError(err) ? err.errors?.requester_email?.[0] : undefined
      if (serverMessage) setFieldError(serverMessage)
      else setBanner(getErrorMessage(err, "Couldn't save the requester email. Try again."))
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
      title="Requester email"
      size="md"
      closeOnBackdrop={!submitting}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className={btnSecondary}>
            Cancel
          </button>
          <button type="submit" form={formId} disabled={submitting} className={btnPrimary}>
            <Mail size={14} aria-hidden="true" />
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} noValidate>
        {banner && (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {banner}
          </p>
        )}

        <Field label="Email address" required error={fieldError} hint={canSendNow ? (send ? SEND_NOW_HINT : SAVE_ONLY_HINT) : REQUESTER_EMAIL_HINT}>
          {control => (
            <input
              {...control}
              type="email"
              autoComplete="off"
              autoFocus
              maxLength={REQUESTER_EMAIL_MAX}
              value={email}
              onChange={e => {
                setEmail(e.target.value)
                if (fieldError) setFieldError('')
              }}
              disabled={submitting}
              placeholder="name@example.com"
              className={fieldClass(control['aria-invalid'])}
            />
          )}
        </Field>

        {canSendNow && (
          <label className="mt-4 flex items-start gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={send}
              onChange={e => setSend(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-2 focus:ring-blue-500"
            />
            <span>Send the confirmation email now</span>
          </label>
        )}
      </form>
    </Modal>
  )
}
