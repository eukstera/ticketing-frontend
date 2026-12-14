import { api } from '@/lib/api'
import { clipBody } from '@/lib/followUps'
import type { FeedPage } from '@/lib/newTicketWatcher'

// The buddy-system feed (GET /help-events): a colleague asked for help, you were added
// as a helper, or someone accepted your request. Same cursor envelope as /tickets/follow-ups.

export type HelpEventType = 'help_requested' | 'added_as_helper' | 'help_accepted'

export interface HelpEvent {
  /** The feed cursor. */
  id: number
  type: HelpEventType
  /** The API's say on ringing; help_accepted is always quiet. */
  alarm?: boolean
  ticket_id: number
  ticket_number: string
  actor_name: string | null
  note: string | null
  /** Set on help_requested: what the bell's Accept button accepts. */
  help_request_id: number | null
  created_at: string
}

export const HELP_NOTE_PREVIEW_CHARS = 80

/** "Help needed on 10-005-2026: Need a second pair of hands" / "You were added as helper on …" / "Ana joined … as helper". */
export function helpEventText(e: Pick<HelpEvent, 'type' | 'ticket_number' | 'actor_name' | 'note'>): string {
  switch (e.type) {
    case 'help_requested': {
      const note = clipBody(e.note, HELP_NOTE_PREVIEW_CHARS)
      return note ? `Help needed on ${e.ticket_number}: ${note}` : `Help needed on ${e.ticket_number}`
    }
    case 'added_as_helper':
      return `You were added as helper on ${e.ticket_number}`
    default:
      return `${e.actor_name ?? 'Someone'} joined ${e.ticket_number} as helper`
  }
}

/** Requests and additions ring (the new-ticket sound); an accepted request is quiet. */
export function helpEventRings(e: Pick<HelpEvent, 'type' | 'alarm'>): boolean {
  return e.type !== 'help_accepted' && e.alarm !== false
}

/** One toast line per poll: the count plus the first. */
export function describeHelpEvents(events: HelpEvent[]): string {
  if (events.length === 1) return helpEventText(events[0])
  return `${events.length} help updates, starting with ${helpEventText(events[0])}`
}

/** Omit afterId on the first poll: the API then returns no rows, only the baseline latest_id. */
export async function getHelpEvents(afterId?: number, signal?: AbortSignal): Promise<FeedPage<HelpEvent>> {
  const query = afterId === undefined ? '' : `?${new URLSearchParams({ after_id: String(afterId) })}`
  const res = await api.get<{ result?: { events?: HelpEvent[]; latest_id?: number; has_more?: boolean }; events?: HelpEvent[]; latest_id?: number; has_more?: boolean }>(
    `/help-events${query}`,
    { signal }
  )
  const r = res.result ?? res
  return {
    tickets: Array.isArray(r.events) ? r.events : [],
    latest_id: typeof r.latest_id === 'number' ? r.latest_id : (afterId ?? 0),
    has_more: r.has_more === true,
  }
}
