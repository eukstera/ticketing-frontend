// components/tickets/MissingEmailModal.tsx
'use client'

import { FormEvent, useId, useState } from 'react'
import { Mail } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import Field, { fieldClass } from '@/components/ui/Field'
import { REQUESTER_EMAIL_MAX, validateRequesterEmail } from '@/lib/requesterEmail'
import { btnPrimary, btnSecondary } from '@/lib/styles'

interface Props {
  isOpen: boolean
  /** The address was typed and is valid: the form puts it in the field and submits. */
  onAdd: (email: string) => void
  /** Go on without an address. */
  onSkip: () => void
  /** Escape, the X or the backdrop: back to the form, nothing submitted. */
  onClose: () => void
}

/**
 * Shown when Create Ticket is submitted with no requester email: without one the
 * requester can't confirm the work. Mount-on-open, so the box starts empty.
 */
export default function MissingEmailModal({ isOpen, onAdd, onSkip, onClose }: Props) {
  if (!isOpen) return null
  return <Dialog onAdd={onAdd} onSkip={onSkip} onClose={onClose} />
}

function Dialog({ onAdd, onSkip, onClose }: Omit<Props, 'isOpen'>) {
  const formId = useId()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const problem = validateRequesterEmail(email)
    if (problem) {
      setError(problem)
      return
    }
    onAdd(email.trim())
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="No requester email?"
      size="md"
      footer={
        <>
          <button type="button" onClick={onSkip} className={btnSecondary}>
            Submit without email
          </button>
          <button type="submit" form={formId} className={btnPrimary}>
            <Mail size={14} aria-hidden="true" />
            Add email
          </button>
        </>
      }
    >
      <p className="mb-4 text-sm text-gray-600">
        Without an email address the requester can&apos;t confirm the work, and a Section Head will have to close the
        ticket for them.
      </p>
      <form id={formId} onSubmit={handleSubmit} noValidate>
        <Field label="Requester email" error={error}>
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
                if (error) setError('')
              }}
              placeholder="name@example.com"
              className={fieldClass(control['aria-invalid'])}
            />
          )}
        </Field>
      </form>
    </Modal>
  )
}
