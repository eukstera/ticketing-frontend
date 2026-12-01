// components/DeleteTicketModal.tsx
'use client'

import { Trash2 } from 'lucide-react'
import ReasonDialog from '@/components/ReasonDialog'
import { DELETE_REASON_MAX, validateDeleteReason } from '@/lib/deleteTicket'
import { btnDanger } from '@/lib/styles'

interface Props {
  isOpen: boolean
  ticketId: number | null
  ticketNumber?: string
  onClose: () => void
  /** Deletes the ticket. Throw to keep the dialog open; the message is shown inline. `reason` is '' when left blank. */
  onSubmit: (ticketId: number, reason: string) => Promise<void>
}

/** Section Heads only: soft-delete a ticket of any status. The reason is optional. */
export default function DeleteTicketModal({ isOpen, ticketId, ticketNumber, onClose, onSubmit }: Props) {
  if (!isOpen || ticketId == null) return null
  return (
    <ReasonDialog
      key={ticketId}
      title={`Delete ticket ${ticketNumber ?? ''}?`.replace('  ', ' ')}
      intro={
        <p>
          It disappears from all lists, counts and reports. A Section Head can restore it from Admin › Deleted tickets.
          The ticket number is not reused.
        </p>
      }
      label="Reason (optional)"
      apiField="reason"
      min={0}
      max={DELETE_REASON_MAX}
      rows={3}
      required={false}
      hintText="Why it is being deleted."
      validate={validateDeleteReason}
      confirmClass={btnDanger}
      confirmLabel="Delete ticket"
      pendingLabel="Deleting…"
      confirmIcon={Trash2}
      failureFallback="Couldn't delete this ticket. Try again."
      onClose={onClose}
      onSubmit={reason => onSubmit(ticketId, reason)}
    />
  )
}
