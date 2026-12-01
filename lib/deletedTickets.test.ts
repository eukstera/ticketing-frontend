import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { isAlreadyRestored, listDeletedTickets, restoreTicket } from '@/lib/deletedTickets'

const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const call = (n = 0) => {
  const [url, init] = fetchMock.mock.calls[n]
  const u = new URL(url as string)
  return { method: (init as RequestInit).method, path: u.pathname, query: u.searchParams, body: (init as RequestInit).body }
}

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('listDeletedTickets', () => {
  it('GETs /admin/deleted-tickets with page, per_page and search, and reads result.tickets', async () => {
    const row = { id: 7, ticket_number: '10-007-2026', status: 'Open' }
    fetchMock.mockResolvedValue(
      json({ success: true, result: { tickets: { data: [row], current_page: 2, last_page: 3, per_page: 15, total: 31 } } })
    )

    const page = await listDeletedTickets({ page: 2, search: '10-007' })

    const c = call()
    expect(c.method).toBe('GET')
    expect(c.path).toBe('/api/admin/deleted-tickets')
    expect(Object.fromEntries(c.query)).toEqual({ page: '2', per_page: '15', search: '10-007' })
    expect(page).toEqual({ current_page: 2, last_page: 3, per_page: 15, total: 31, data: [row] })
  })

  it('leaves the search out of the query when it is empty', async () => {
    fetchMock.mockResolvedValue(json({ result: { tickets: { data: [], current_page: 1, last_page: 1, per_page: 15, total: 0 } } }))
    await listDeletedTickets({ page: 1, search: '' })
    expect(call().query.has('search')).toBe(false)
  })
})

describe('restoreTicket', () => {
  it('POSTs /tickets/{id}/restore with no body', async () => {
    fetchMock.mockResolvedValue(json({ success: true, message: 'Ticket restored', result: {} }))
    await restoreTicket(42)
    const c = call()
    expect(c.method).toBe('POST')
    expect(c.path).toBe('/api/tickets/42/restore')
    expect(c.body).toBeUndefined()
  })

  it('a 404 means it was already restored; other errors do not', () => {
    expect(isAlreadyRestored(new ApiError(404, 'Not found'))).toBe(true)
    expect(isAlreadyRestored(new ApiError(403, 'Forbidden'))).toBe(false)
    expect(isAlreadyRestored(new TypeError('Failed to fetch'))).toBe(false)
  })
})
