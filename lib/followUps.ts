import { api } from '@/lib/api'
import type { FeedPage } from '@/lib/newTicketWatcher'

// The requester follow-up feed: messages a requester sent on a ticket. A
// "follow-up" (is_follow_up) rings the alarm; an ordinary message only adds a quiet
// bell entry. The server decides who gets rows (the assignee, or the handling
// department's staff and Section Heads when nobody is assigned), so nothing is filtered here.

export interface FollowUp {
  /** The message id (the feed cursor). */
  id: number
  ticket_id: number
  ticket_number: string
  department_id: number
  priority_id: number | null
  priority: string | null
  requester: string | null
  body: string
  is_follow_up: boolean
  assigned_user: number | null
  assigned_name: string | null
  created_at: string
}

export const FOLLOW_UP_PREVIEW_CHARS = 80

/** The first `max` characters of the message, on one line, with … when cut. */
export function clipBody(body: string | null | undefined, max = FOLLOW_UP_PREVIEW_CHARS): string {
  const text = (body ?? '').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

/** "Follow-up on 10-005-2026: Still no answer" / "Message on 10-005-2026: Thanks". */
export function followUpTitle(f: Pick<FollowUp, 'ticket_number' | 'is_follow_up'>): string {
  return `${f.is_follow_up ? 'Follow-up' : 'Message'} on ${f.ticket_number}`
}

export function followUpLine(f: Pick<FollowUp, 'ticket_number' | 'is_follow_up' | 'body'>, max = FOLLOW_UP_PREVIEW_CHARS): string {
  const body = clipBody(f.body, max)
  return body ? `${followUpTitle(f)}: ${body}` : followUpTitle(f)
}

/** One toast line per poll, however many follow-ups arrived: the count plus the first. */
export function describeFollowUps(items: FollowUp[], max = 60): string {
  if (items.length === 1) return followUpLine(items[0], max)
  return `${items.length} follow-ups, starting with ${followUpLine(items[0], max)}`
}

/**
 * Omit afterId for the first poll: the API then returns no rows, only the baseline
 * latest_id (same cursor envelope as /tickets/new).
 */
export async function getFollowUps(afterId?: number, signal?: AbortSignal): Promise<FeedPage<FollowUp>> {
  const query = afterId === undefined ? '' : `?${new URLSearchParams({ after_id: String(afterId) })}`
  const res = await api.get<{ result: { follow_ups?: FollowUp[]; latest_id?: number; has_more?: boolean } }>(
    `/tickets/follow-ups${query}`,
    { signal }
  )
  const r = res.result ?? {}
  return {
    tickets: Array.isArray(r.follow_ups) ? r.follow_ups : [],
    latest_id: typeof r.latest_id === 'number' ? r.latest_id : (afterId ?? 0),
    has_more: r.has_more === true,
  }
}
