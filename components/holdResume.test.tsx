// @vitest-environment jsdom
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  toast: vi.fn(),
  getTicket: vi.fn(),
  holdTicket: vi.fn(),
  resumeTicket: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
  holdTicket: h.holdTicket,
  resumeTicket: h.resumeTicket,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import ActionInfo from '@/components/department-tickets/ActionInfo'
import ActionCell from '@/components/department-tickets/ActionCell'
import LiveTimer from '@/components/department-tickets/LiveTimer'
import TimelineStepper from '@/components/department-tickets/TimelineStepper'
import { buildStatusPills } from '@/components/tickets/pills'
import { getTimerStartDate } from '@/hooks/useElapsedTime'
import { ApiError } from '@/lib/api'
import { onHoldDaysText } from '@/lib/hold'
import type { AuthUser } from '@/lib/auth'
import type { DateActivity, DepartmentTicket } from '@/types'

const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser

const detail = (label: string, id: number, over: Record<string, unknown> = {}) => ({
  id: 5,
  ticket_number: '10-005-2026',
  department: { id: 1, name: 'ICT' },
  status: { id, label },
  priority: { id: 1, level: 'Low', sla_days: 5 },
  type: 'IT',
  details: {},
  requester: { name: 'Ana' },
  requester_email: null,
  assignee: { id: 7, first_name: 'Ana', last_name: 'Tech' },
  is_overdue: false,
  due_at: null,
  timeline: [],
  comments: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  can_hold: false,
  can_resume: false,
  hold: null,
  ...over,
})

const processing = (over = {}) => detail('In-progress', 2, { can_hold: true, ...over })
const pending = (over = {}) =>
  detail('Pending', 9, {
    can_resume: true,
    hold: { reason: 'Waiting for a PSU', expected_date: '2026-12-20', held_at: '2026-12-07T09:30:00+08:00', held_by: { id: 7, name: 'Ana Tech' } },
    ...over,
  })

const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })

let container: HTMLDivElement
let root: Root | null = null

async function renderPage(ticket: unknown) {
  h.user = staff
  h.getTicket.mockResolvedValue({ result: { ticket } })
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketDetailPage params={params as Promise<{ id: string }>} />)
  })
}

