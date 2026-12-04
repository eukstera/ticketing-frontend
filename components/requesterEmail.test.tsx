// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  toast: vi.fn(),
  getTicket: vi.fn(),
  setRequesterEmail: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
  setRequesterEmail: h.setRequesterEmail,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'

const head = { id: 1, department_id: 2, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const otherStaff = { id: 8, department_id: 3, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const secretary = { id: 9, department_id: 1, role: { id: 3, name: 'Encoder', key: 'encoder' } } as AuthUser

const base = {
  id: 5,
  ticket_number: '10-005-2026',
  department: { id: 1, name: 'ICT' },
  status: { id: 1, label: 'Open' },
  priority: { id: 1, level: 'Low', sla_days: 5 },
  type: 'IT',
  details: {},
  requester: { name: 'Ana' },
  requester_email: null as string | null,
  assignee: null,
  is_overdue: false,
  due_at: null,
  timeline: [],
  comments: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const confirmation = (email: string | null) => ({
  state: 'pending',
  completion_notes: 'Replaced the faulty switch.',
  completed_by: { id: 7, first_name: 'Ana', last_name: 'Tech' },
  completed_at: '2026-10-22T09:00:00Z',
  auto_close_at: '2026-11-21T09:00:00Z',
  channel: null,
  responded_at: null,
  dispute_reason: null,
  requester_email: email,
  mail: { status: email ? 'sent' : 'none' },
  survey: { submitted: false, submitted_at: null },
})

const open = (email: string | null = null) => ({ ...base, requester_email: email })
const pending = (email: string | null = null) => ({
  ...base,
  status: { id: 6, label: 'Pending Confirmation' },
  requester_email: email,
  confirmation: confirmation(email),
})

// An already-settled thenable, so `use()` does not suspend.
const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })

let container: HTMLDivElement
let root: Root | null = null

async function renderPage(user: AuthUser | null, ticket: unknown) {
  h.user = user
  h.getTicket.mockResolvedValue({ result: { ticket } })
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketDetailPage params={params as Promise<{ id: string }>} />)
  })
}

const buttons = (label: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('button')).filter(
    b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label
  )
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')
const emailBox = () => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="email"]')!
const checkbox = () => document.querySelector<HTMLInputElement>('[role="dialog"] input[type="checkbox"]')
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

