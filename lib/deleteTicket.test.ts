import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'
import { DELETE_REASON_MAX, canDeleteTicket, isTicketGone, validateDeleteReason } from '@/lib/deleteTicket'
import { deleteTicket } from '@/lib/tickets'

const user = (name: string, key?: string) => ({ id: 1, role: { id: 1, name, key } }) as AuthUser

describe('canDeleteTicket (Section Heads only)', () => {
  it('allows a Section Head', () => {
    expect(canDeleteTicket(user('Department Head', 'department-head'))).toBe(true)
  })
  it.each([
    ['a Normal User', user('Normal User', 'user')],
    ['a Section Secretary', user('Encoder', 'encoder')],
  ])('refuses %s', (_name, u) => {
    expect(canDeleteTicket(u)).toBe(false)
  })
  it('refuses a signed-out visitor', () => {
    expect(canDeleteTicket(null)).toBe(false)
    expect(canDeleteTicket(undefined)).toBe(false)
  })
})

describe('validateDeleteReason (optional, at most 255)', () => {
  it('accepts blank, short and exactly 255 characters', () => {
    expect(validateDeleteReason('')).toBeNull()
    expect(validateDeleteReason('Duplicate entry')).toBeNull()
    expect(validateDeleteReason('x'.repeat(DELETE_REASON_MAX))).toBeNull()
  })
  it('refuses 256 characters', () => {
    expect(validateDeleteReason('x'.repeat(DELETE_REASON_MAX + 1))).toMatch(/at most 255/)
  })
})

describe('isTicketGone', () => {
  it('is true for a 404 only', () => {
    expect(isTicketGone(new ApiError(404, 'x'))).toBe(true)
    expect(isTicketGone(new ApiError(403, 'x'))).toBe(false)
    expect(isTicketGone(new ApiError(409, 'x'))).toBe(false)
    expect(isTicketGone(new Error('x'))).toBe(false)
  })
})

describe('deleteTicket (API call)', () => {
  const fetchMock = vi.fn()
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const lastRequest = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    return { path: new URL(url).pathname, method: init.method, body: init.body as string | undefined }
  }

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset()
    fetchMock.mockResolvedValue(json({ success: true, message: 'Ticket deleted', result: {} }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('sends DELETE /tickets/{id} with the trimmed reason', async () => {
    await deleteTicket(42, '  Duplicate of 10-004  ')
    expect(lastRequest()).toEqual({
      path: '/api/tickets/42',
      method: 'DELETE',
      body: JSON.stringify({ reason: 'Duplicate of 10-004' }),
    })
  })

  it.each([undefined, '', '   '])('leaves the body out for a blank reason (%j)', async reason => {
    await deleteTicket(42, reason)
    expect(lastRequest()).toEqual({ path: '/api/tickets/42', method: 'DELETE', body: undefined })
  })

  it.each([403, 404, 422])('throws the API error for a %i', async status => {
    fetchMock.mockResolvedValue(json({ success: false, message: 'No.', errors: { reason: ['Too long.'] } }, status))
    await expect(deleteTicket(42, 'x')).rejects.toMatchObject({ status })
  })
})
