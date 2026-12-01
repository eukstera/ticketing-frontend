import { toPaginator, buildQuery, ADMIN_PER_PAGE, type Paginator } from '@/lib/admin'
import { api, isApiError } from '@/lib/api'

// The "Deleted tickets" admin page: tickets a Section Head soft-deleted, and the
// restore that puts one back. Section Head only (the API answers 403 otherwise).

export interface DeletedTicket {
  id: number
  ticket_number: string
  /** Status label at the time of deletion. */
  status: string
  /** Department name. */
  department: string | null
  requested_at: string | null
  deleted_at: string
  deleted_by_name: string | null
  delete_reason: string | null
}

export const DELETED_TICKETS_ENDPOINT = '/admin/deleted-tickets'

/** Toast when a restore meets a ticket that is already back (or never existed). */
export const ALREADY_RESTORED_MESSAGE = 'This ticket was already restored.'

/** GET /admin/deleted-tickets: newest deletion first; `search` is a partial ticket number. */
export async function listDeletedTickets(
  query: { page: number; search: string; per_page?: number },
  signal?: AbortSignal
): Promise<Paginator<DeletedTicket>> {
  const res = await api.get<{ result: { tickets?: unknown } }>(
    `${DELETED_TICKETS_ENDPOINT}${buildQuery({ page: query.page, per_page: query.per_page ?? ADMIN_PER_PAGE, search: query.search })}`,
    { signal }
  )
  return toPaginator<DeletedTicket>(res.result?.tickets)
}

/** POST /tickets/{id}/restore (no body). */
export function restoreTicket(id: number) {
  return api.post(`/tickets/${id}/restore`, undefined)
}

/** A restore that hit a ticket that isn't deleted any more. */
export function isAlreadyRestored(err: unknown): boolean {
  return isApiError(err) && err.status === 404
}