function type(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(emailBox(), value)
    emailBox().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function save() {
  await act(async () => {
    dialog()!.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  h.toast.mockReset()
  h.getTicket.mockReset()
  h.setRequesterEmail.mockReset().mockResolvedValue({ success: true, message: 'Saved', result: { requester_email: 'a@b.co', confirmation: null } })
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

describe('who sees "Add email" and "Change"', () => {
  it.each([
    ['a Normal User of the handling department', staff],
    ['a Section Head', head],
  ])('%s sees "Add email" in Details when there is none, even before completion', async (_n, user) => {
    await renderPage(user, open())
    expect(document.body.textContent).toContain('No email provided')
    expect(buttons('Add email')).toHaveLength(1)
    expect(buttons('Change requester email')).toHaveLength(0)
  })

  it('shows a small "Change" link instead once there is an address', async () => {
    await renderPage(staff, open('maria@example.com'))
    expect(document.body.textContent).toContain('maria@example.com')
    expect(buttons('Change requester email')).toHaveLength(1)
    expect(buttons('Add email')).toHaveLength(0)
  })

  it('also shows it in the Requester confirmation panel (two places on a completed ticket)', async () => {
    await renderPage(staff, pending())
    expect(buttons('Add email')).toHaveLength(2)
    act(() => root?.unmount())
    root = null
    document.body.innerHTML = ''
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderPage(staff, pending('maria@example.com'))
    expect(buttons('Change requester email')).toHaveLength(2)
  })

  it.each([
    ['a Section Secretary', secretary],
    ['staff of another department', otherStaff],
  ])('hides both from %s', async (_n, user) => {
    await renderPage(user, pending())
    expect(document.body.textContent).toContain('No email provided')
    expect(buttons('Add email')).toHaveLength(0)
    act(() => root?.unmount())
    root = null
    document.body.innerHTML = ''
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderPage(user, pending('maria@example.com'))
    expect(buttons('Change requester email')).toHaveLength(0)
  })
})

describe('Requester email dialog', () => {
  it('opens titled "Requester email", starting from the saved address when changing', async () => {
    await renderPage(staff, open('maria@example.com'))
    await act(async () => buttons('Change requester email')[0].click())
    expect(dialog()!.querySelector('h2')!.textContent).toBe('Requester email')
    expect(emailBox().value).toBe('maria@example.com')
    expect(emailBox().autocomplete).toBe('off')
    expect(document.activeElement).toBe(emailBox())
  })

  it('has no "send now" checkbox before the ticket is Pending Confirmation, and saves with resend false', async () => {
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    expect(checkbox()).toBeNull()
    expect(dialog()!.textContent).not.toContain('Send the confirmation email now')
    type(' maria@example.com ')
    await save()
    expect(h.setRequesterEmail).toHaveBeenCalledWith(5, 'maria@example.com', false)
    expect(h.toast).toHaveBeenCalledWith('Requester email saved')
    expect(dialog()).toBeNull()
    expect(h.getTicket).toHaveBeenCalledTimes(2) // the ticket is refreshed
  })

  it('on a Pending Confirmation ticket offers the checkbox, checked, and saves with resend true', async () => {
    await renderPage(staff, pending())
    await act(async () => buttons('Add email')[0].click())
    expect(checkbox()!.checked).toBe(true)
    expect(dialog()!.textContent).toContain('Send the confirmation email now')
    type('maria@example.com')
    await save()
    expect(h.setRequesterEmail).toHaveBeenCalledWith(5, 'maria@example.com', true)
    expect(h.toast).toHaveBeenCalledWith('Requester email saved and confirmation sent')
    expect(dialog()).toBeNull()
    expect(h.getTicket).toHaveBeenCalledTimes(2)
  })

  it('the hint follows the checkbox on a Pending Confirmation ticket, and is the usual one before completion', async () => {
    const hint = () => document.querySelector('[role="dialog"] [id$="-hint"]')!.textContent
    await renderPage(staff, pending())
    await act(async () => buttons('Add email')[0].click())
    expect(hint()).toBe('A new confirmation link is sent to this address.')
    await act(async () => checkbox()!.click())
    expect(hint()).toBe('Saved for the next confirmation email.')
    await act(async () => checkbox()!.click())
    expect(hint()).toBe('A new confirmation link is sent to this address.')

    act(() => root?.unmount())
    root = null
    document.body.innerHTML = ''
    container = document.createElement('div')
    document.body.appendChild(container)
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    expect(hint()).toBe('The confirmation email goes here when the ticket is completed.')
  })

  it('with the checkbox cleared, saves with resend false and the plain toast', async () => {
    await renderPage(head, pending('old@example.com'))
    await act(async () => buttons('Change requester email')[0].click())
    await act(async () => checkbox()!.click())
    expect(checkbox()!.checked).toBe(false)
    type('new@example.com')
    await save()
    expect(h.setRequesterEmail).toHaveBeenCalledWith(5, 'new@example.com', false)
    expect(h.toast).toHaveBeenCalledWith('Requester email saved')
  })

  it('checks the format before calling the API', async () => {
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    await save()
    expect(alerts()).toContain('Enter an email address.')
    type('nope')
    await save()
    expect(alerts()).toContain('Enter a valid email address.')
    expect(h.setRequesterEmail).not.toHaveBeenCalled()
  })

  it('shows the API 422 under the box and stays open with the input kept', async () => {
    h.setRequesterEmail.mockRejectedValue(new ApiError(422, 'Invalid', { requester_email: ['The requester email must be a valid email address.'] }))
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    type('a@b.co')
    await save()
    expect(alerts()).toContain('The requester email must be a valid email address.')
    expect(dialog()).not.toBeNull()
    expect(emailBox().value).toBe('a@b.co')
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('shows a 403 message in the dialog and stays open', async () => {
    h.setRequesterEmail.mockRejectedValue(new ApiError(403, 'You are not allowed to change the requester email.'))
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    type('a@b.co')
    await save()
    expect(alerts()).toContain('You are not allowed to change the requester email.')
    expect(dialog()).not.toBeNull()
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('on a 404 closes the dialog and shows the deleted-ticket state', async () => {
    h.setRequesterEmail.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    type('a@b.co')
    await save()
    expect(dialog()).toBeNull()
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('ignores a second submit while the first is running', async () => {
    let finish: () => void = () => {}
    h.setRequesterEmail.mockImplementation(() => new Promise<void>(resolve => (finish = resolve)))
    await renderPage(staff, open())
    await act(async () => buttons('Add email')[0].click())
    type('a@b.co')
    await save()
    await save()
    expect(h.setRequesterEmail).toHaveBeenCalledTimes(1)
    await act(async () => finish())
    expect(h.toast).toHaveBeenCalledTimes(1)
  })
})
