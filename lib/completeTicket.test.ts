import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { completeTicket } from '@/lib/complete'

const fetchMock = vi.fn()
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const paths = () => fetchMock.mock.calls.map(([url, init]) => `${(init as RequestInit).method ?? 'GET'} ${new URL(url as string).pathname}`)
const detail = (label: string) => json({ result: { ticket: { id: 42, status: { id: 3, label }, confirmation: null } } })

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('completeTicket (a slow save can lose the response)', () => {
  it('returns the confirmation from the normal response without re-fetching', async () => {
    const confirmation = { state: 'pending', requester_email: 'a@b.c', mail: { status: 'sent' } }
    fetchMock.mockResolvedValue(json({ result: { confirmation } }))
    await expect(completeTicket(42, 'Replaced the switch.')).resolves.toEqual({ confirmation })
    expect(paths()).toEqual(['POST /api/tickets/42/complete'])
  })

  it('network error, then the ticket is Pending Confirmation: treated as success', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(detail('Pending Confirmation'))
    await expect(completeTicket(42, 'Replaced the switch.')).resolves.toEqual({ confirmation: null })
    expect(paths()).toEqual(['POST /api/tickets/42/complete', 'GET /api/tickets/42'])
  })

  it('a gateway timeout (504) is handled the same way', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 504)).mockResolvedValueOnce(detail('Pending Confirmation'))
    await expect(completeTicket(42, 'Replaced the switch.')).resolves.toBeDefined()
    expect(paths()).toHaveLength(2)
  })

  it('network error, ticket still In-progress: the original error is thrown', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(detail('In-progress'))
    await expect(completeTicket(42, 'Replaced the switch.')).rejects.toMatchObject({ status: 0 })
    expect(paths()).toHaveLength(2)
  })

  it('network error and the re-fetch fails too: the original error is thrown', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(completeTicket(42, 'Replaced the switch.')).rejects.toBeInstanceOf(ApiError)
  })

  it.each([403, 409, 422, 500])('a %i is not a lost response: no re-fetch', async status => {
    fetchMock.mockResolvedValue(json({ message: 'No.' }, status))
    await expect(completeTicket(42, 'Replaced the switch.')).rejects.toMatchObject({ status })
    expect(paths()).toEqual(['POST /api/tickets/42/complete'])
  })
})
