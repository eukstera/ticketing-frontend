import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AuthUser } from '@/lib/auth'
import { canChangeAssignee, creditsMove } from '@/lib/changeAssignee'
import { canCompleteTicket } from '@/lib/complete'
import { canMarkFalseAlarm } from '@/lib/falseAlarm'
import { canDownloadJobOrder } from '@/lib/jobOrder'
import { isPendingConfirmation } from '@/lib/confirmation'
import { STATUS_API_LABEL, STATUS_ID, isStatus, statusIdOf, statusLabel } from '@/lib/statuses'
import { STATUS_STYLES, statusBadgeClass } from '@/lib/styles'
import { holdBannerText, validateExpectedDate, validateHoldReason, validateResumeNote } from '@/lib/hold'
import { holdTicket, resumeTicket } from '@/lib/tickets'

const head = { id: 1, department_id: 1, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser

describe('statusLabel', () => {
  it('shows "In-progress" as "Processing" and every other label as it is', () => {
    expect(statusLabel('In-progress')).toBe('Processing')
    for (const l of ['Open', 'Pending', 'Pending Confirmation', 'Completed', 'Overdue', 'False Alarm', 'Blank', 'Void', 'Anything']) {
      expect(statusLabel(l)).toBe(l)
    }
  })
})

describe('status ids', () => {
  it('match the API seeder order', () => {
    expect(Object.values(STATUS_ID)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(STATUS_API_LABEL[STATUS_ID.IN_PROGRESS]).toBe('In-progress')
    expect(STATUS_API_LABEL[STATUS_ID.PENDING]).toBe('Pending')
  })

  it('reads the id from the label, or from status_id when the label is unknown', () => {
    expect(statusIdOf({ status: 'Overdue' })).toBe(4)
    expect(statusIdOf({ status: 'Pending Confirmation' })).toBe(6)
    expect(statusIdOf({ status: 'Something New', status_id: 12 })).toBe(12)
    expect(statusIdOf({ status: 'Something New' })).toBeUndefined()
    expect(isStatus({ status: 'Open' }, STATUS_ID.OPEN, STATUS_ID.VOID)).toBe(true)
    expect(isStatus({ status: 'Something New' }, STATUS_ID.OPEN)).toBe(false)
  })
})

describe('the id-based rules behave as before', () => {
  const assigned = { id: 1, created_at: '', user: 'A', user_id: 7 }

  it('complete: only a Processing ticket, by its assignee', () => {
    expect(canCompleteTicket({ status: 'In-progress', assigned_activity: assigned }, staff)).toBe(true)
    for (const status of ['Open', 'Overdue', 'Pending', 'Pending Confirmation', 'Completed']) {
      expect(canCompleteTicket({ status, assigned_activity: assigned }, staff)).toBe(false)
    }
  })

  it('false alarm: Open, Blank, Processing and Overdue only, never Pending', () => {
    const t = (status: string) => ({ status, department_id: 1, assigned_activity: null })
    for (const status of ['Open', 'Blank', 'In-progress', 'Overdue']) expect(canMarkFalseAlarm(t(status), head)).toBe(true)
    for (const status of ['Pending', 'Pending Confirmation', 'Completed', 'False Alarm', 'Void']) {
      expect(canMarkFalseAlarm(t(status), head)).toBe(false)
    }
    expect(canMarkFalseAlarm(t('Blank'), staff)).toBe(false)
  })

  it('job order: every started status including Pending, not a false alarm, blank or void', () => {
    const t = (status: string) => ({ status, department_id: 1 })
    for (const status of ['Open', 'In-progress', 'Overdue', 'Pending', 'Pending Confirmation', 'Completed']) {
      expect(canDownloadJobOrder(t(status), staff)).toBe(true)
    }
    for (const status of ['False Alarm', 'Blank', 'Void']) expect(canDownloadJobOrder(t(status), staff)).toBe(false)
  })

  it('pending confirmation and the change-assignee credit note', () => {
    expect(isPendingConfirmation('Pending Confirmation')).toBe(true)
    expect(isPendingConfirmation('Pending')).toBe(false)
    expect(creditsMove('Pending')).toBe(false)
  })

  it('change assignee also works on Pending, never on Open', () => {
    expect(canChangeAssignee({ status: 'Pending' }, head)).toBe(true)
    expect(canChangeAssignee({ status: 'Pending' }, staff)).toBe(false)
    expect(canChangeAssignee({ status: 'Open' }, head)).toBe(false)
  })
})

describe('Pending style', () => {
  it('is orange, has every variant, and is unique', () => {
    const s = STATUS_STYLES.Pending
    expect(Object.keys(s).sort()).toEqual(Object.keys(STATUS_STYLES['In-progress']).sort())
    for (const v of Object.values(s)) expect(v).toContain('orange')
    const badges = Object.values(STATUS_STYLES).map(x => x.badge)
    expect(badges.filter(b => b === s.badge)).toHaveLength(1)
    expect(statusBadgeClass('Pending')).toContain('bg-orange-100')
  })
})

describe('hold validation and text', () => {
  it('needs a reason of 5 to 255 characters', () => {
    expect(validateHoldReason('')).toBe('Enter a reason.')
    expect(validateHoldReason('abcd')).toBe('Reason must be at least 5 characters.')
    expect(validateHoldReason('a'.repeat(256))).toBe('Reason must be at most 255 characters.')
    expect(validateHoldReason('Waiting for a PSU')).toBeNull()
  })

  it('takes an optional expected date that is not in the past', () => {
    const today = new Date(2026, 11, 7)
    expect(validateExpectedDate('', today)).toBeNull()
    expect(validateExpectedDate('2026-12-07', today)).toBeNull()
    expect(validateExpectedDate('2026-12-06', today)).toBe("The expected date can't be in the past.")
    expect(validateExpectedDate('nope', today)).toBe('Enter a valid date.')
    expect(validateResumeNote('a'.repeat(256))).toBe('Note must be at most 255 characters.')
  })

  it('writes the banner', () => {
    const held = { reason: 'Waiting for a PSU.', expected_date: '2026-12-20', held_at: '2026-12-07T09:30:00+08:00', held_by: { id: 7, name: 'Ana Tech' } }
    const text = holdBannerText(held)
    expect(text).toContain('On hold since')
    expect(text).toContain('by Ana Tech: Waiting for a PSU.')
    expect(text).toContain('Expected 20 December 2026.')
    expect(holdBannerText({ ...held, expected_date: null })).not.toContain('Expected')
  })
})

describe('holdTicket / resumeTicket', () => {
  const fetchMock = vi.fn()
  const last = () => {
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit]
    return { path: new URL(url).pathname, method: init.method, body: JSON.parse(init.body as string) }
  }
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockImplementation(async () => new Response(JSON.stringify({ success: true, message: 'ok', result: { ticket: {} } })))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('POSTs the trimmed reason and the expected date when given', async () => {
    await holdTicket(5, '  Waiting for a PSU ', '2026-12-20')
    expect(last()).toEqual({ path: '/api/tickets/5/hold', method: 'POST', body: { reason: 'Waiting for a PSU', expected_date: '2026-12-20' } })
  })

  it('leaves the expected date out when blank', async () => {
    await holdTicket(5, 'Waiting for a PSU', '')
    expect(last().body).toEqual({ reason: 'Waiting for a PSU' })
  })

  it('POSTs resume with the note, or an empty body without one', async () => {
    await resumeTicket(5, ' Part arrived ')
    expect(last()).toEqual({ path: '/api/tickets/5/resume', method: 'POST', body: { note: 'Part arrived' } })
    await resumeTicket(5, '  ')
    expect(last().body).toEqual({})
  })
})
