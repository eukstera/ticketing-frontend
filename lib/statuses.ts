// Ticket statuses: the ids and labels the API uses (StatusSeeder), the rule checks that
// compare them, and the one place that decides how a status is shown to people.

/** Status ids as seeded by the API. */
export const STATUS_ID = {
  OPEN: 1,
  IN_PROGRESS: 2,
  COMPLETED: 3,
  OVERDUE: 4,
  FALSE_ALARM: 5,
  PENDING_CONFIRMATION: 6,
  BLANK: 7,
  VOID: 8,
  PENDING: 9,
} as const

/** The labels the API sends (never shown as is for "In-progress"; see statusLabel). */
export const STATUS_API_LABEL = {
  [STATUS_ID.OPEN]: 'Open',
  [STATUS_ID.IN_PROGRESS]: 'In-progress',
  [STATUS_ID.COMPLETED]: 'Completed',
  [STATUS_ID.OVERDUE]: 'Overdue',
  [STATUS_ID.FALSE_ALARM]: 'False Alarm',
  [STATUS_ID.PENDING_CONFIRMATION]: 'Pending Confirmation',
  [STATUS_ID.BLANK]: 'Blank',
  [STATUS_ID.VOID]: 'Void',
  [STATUS_ID.PENDING]: 'Pending',
} as const

const ID_BY_LABEL: Record<string, number> = Object.fromEntries(
  Object.entries(STATUS_API_LABEL).map(([id, label]) => [label, Number(id)])
)

/** Anything that carries a status: a list row (label, maybe an id) or a status label alone. */
export interface HasStatus {
  status: string
  status_id?: number
}

/**
 * The id of a ticket's status. List rows carry the label (and an id from newer servers);
 * the label is read first so both shapes give the same answer.
 */
export function statusIdOf(ticket: HasStatus): number | undefined {
  return ID_BY_LABEL[ticket.status] ?? ticket.status_id
}

export function isStatus(ticket: HasStatus, ...ids: number[]): boolean {
  const id = statusIdOf(ticket)
  return id !== undefined && ids.includes(id)
}

// What people read. The database and the API keep "In-progress".
const DISPLAY_LABEL: Record<string, string> = { 'In-progress': 'Processing' }

/** The status as shown to users: "In-progress" reads "Processing"; every other label as is. */
export function statusLabel(label: string): string {
  return DISPLAY_LABEL[label] ?? label
}
