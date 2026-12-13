// components/ResumeTicketModal.tsx
'use client'

import { Play } from 'lucide-react'
import ReasonDialog from '@/components/ReasonDialog'
import { RESUME_NOTE_MAX, validateResumeNote } from '@/lib/hold'
import { btnSuccess } from '@/lib/styles'

interface Props {
  isOpen: boolean
  ticketId: number | null
  ticketNumber?: string
  onClose: () => void
  /** Resumes the work. Throw to keep the dialog open; the message is shown inline. */
  onSubmit: (ticketId: number, note: string) => Promise<void>
}

/** Take a Pending ticket back to work, with an optional note. */
export default function ResumeTicketModal({ isOpen, ticketId, ticketNumber, onClose, onSubmit }: Props) {
  if (!isOpen || ticketId == null) return null
  return (
    <ReasonDialog
      key={ticketId}
      title={`Resume work on ticket ${ticketNumber ?? ''}`.replace('  ', ' ')}
      intro={<p>The ticket goes back to Processing, or to Overdue if it is past its due date, and its timer continues.</p>}
      label="Note (optional)"
      apiField="note"
      min={0}
      max={RESUME_NOTE_MAX}
      rows={3}
      required={false}
      hintText="Recorded in the ticket history."
      validate={validateResumeNote}
      confirmClass={btnSuccess}
      confirmLabel="Resume work"
      pendingLabel="Resuming…"
      confirmIcon={Play}
      failureFallback="Couldn't resume this ticket. Try again."
      onClose={onClose}
      onSubmit={note => onSubmit(ticketId, note)}
    />
  )
}
