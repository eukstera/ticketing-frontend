/**
 * Coloured status badge in the ticket tables; a Void ticket shows its void reason on hover.
 * An Open ticket also shows its take clock under the badge (`withTake={false}` leaves it out).
 */
import { DepartmentTicket } from '@/types'
import { statusBadgeClass } from '@/lib/styles'
import { statusLabel } from '@/lib/statuses'
import TakeTimer from './TakeTimer'
import FollowUpBadge from './FollowUpBadge'
import HelpBadges, { hasHelpBadge } from './HelpBadges'
import { takeState } from '@/lib/take'
import { VOID_STATUS } from '@/lib/blankJobOrder'

export default function StatusCell({ ticket, withTake = true }: { ticket: DepartmentTicket; withTake?: boolean }) {
  return (
    <>
      <span
        className={statusBadgeClass(ticket.status)}
        title={ticket.status === VOID_STATUS && ticket.void_activity?.remarks ? `Voided: ${ticket.void_activity.remarks}` : undefined}
      >
        {statusLabel(ticket.status)}
      </span>
      {withTake && (takeState(ticket) || ticket.follow_up_pending || hasHelpBadge(ticket)) && (
        <span className="mt-1 flex flex-col items-start gap-1">
          <TakeTimer ticket={ticket} />
          <FollowUpBadge ticket={ticket} />
          <HelpBadges ticket={ticket} />
        </span>
      )}
    </>
  )
}
