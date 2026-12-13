import { api } from './api'

// The conversation between staff and the requester (who writes from the GIS portal's
// Track page). Staff replies show to the requester as "<First name> (ICTS)".

export const MESSAGE_MAX = 1000
export const MESSAGE_POLL_MS = 20_000

export interface TicketMessage {
  id: number
  from: 'requester' | 'staff'
  name: string
  body: string
  /** The requester asked again because nobody answered. */
  is_follow_up: boolean
  /** When a staff reply answered this follow-up; null while it waits. */
  answered_at: string | null
  created_at: string
}

export interface MessagesResult {
  messages: TicketMessage[]
  /** False once the ticket is Completed, Void, Blank or a False Alarm: read-only. */
  chat_open: boolean
  /** False for a Section Secretary, who can read but not write. */
  can_reply: boolean
}

/** Messages of a ticket, oldest first; `afterId` returns only the newer ones. */
export function getMessages(ticketId: number, afterId?: number, signal?: AbortSignal) {
  const qs = afterId ? `?after_id=${afterId}` : ''
  return api.get<{ result: MessagesResult }>(`/tickets/${ticketId}/messages${qs}`, { signal })
}

/** Sends a staff reply (1..1000 characters). It answers the ticket's open follow-ups. */
export function postMessage(ticketId: number, body: string) {
  // The API answers 201 { message: "<text>", result: { message: <row>, follow_up_pending } }.
  return api.post<{ message?: TicketMessage | string; follow_up_pending?: boolean; result?: { message?: TicketMessage; follow_up_pending?: boolean } }>(
    `/tickets/${ticketId}/messages`,
    { body: body.trim() }
  )
}

/** The created row: `result.message` (the top-level `message` is the usual text; an object there is also accepted). */
export function sentMessage(res: Awaited<ReturnType<typeof postMessage>>): TicketMessage | null {
  const candidate = res.result?.message ?? (typeof res.message === 'object' ? res.message : undefined)
  return candidate && typeof candidate === 'object' ? candidate : null
}

/** Marks open follow-ups answered once a staff message arrived. */
export function applyAnswered(list: TicketMessage[], staff: TicketMessage): TicketMessage[] {
  return list.map(m => (m.is_follow_up && !m.answered_at ? { ...m, answered_at: staff.created_at } : m))
}

/** Appends new messages (by id, no repeats) and answers follow-ups on any staff reply among them. */
export function mergeMessages(current: TicketMessage[], incoming: TicketMessage[]): TicketMessage[] {
  const known = new Set(current.map(m => m.id))
  let next = current
  for (const m of incoming) {
    if (known.has(m.id)) continue
    known.add(m.id)
    next = [...(m.from === 'staff' ? applyAnswered(next, m) : next), m]
  }
  return next
}
