import { Clock } from 'lucide-react'
import { takeState } from '@/lib/take'
import { badgeBase } from '@/lib/styles'
import type { DepartmentTicket } from '@/types'

/**
 * The take clock of an Open ticket: the working time left to take it, or a red
 * "Late to take" badge with how late. Nothing for other statuses or an older API.
 */
export default function TakeTimer({ ticket }: { ticket: Pick<DepartmentTicket, 'status' | 'status_id' | 'take_remaining_minutes' | 'is_take_late'> }) {
  const state = takeState(ticket)
  if (!state) return null
  if (state.kind === 'late') {
    return (
      <span className="flex flex-col items-start gap-0.5">
        <span className={`${badgeBase} bg-red-100 text-red-800`}>{state.label}</span>
        {state.detail && <span className="text-xs text-red-700">{state.detail}</span>}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs text-gray-600">
      <Clock size={12} aria-hidden="true" />
      {state.label}
    </span>
  )
}
