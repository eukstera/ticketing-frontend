import { HandHelping, Users } from 'lucide-react'
import { badgeBase } from '@/lib/styles'

/** "Help needed" when the lead has an open help request; "Helper" on tickets the user works as a buddy. */
export function hasHelpBadge(ticket: { open_help_request?: unknown; is_buddy?: boolean }): boolean {
  return !!ticket.open_help_request || ticket.is_buddy === true
}

export default function HelpBadges({ ticket }: { ticket: { open_help_request?: unknown; is_buddy?: boolean } }) {
  if (!hasHelpBadge(ticket)) return null
  return (
    <>
      {!!ticket.open_help_request && (
        <span className={`${badgeBase} gap-1 bg-violet-100 text-violet-800`} title="The lead is asking the department for a hand">
          <HandHelping size={12} aria-hidden="true" />
          Help needed
        </span>
      )}
      {ticket.is_buddy === true && (
        <span className={`${badgeBase} gap-1 bg-sky-100 text-sky-800`} title="You are helping on this ticket">
          <Users size={12} aria-hidden="true" />
          Helper
        </span>
      )}
    </>
  )
}
