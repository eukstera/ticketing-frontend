import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/auth'
import { setRequesterEmail } from '@/lib/tickets'
import {
  REQUESTER_EMAIL_MAX,
  canEditRequesterEmail,
  canSendConfirmationNow,
  validateOptionalEmail,
  validateRequesterEmail,
} from '@/lib/requesterEmail'

const head = { id: 1, department_id: 2, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const otherStaff = { id: 8, department_id: 3, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const secretary = { id: 9, department_id: 1, role: { id: 3, name: 'Encoder', key: 'encoder' } } as AuthUser

describe('validateRequesterEmail', () => {
  it('accepts a normal address, with spaces around it', () => {
    expect(validateRequesterEmail('maria@example.com')).toBeNull()
    expect(validateRequesterEmail('  a.b+c@mail.example.ph ')).toBeNull()
  })

  it('asks for an address when blank', () => {
    expect(validateRequesterEmail('')).toBe('Enter an email address.')
    expect(validateRequesterEmail('   ')).toBe('Enter an email address.')
  })

  it.each(['maria', 'maria@', '@example.com', 'maria@example', 'ma ria@example.com'])('rejects %j', value => {
    expect(validateRequesterEmail(value)).toBe('Enter a valid email address.')
  })

  it('rejects an address longer than 255 characters', () => {
    const long = `${'a'.repeat(REQUESTER_EMAIL_MAX)}@example.com`
    expect(validateRequesterEmail(long)).toBe('Email must be at most 255 characters.')
  })

  it('validateOptionalEmail lets a blank through but still checks the format', () => {
    expect(validateOptionalEmail('')).toBeNull()
    expect(validateOptionalEmail('  ')).toBeNull()
    expect(validateOptionalEmail('x')).toBe('Enter a valid email address.')
  })
})

describe('canEditRequesterEmail', () => {
  const t = (status: string, department_id = 1) => ({ status, department_id })

  it('lets handling-department staff and Section Heads, before and after completion', () => {
    for (const status of ['Open', 'In-progress', 'Pending Confirmation', 'Completed', 'Overdue']) {
      expect(canEditRequesterEmail(t(status), staff)).toBe(true)
      expect(canEditRequesterEmail(t(status), head)).toBe(true)
    }
  })

  it('never lets a Section Secretary, staff of another department, or nobody', () => {
    expect(canEditRequesterEmail(t('Pending Confirmation'), secretary)).toBe(false)
    expect(canEditRequesterEmail(t('Open'), otherStaff)).toBe(false)
    expect(canEditRequesterEmail(t('Open'), null)).toBe(false)
  })

  it('has nothing to edit on a reserved or voided ticket', () => {
    expect(canEditRequesterEmail(t('Blank'), head)).toBe(false)
    expect(canEditRequesterEmail(t('Void'), staff)).toBe(false)
  })

  it('offers "send now" only while a confirmation is pending', () => {
    expect(canSendConfirmationNow('Pending Confirmation')).toBe(true)
    expect(canSendConfirmationNow('In-progress')).toBe(false)
  })
})

describe('setRequesterEmail', () => {
  const fetchMock = vi.fn()
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const ok = { success: true, message: 'Saved', result: { requester_email: 'a@b.co', confirmation: null } }

  function lastRequest() {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    return { path: new URL(url).pathname, method: init.method, body: JSON.parse(init.body as string) }
  }

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockResolvedValue(json(ok))
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('PATCHes the trimmed address with resend false', async () => {
    await setRequesterEmail(42, '  a@b.co ', false)
    expect(lastRequest()).toEqual({
      path: '/api/tickets/42/requester-email',
      method: 'PATCH',
      body: { requester_email: 'a@b.co', resend: false },
    })
  })

  it('PATCHes with resend true', async () => {
    await setRequesterEmail(42, 'a@b.co', true)
    expect(lastRequest().body).toEqual({ requester_email: 'a@b.co', resend: true })
  })

  it('rejects with the API status and field errors on a 422', async () => {
    fetchMock.mockResolvedValue(json({ message: 'Invalid', errors: { requester_email: ['Bad address.'] } }, 422))
    await expect(setRequesterEmail(42, 'x', false)).rejects.toMatchObject({ status: 422, errors: { requester_email: ['Bad address.'] } })
  })
})