const buttons = (text: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
    b => b.textContent?.trim() === text || b.getAttribute('aria-label')?.startsWith(text)
  )
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const reasonBox = () => document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!
const dateBox = () => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="date"]')!
async function submit() {
  await act(async () => {
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  h.toast.mockReset()
  h.getTicket.mockReset()
  h.holdTicket.mockReset().mockResolvedValue({ success: true, message: 'ok', result: { ticket: {} } })
  h.resumeTicket.mockReset().mockResolvedValue({ success: true, message: 'ok', result: { ticket: {} } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('Put on hold on the ticket page', () => {
  it('shows the button only where the API says can_hold', async () => {
    await renderPage(processing())
    expect(buttons('Put on hold')).toHaveLength(1)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderPage(processing({ can_hold: false }))
    expect(buttons('Put on hold')).toHaveLength(0)
  })

  it('opens "Put ticket <number> on hold" with a required reason (counter) and an optional date from today', async () => {
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Put ticket 10-005-2026 on hold')
    expect(dialog()!.textContent).toContain('0/255')
    expect(reasonBox().maxLength).toBe(255)
    expect(dateBox().min).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('validates the reason and the date before calling the API', async () => {
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    await submit()
    expect(alerts()).toContain('Enter a reason.')
    setValue(reasonBox(), 'abc')
    await submit()
    expect(alerts()).toContain('Reason must be at least 5 characters.')
    setValue(reasonBox(), 'Waiting for a PSU')
    setValue(dateBox(), '2000-01-01')
    await submit()
    expect(alerts()).toContain("The expected date can't be in the past.")
    expect(h.holdTicket).not.toHaveBeenCalled()
  })

  it('sends the reason and date, toasts and refreshes', async () => {
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    setValue(reasonBox(), '  Waiting for a PSU ')
    setValue(dateBox(), '2999-12-20')
    await submit()
    expect(h.holdTicket).toHaveBeenCalledWith(5, 'Waiting for a PSU', '2999-12-20')
    expect(h.toast).toHaveBeenCalledWith('Ticket put on hold')
    expect(dialog()).toBeNull()
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('shows 422 errors under their own fields and stays open', async () => {
    h.holdTicket.mockRejectedValue(
      new ApiError(422, 'Invalid', { reason: ['The reason is too short.'], expected_date: ['The expected date is in the past.'] })
    )
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    setValue(reasonBox(), 'Waiting for a PSU')
    await submit()
    expect(alerts()).toEqual(expect.arrayContaining(['The reason is too short.', 'The expected date is in the past.']))
    expect(dialog()).not.toBeNull()
  })

  it('shows a 409 message in the dialog and reloads the ticket', async () => {
    h.holdTicket.mockRejectedValue(new ApiError(409, 'Only a Processing or Overdue ticket can be put on hold.'))
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    setValue(reasonBox(), 'Waiting for a PSU')
    await submit()
    expect(alerts()).toContain('Only a Processing or Overdue ticket can be put on hold.')
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('on a 404 shows the deleted-ticket state', async () => {
    h.holdTicket.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(processing())
    await act(async () => buttons('Put on hold')[0].click())
    setValue(reasonBox(), 'Waiting for a PSU')
    await submit()
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
  })
})

describe('a Pending ticket', () => {
  it('shows the orange banner with who, when, why and the expected date, and a Pending badge', async () => {
    await renderPage(pending())
    const banner = document.querySelector('p[role="status"].bg-orange-50')!
    expect(banner.textContent).toContain('On hold since')
    expect(banner.textContent).toContain('by Ana Tech: Waiting for a PSU.')
    expect(banner.textContent).toContain('Expected 20 December 2026.')
    expect(document.querySelector('.bg-orange-100')!.textContent).toBe('Pending')
  })

  it('shows no Complete, and Resume work only where the API says can_resume', async () => {
    await renderPage(pending())
    expect(buttons('Complete')).toHaveLength(0)
    expect(buttons('Resume work')).toHaveLength(1)
    act(() => root?.unmount())
    document.body.innerHTML = ''
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderPage(pending({ can_resume: false }))
    expect(buttons('Resume work')).toHaveLength(0)
  })

  it('resumes with an optional note, toasts and refreshes', async () => {
    await renderPage(pending())
    await act(async () => buttons('Resume work')[0].click())
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Resume work on ticket 10-005-2026')
    await submit()
    expect(h.resumeTicket).toHaveBeenCalledWith(5, '')
    expect(h.toast).toHaveBeenCalledWith('Work resumed')
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('sends the typed note and shows a 409 message', async () => {
    h.resumeTicket.mockRejectedValue(new ApiError(409, 'This ticket is not on hold.'))
    await renderPage(pending())
    await act(async () => buttons('Resume work')[0].click())
    setValue(reasonBox(), ' Part arrived ')
    await submit()
    expect(h.resumeTicket).toHaveBeenCalledWith(5, 'Part arrived')
    expect(alerts()).toContain('This ticket is not on hold.')
  })
})

describe('lists', () => {
  const row = (status: string, over: Record<string, unknown> = {}) =>
    ({
      id: 5,
      status,
      department_id: 1,
      assigned_activity: { id: 1, created_at: '', user: 'Ana', user_id: 7 },
      can_hold: false,
      can_resume: false,
      ...over,
    }) as never

  const cell = (ticket: never) =>
    renderToString(<ActionCell ticket={ticket} ticketNumber="10-005-2026" onHold={() => {}} onResume={() => {}} onMarkComplete={() => {}} />)

  it('offers Put on hold on Processing and Overdue rows where can_hold, otherwise not', () => {
    h.user = staff
    expect(cell(row('In-progress', { can_hold: true }))).toContain('Put on hold')
    expect(cell(row('Overdue', { can_hold: true }))).toContain('Put on hold')
    expect(cell(row('In-progress'))).not.toContain('Put on hold')
  })

  it('offers Resume work on a Pending row where can_resume and never Complete', () => {
    h.user = staff
    const html = cell(row('Pending', { can_resume: true }))
    expect(html).toContain('Resume work')
    expect(html).not.toContain('>Complete<')
    expect(cell(row('Pending'))).not.toContain('Resume work')
  })

  it('pauses the timer for a Pending row', () => {
    expect(renderToString(<LiveTimer startDate="2026-12-01T00:00:00Z" paused />)).toContain('On hold')
    expect(renderToString(<LiveTimer startDate="2026-12-01T00:00:00Z" />)).not.toContain('On hold')
    const activity = { id: 1, created_at: '2026-12-01T00:00:00Z', user: 'A', user_id: 1, status: 1, date_category: { id: 1, category: 'Requested Date' } }
    expect(getTimerStartDate({ status: 'Pending', date_activities: [activity] } as unknown as DepartmentTicket)).toBe('2026-12-01T00:00:00Z')
  })

  it('gets an orange Pending filter pill', () => {
    const pills = buildStatusPills([
      { id: null, label: 'All', count: 3 },
      { id: 9, label: 'Pending', count: 2 },
    ])
    expect(pills[1].color).toContain('orange')
    expect(pills[1]).toMatchObject({ value: '9', count: 2 })
  })
})

describe('Pending rows from the final API', () => {
  const pendingRow = (over: Record<string, unknown> = {}) =>
    ({
      id: 5,
      status: 'Pending',
      status_id: 9,
      department_id: 1,
      assigned_activity: { id: 1, created_at: '', user: 'Ana', user_id: 7 },
      can_hold: false,
      can_resume: true,
      ...over,
    }) as never
  const info = (t: never) => renderToString(<ActionInfo ticket={t} />)

  it('falls back to a plain "On hold" when the row has no hold and no date_activities', () => {
    const html = info(pendingRow())
    expect(html).toContain('On hold')
    expect(html).not.toMatch(/ by /)
    expect(html).not.toContain('undefined')
  })

  it('uses the hold when the row carries it', () => {
    const html = info(
      pendingRow({ hold: { reason: 'Waiting for a PSU', expected_date: null, held_at: '2026-12-07T09:30:00+08:00', held_by: { id: 7, name: 'Ana Tech' } } })
    )
    expect(html).toMatch(/On hold(<!-- -->)? by Ana Tech/)
    expect(html).toContain('Waiting for a PSU')
  })

  it('offers no Take, Assign or False alarm on a Pending row, even for a head', () => {
    h.user = { id: 1, department_id: 1, role: { id: 1, name: 'Department Head', key: 'department-head' } }
    const html = renderToString(
      <ActionCell ticket={pendingRow()} ticketNumber="10-005-2026" onTake={() => {}} onAssign={() => {}} onFalseAlarm={() => {}} onResume={() => {}} />
    )
    expect(html).toContain('Resume work')
    for (const gone of ['Take ticket', 'Assign', 'False alarm']) expect(html).not.toContain(gone)
  })
})

describe('on-hold days', () => {
  it('reads as working days, and says nothing for 0 or missing', () => {
    expect(onHoldDaysText(1)).toBe('On hold for 1 working day')
    expect(onHoldDaysText(3)).toBe('On hold for 3 working days')
    expect(onHoldDaysText(0)).toBeNull()
    expect(onHoldDaysText(undefined)).toBeNull()
  })

  it('shows in the banner on the ticket page', async () => {
    await renderPage(pending({ on_hold_days: 3 }))
    expect(document.querySelector('p[role="status"].bg-orange-50')!.textContent).toContain('On hold for 3 working days')
  })
})

describe('timeline', () => {
  const entry = (id: number, category: string, created_at: string, remarks?: string, user: string | null = 'Ana Tech'): DateActivity => ({
    id,
    ticket_id: 5,
    date_category_id: 1,
    user_id: 1,
    status: 1,
    created_at,
    date_category: { id: 1, category },
    user,
    remarks,
  })

  it('lists "Put on hold by <name>" with the reason and date, and "Resumed by <name>" with the note', () => {
    const html = renderToString(
      <TimelineStepper
        activities={[
          entry(1, 'Requested Date', '2026-10-22T07:00:00Z', undefined, 'Req Uester'),
          entry(2, 'Assigned Date', '2026-10-22T08:00:00Z'),
          entry(3, 'On Hold Date', '2026-10-22T09:00:00Z', 'Reason: Waiting for a PSU; Expected: 2026-10-30'),
          entry(4, 'Resumed Date', '2026-10-25T09:00:00Z', 'Part arrived', 'Ben Reyes'),
        ]}
      />
    )
    expect(html).toContain('Put on hold by Ana Tech')
    expect(html).toContain('Reason: Waiting for a PSU; Expected: 2026-10-30')
    expect(html).toContain('Resumed by Ben Reyes')
    expect(html).toContain('Note: ')
    expect(html).toContain('Part arrived')
  })

  it('shows a resume without a note as just the line', () => {
    const html = renderToString(
      <TimelineStepper
        activities={[entry(1, 'Requested Date', '2026-10-22T07:00:00Z'), entry(2, 'Resumed Date', '2026-10-25T09:00:00Z', '')]}
      />
    )
    expect(html).toContain('Resumed by Ana Tech')
    expect(html).not.toContain('Note: ')
  })
})
