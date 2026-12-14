// components/CommentsModal.tsx
'use client'

import Modal from '@/components/ui/Modal'
import CommentThread from '@/components/comments/CommentThread'

interface Props {
  isOpen: boolean
  ticketId: number | null
  onClose: () => void
  onCommentAdded: () => void
  /** The ticket was deleted while the comments were open. */
  onGone?: () => void
  /** The user is the lead or a buddy of the open ticket. */
  canHandle?: boolean
}

// The comment logic lives in CommentThread (shared with the ticket detail
// page). It is mounted only while open and keyed by ticket, so loading and
// editing state resets on close or ticket switch.
export default function CommentsModal({ isOpen, ticketId, onClose, onCommentAdded, onGone, canHandle }: Props) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Comments" size="lg">
      {ticketId != null && (
        <CommentThread key={ticketId} ticketId={ticketId} onChanged={onCommentAdded} onGone={onGone} canHandle={canHandle} />
      )}
    </Modal>
  )
}
