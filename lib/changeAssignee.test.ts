import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/auth'
import { changeAssignee } from '@/lib/tickets'
import { canChangeAssignee, creditsMove, validateAssigneeReason } from '@/lib/changeAssignee'

const head = { id: 1, department_id: 2, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const secretary = { id: 9, department_id: 1, role: { id: 3, name: 'Encoder', key: 'encoder' } } as AuthUser

describe('canChangeAssignee', () => {
  it.each(['In-progress', 'Overdue', 'Pending Confirmation', 'Completed'])('lets a Section Head on %s', status => {
    expect(canChangeAssignee({ status }, head)).toBe(true)
  })

  it.each(['Open', 'Blank', 'Void', 'False Alarm'])('not even a Section Head on %s', status => {
    expect(canChangeAssignee({ status }, head)).toBe(false)
  })

  it('never a Normal User, a Section Secretary or nobody', () => {
    for (const user of [staff, secretary, null]) expect(canChangeAssignee({ status: 'In-progress' }, user)).toBe(false)
  })

  it('moves the credit only on finished tickets', () => {
    expect(creditsMove('Pending Confirmation')).toBe(true)
    expect(creditsMove('Completed')).toBe(true)
    expect(creditsMove('In-progress')).toBe(false)
  })

  it('reason is optional, up to 255', () => {
    expect(validateAssigneeReason('')).toBeNull()
    expect(validateAssigneeReason('a'.repeat(255))).toBeNull()
    expect(validateAssigneeReason('a'.repeat(256))).toBe('Reason must be at most 255 characters.')
  })
})

describe('changeAssignee', () => {
  const fetchMock = vi.fn()
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const last = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    return { path: new URL(url).pathname, method: init.method, body: JSON.parse(init.body as string) }
  }

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockImplementation(async () => json({ success: true, message: 'Assigned personnel changed', result: { ticket: {} } }))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('PATCHes user_id and the trimmed reason', async () => {
    await changeAssignee(42, 8, '  Ana did the work ')
    expect(last()).toEqual({ path: '/api/tickets/42/assignee', method: 'PATCH', body: { user_id: 8, reason: 'Ana did the work' } })
  })

  it('leaves the reason out when blank or missing', async () => {
    await changeAssignee(42, 8, '   ')
    expect(last().body).toEqual({ user_id: 8 })
    await changeAssignee(42, 8)
    expect(last().body).toEqual({ user_id: 8 })
  })
})
