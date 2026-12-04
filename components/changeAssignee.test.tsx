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
  changeAssignee: vi.fn(),
  getEmployees: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/employees', () => ({ getEmployees: h.getEmployees }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
  changeAssignee: h.changeAssignee,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import TimelineStepper from '@/components/department-tickets/TimelineStepper'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'
import type { DateActivity } from '@/types'

const head = { id: 1, department_id: 2, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const secretary = { id: 9, department_id: 1, role: { id: 3, name: 'Encoder', key: 'encoder' } } as AuthUser

const ticket = (status: string) => ({
  id: 5,
  ticket_number: '10-005-2026',
  department: { id: 1, name: 'ICT' },
  status: { id: 1, label: status },
  priority: { id: 1, level: 'Low', sla_days: 5 },
  type: 'IT',
  details: {},
  requester: { name: 'Ana' },
  requester_email: null,
  assignee: { id: 5, first_name: 'Ben', last_name: 'Reyes' },
  is_overdue: false,
  due_at: null,
  timeline: [],
  comments: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
})

const STAFF = [
  { id: 5, department_id: 1, first_name: 'Ben', last_name: 'Reyes', designation: 'Staff' },
  { id: 6, department_id: 1, first_name: 'Ana', last_name: 'Cruz', designation: 'Staff' },
]

const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })

let container: HTMLDivElement
let root: Root | null = null

async function renderPage(user: AuthUser | null, status: string) {
  h.user = user
  h.getTicket.mockResolvedValue({ result: { ticket: ticket(status) } })
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketDetailPage params={params as Promise<{ id: string }>} />)
  })
}

const changeLink = () => document.querySelector<HTMLButtonElement>('button[aria-label="Change assigned personnel"]')
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const select = () => document.querySelector<HTMLSelectElement>('[role="dialog"] select')!
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

function setValue(el: HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLTextAreaElement.prototype
  act(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  })
}
async function open() {
  await act(async () => changeLink()!.click())
  await act(async () => {})
}
async function save() {
  await act(async () => {
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  h.toast.mockReset()
  h.getTicket.mockReset()
  h.changeAssignee.mockReset().mockResolvedValue({ success: true, message: 'Assigned personnel changed', result: { ticket: {} } })
  h.getEmployees.mockReset().mockResolvedValue({ result: { users: STAFF } })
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

describe('"Change" next to Assigned to', () => {
  it.each(['In-progress', 'Overdue', 'Pending Confirmation', 'Completed'])('shows for a Section Head on %s', async status => {
    await renderPage(head, status)
    expect(changeLink()).not.toBeNull()
  })

  it.each(['Open', 'Blank', 'Void', 'False Alarm'])('is hidden from a Section Head on %s', async status => {
    await renderPage(head, status)
    expect(document.body.textContent).toContain('Ben Reyes')
    expect(changeLink()).toBeNull()
  })

  it.each([
    ['a Normal User', staff],
    ['a Section Secretary', secretary],
  ])('is hidden from %s', async (_n, user) => {
    await renderPage(user, 'In-progress')
    expect(changeLink()).toBeNull()
  })
})

describe('Change assigned personnel dialog', () => {
  it('lists the department staff without the current assignee, and shows no credit note while in progress', async () => {
    await renderPage(head, 'In-progress')
    await open()
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Change assigned personnel')
    expect(h.getEmployees).toHaveBeenCalledWith(1, expect.any(AbortSignal))
    expect(Array.from(select().options).map(o => o.textContent)).toEqual(['-- Select Personnel --', 'Ana Cruz'])
    expect(dialog()!.textContent).not.toContain('The work is credited to the new person')
    expect(dialog()!.textContent).toContain('Reason (optional)')
    expect(dialog()!.textContent).toContain('0/255')
  })

  it.each(['Pending Confirmation', 'Completed'])('says the credit moves on a %s ticket', async status => {
    await renderPage(head, status)
    await open()
    expect(dialog()!.textContent).toContain(
      "The work is credited to the new person: Completed by and the Accomplishment Report change. The requester's confirmation is not affected."
    )
  })

  it('asks for a person before calling the API', async () => {
    await renderPage(head, 'In-progress')
    await open()
    await save()
    expect(alerts()).toContain('Select the new assigned personnel.')
    expect(h.changeAssignee).not.toHaveBeenCalled()
  })

  it('saves without a reason, toasts the new name and refreshes', async () => {
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    expect(h.changeAssignee).toHaveBeenCalledWith(5, 6, '')
    expect(h.toast).toHaveBeenCalledWith('Assigned personnel changed to Ana Cruz')
    expect(dialog()).toBeNull()
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('sends the typed reason, trimmed', async () => {
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    setValue(document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!, '  Ana did the work ')
    await save()
    expect(h.changeAssignee).toHaveBeenCalledWith(5, 6, 'Ana did the work')
  })

  it('shows a 422 on the person and keeps the dialog open', async () => {
    h.changeAssignee.mockRejectedValue(new ApiError(422, 'Invalid', { user_id: ['That person is not active staff of this department.'] }))
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    expect(alerts()).toContain('That person is not active staff of this department.')
    expect(dialog()).not.toBeNull()
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('shows a 409 message, keeps the dialog open and reloads the ticket', async () => {
    h.changeAssignee.mockRejectedValue(new ApiError(409, 'Use Assign for an open ticket.'))
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    expect(alerts()).toContain('Use Assign for an open ticket.')
    expect(dialog()).not.toBeNull()
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('shows a 403 message in the dialog', async () => {
    h.changeAssignee.mockRejectedValue(new ApiError(403, 'Only a Section Head can change the assigned personnel.'))
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    expect(alerts()).toContain('Only a Section Head can change the assigned personnel.')
  })

  it('on a 404 closes the dialog and shows the deleted-ticket state', async () => {
    h.changeAssignee.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
  })

  it('ignores a second submit while the first is running', async () => {
    let finish: () => void = () => {}
    h.changeAssignee.mockImplementation(() => new Promise<void>(resolve => (finish = resolve)))
    await renderPage(head, 'In-progress')
    await open()
    setValue(select(), '6')
    await save()
    await save()
    expect(h.changeAssignee).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(h.toast).toHaveBeenCalledTimes(1)
  })
})

describe('timeline entry for a reassignment', () => {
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

  it('lists "Reassigned by <head>" with the remarks, and leaves the Assigned step alone', () => {
    const html = renderToString(
      <TimelineStepper
        activities={[
          entry(1, 'Requested Date', '2026-10-22T07:00:00Z', undefined, 'Req Uester'),
          entry(2, 'Assigned Date', '2026-10-22T08:00:00Z', undefined, 'Ben Reyes'),
          entry(3, 'Reassigned Date', '2026-10-22T10:00:00Z', 'Ben Reyes → Ana Cruz. Ana did the work', 'Sam Head'),
        ]}
      />
    )
    expect(html).toContain('Ticket history')
    expect(html).toContain('Reassigned by Sam Head')
    expect(html).toContain('Ben Reyes → Ana Cruz. Ana did the work')
    expect(html).toMatch(/Ben Reyes<\/p><p[^>]*>Assigned Date/)
  })
})
