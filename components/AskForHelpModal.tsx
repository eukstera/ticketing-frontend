// components/AskForHelpModal.tsx
'use client'

import { HandHelping } from 'lucide-react'
import ReasonDialog from '@/components/ReasonDialog'
import { HELP_NOTE_MAX, validateHelpNote } from '@/lib/handlers'
import { btnPrimary } from '@/lib/styles'

interface Props {
  isOpen: boolean
  ticketId: number | null
  ticketNumber?: string
  onClose: () => void
  /** Sends the request. Throw to keep the dialog open; the message is shown inline. */
  onSubmit: (ticketId: number, note: string) => Promise<void>
}

/** The lead asks department staff for help, with an optional note. Mount-on-open. */
export default function AskForHelpModal({ isOpen, ticketId, ticketNumber, onClose, onSubmit }: Props) {
  if (!isOpen || ticketId == null) return null
  return (
    <ReasonDialog
      key={ticketId}
      title={`Ask for help on ${ticketNumber ?? 'this ticket'}`}
      intro="Department staff see your request. The first one to accept joins this ticket as a helper, with the same rights as you."
      label="Note (optional)"
      apiField="note"
      min={0}
      max={HELP_NOTE_MAX}
      required={false}
      hintText="What do you need a hand with?"
      validate={validateHelpNote}
      confirmClass={btnPrimary}
      confirmLabel="Ask for help"
      pendingLabel="Sending…"
      confirmIcon={HandHelping}
      failureFallback="Couldn't send the request. Try again."
      onClose={onClose}
      onSubmit={note => onSubmit(ticketId, note)}
    />
  )
}
