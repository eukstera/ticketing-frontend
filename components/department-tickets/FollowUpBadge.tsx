import { MessageCircleQuestion } from 'lucide-react'
import { badgeBase } from '@/lib/styles'

/** Amber "Follow-up" tag: the requester asked again and no staff reply has answered yet. */
export default function FollowUpBadge({ ticket }: { ticket: { follow_up_pending?: boolean } }) {
  if (!ticket.follow_up_pending) return null
  return (
    <span className={`${badgeBase} gap-1 bg-amber-100 text-amber-800`} title="The requester is waiting for a reply">
      <MessageCircleQuestion size={12} aria-hidden="true" />
      Follow-up
    </span>
  )
}
