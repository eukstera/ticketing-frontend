import { clipBody, type FollowUp } from '@/lib/followUps'
import { ticketSubject, type NewTicket } from '@/lib/newTickets'

// Client-side list behind the NavBar bell. A module singleton (every page mounts
// its own NavBar), mirrored in sessionStorage so a navigation or reload keeps
// the unread state; cleared on logout. The list is replaced, never mutated, so
// it can be a useSyncExternalStore snapshot.

export interface TicketNotification {
  /** The ticket id (also the detail page route). */
  id: number
  ticket_number: string
  subject: string
  requester: string | null
  /** When the ticket (or the message) was created (ISO 8601); shown as relative time. */
  created_at: string
  read: boolean
  /** Absent = a new ticket. A requester follow-up (rang the alarm) or an ordinary message (quiet). */
  kind?: 'follow_up' | 'message'
  /** Only for kind set: "m:<message id>", since `id` is the ticket and several messages share it. */
  key?: string
}

/** What identifies a list entry: the ticket for a new-ticket entry, the message for the others. */
export function notificationKey(n: Pick<TicketNotification, 'id' | 'key'>): string {
  return n.key ?? `t:${n.id}`
}

export const MAX_NOTIFICATIONS = 30
const STORAGE_KEY = 'ticket-notifications'

const EMPTY: readonly TicketNotification[] = []
const listeners = new Set<() => void>()
let items: readonly TicketNotification[] | null = null

function isNotification(v: unknown): v is TicketNotification {
  const n = v as Partial<TicketNotification> | null
  return (
    !!n &&
    typeof n.id === 'number' &&
    typeof n.ticket_number === 'string' &&
    typeof n.subject === 'string' &&
    typeof n.created_at === 'string' &&
    typeof n.read === 'boolean' &&
    (n.kind === undefined || n.kind === 'follow_up' || n.kind === 'message') &&
    (n.key === undefined || typeof n.key === 'string')
  )
}

// sessionStorage can throw or hold junk (private mode, blocked data, old format).
function load(): readonly TicketNotification[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isNotification).slice(0, MAX_NOTIFICATIONS) : []
  } catch {
    return []
  }
}

function set(next: readonly TicketNotification[]) {
  items = next
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Not mirrored; the list still holds for this page load.
  }
  listeners.forEach(l => l())
}

/** Newest first. The same array is returned until something changes. */
export function getNotifications(): readonly TicketNotification[] {
  if (items === null) items = load()
  return items
}

export function getServerNotifications(): readonly TicketNotification[] {
  return EMPTY
}

export function unreadCount(list: readonly TicketNotification[]): number {
  return list.reduce((n, item) => n + (item.read ? 0 : 1), 0)
}

export function subscribeNotifications(onChange: () => void) {
  listeners.add(onChange)
  return () => {
    listeners.delete(onChange)
  }
}

/** Adds unread notifications for tickets the list doesn't have yet. `tickets` is oldest first, as the API sends it. */
export function addNotifications(tickets: NewTicket[]) {
  const current = getNotifications()
  const known = new Set(current.map(notificationKey))
  const fresh: TicketNotification[] = []
  for (const t of tickets) {
    if (known.has(`t:${t.id}`)) continue
    known.add(`t:${t.id}`)
    fresh.unshift({
      id: t.id,
      ticket_number: t.ticket_number,
      subject: ticketSubject(t.subject),
      requester: t.requester,
      created_at: t.created_at,
      read: false,
    })
  }
  if (fresh.length === 0) return
  set([...fresh, ...current].slice(0, MAX_NOTIFICATIONS))
}

/** Adds unread entries for requester messages the list doesn't have yet. `rows` is oldest first. */
export function addFollowUps(rows: FollowUp[]) {
  const current = getNotifications()
  const known = new Set(current.map(notificationKey))
  const fresh: TicketNotification[] = []
  for (const f of rows) {
    const key = `m:${f.id}`
    if (known.has(key)) continue
    known.add(key)
    fresh.unshift({
      id: f.ticket_id,
      key,
      kind: f.is_follow_up ? 'follow_up' : 'message',
      ticket_number: f.ticket_number,
      subject: clipBody(f.body),
      requester: f.requester,
      created_at: f.created_at,
      read: false,
    })
  }
  if (fresh.length === 0) return
  set([...fresh, ...current].slice(0, MAX_NOTIFICATIONS))
}

/** A number is a new-ticket entry (the ticket id); a string is an entry's key ("m:<message id>"). */
export function markRead(idOrKey: number | string) {
  const key = typeof idOrKey === 'number' ? `t:${idOrKey}` : idOrKey
  const current = getNotifications()
  if (!current.some(n => notificationKey(n) === key && !n.read)) return
  set(current.map(n => (notificationKey(n) === key ? { ...n, read: true } : n)))
}

export function markAllRead() {
  const current = getNotifications()
  if (unreadCount(current) === 0) return
  set(current.map(n => (n.read ? n : { ...n, read: true })))
}

export function clearNotifications() {
  if (getNotifications().length === 0) return
  set(EMPTY)
}
