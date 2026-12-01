// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  replace: vi.fn(),
  toast: vi.fn(),
  getTicket: vi.fn(),
  deleteTicket: vi.fn(),
  takeTicket: vi.fn(),
  addTicketComment: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: h.replace, back: vi.fn(), push: vi.fn() }) }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
  deleteTicket: h.deleteTicket,
  takeTicket: h.takeTicket,
  addTicketComment: h.addTicketComment,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'

const head = { id: 1, department_id: 1, role: { id: 1, name: 'Department Head', key: 'department-head' } } as AuthUser
const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
const secretary = { id: 8, department_id: 1, role: { id: 3, name: 'Encoder', key: 'encoder' } } as AuthUser

const ticket = {
  id: 5,
  ticket_number: '10-005-2026',
  department: { id: 1, name: 'ICT' },
  status: { id: 1, label: 'Open' },
  priority: { id: 1, level: 'Low', sla_days: 5 },
  type: 'IT',
  details: {},
  requester: { name: 'Ana' },
  assignee: null,
  is_overdue: false,
  due_at: null,
  timeline: [],
  comments: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

// An already-settled thenable, so `use()` does not suspend.
const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })

let container: HTMLDivElement
let root: Root | null = null

async function renderPage(user: AuthUser | null) {
  h.user = user
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketDetailPage params={params as Promise<{ id: string }>} />)
  })
}

const deleteButton = () => document.querySelector<HTMLButtonElement>('button[aria-label^="Delete ticket"]')
const submitButton = () => document.querySelector<HTMLButtonElement>('button[type="submit"]')!
const textarea = () => document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

async function openDialog() {
  await act(async () => deleteButton()!.click())
}

function type(text: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  act(() => {
    setter.call(textarea(), text)
    textarea().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function confirm() {
  await act(async () => {
    document.querySelector('[role="dialog"] form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

beforeEach(() => {
  h.replace.mockReset()
  h.toast.mockReset()
  h.getTicket.mockReset().mockResolvedValue({ result: { ticket } })
  h.deleteTicket.mockReset().mockResolvedValue({ success: true, message: 'Ticket deleted', result: {} })
  h.takeTicket.mockReset()
  h.addTicketComment.mockReset()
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

describe('Delete button on the ticket page', () => {
  it('shows for a Section Head, named after the ticket, in the danger style', async () => {
    await renderPage(head)
    expect(deleteButton()).not.toBeNull()
    expect(deleteButton()!.getAttribute('aria-label')).toBe('Delete ticket 10-005-2026')
    expect(deleteButton()!.className).toContain('bg-red-600')
  })

  it.each([
    ['a Normal User', staff],
    ['a Section Secretary', secretary],
  ])('is hidden from %s', async (_name, user) => {
    await renderPage(user)
    expect(document.body.textContent).toContain('10-005-2026')
    expect(deleteButton()).toBeNull()
  })
})

describe('Delete dialog', () => {
  it('names the ticket and explains what happens', async () => {
    await renderPage(head)
    await openDialog()
    expect(document.querySelector('[role="dialog"] h2')!.textContent).toBe('Delete ticket 10-005-2026?')
    expect(document.body.textContent).toContain(
      'It disappears from all lists, counts and reports. A Section Head can restore it from Admin › Deleted tickets. The ticket number is not reused.'
    )
    expect(document.body.textContent).toContain('Reason (optional)')
    expect(document.body.textContent).toContain('0/255')
    expect(submitButton().textContent).toContain('Delete ticket')
  })

  it('deletes without a reason, toasts, and goes to /tickets', async () => {
    await renderPage(head)
    await openDialog()
    await confirm()
    expect(h.deleteTicket).toHaveBeenCalledWith(5, '')
    expect(h.toast).toHaveBeenCalledWith('Ticket 10-005-2026 deleted')
    expect(h.replace).toHaveBeenCalledWith('/tickets')
  })

  it('sends the typed reason, trimmed', async () => {
    await renderPage(head)
    await openDialog()
    type('  Duplicate of 10-004-2026  ')
    await confirm()
    expect(h.deleteTicket).toHaveBeenCalledWith(5, 'Duplicate of 10-004-2026')
  })

  it('ignores a second submit while the first is running', async () => {
    let finish: () => void = () => {}
    h.deleteTicket.mockImplementation(() => new Promise<void>(resolve => (finish = resolve)))
    await renderPage(head)
    await openDialog()
    await confirm()
    await confirm()
    expect(h.deleteTicket).toHaveBeenCalledTimes(1)
    expect(submitButton().disabled).toBe(true)
    await act(async () => finish())
    expect(h.replace).toHaveBeenCalledTimes(1)
  })

  it('shows the API message for a 403 and stays open', async () => {
    h.deleteTicket.mockRejectedValue(new ApiError(403, 'Only a Section Head can delete tickets.'))
    await renderPage(head)
    await openDialog()
    await confirm()
    expect(alerts()).toContain('Only a Section Head can delete tickets.')
    expect(h.replace).not.toHaveBeenCalled()
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('shows its own text for a 404 and stays open', async () => {
    h.deleteTicket.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(head)
    await openDialog()
    await confirm()
    expect(alerts()).toContain("This ticket was already deleted or doesn't exist.")
    expect(h.replace).not.toHaveBeenCalled()
  })

  it('shows the API reason error under the box for a 422', async () => {
    h.deleteTicket.mockRejectedValue(
      new ApiError(422, 'Invalid', { reason: ['The reason may not be greater than 255 characters.'] })
    )
    await renderPage(head)
    await openDialog()
    await confirm()
    expect(alerts()).toContain('The reason may not be greater than 255 characters.')
    expect(h.replace).not.toHaveBeenCalled()
  })
})

describe('A deleted ticket on the detail page', () => {
  it('shows a clear state with a Back to tickets link when loading answers 404', async () => {
    h.getTicket.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(head)
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
    expect(document.body.textContent).not.toContain('Failed to load')
    const links = Array.from(document.querySelectorAll('a')).filter(a => a.textContent?.includes('Back to tickets'))
    expect(links.some(a => a.getAttribute('href') === '/tickets')).toBe(true)
    expect(deleteButton()).toBeNull()
  })

  it('switches to that state when an action (take) answers 404', async () => {
    h.takeTicket.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(staff)
    const take = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Take ticket'))
    expect(take).toBeTruthy()
    await act(async () => take!.click())
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
    expect(h.toast).not.toHaveBeenCalled()
  })

  it('switches to that state when adding a comment answers 404', async () => {
    h.addTicketComment.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderPage(staff)
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="New comment"]')!
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    act(() => {
      setter.call(box, 'Checked on site.')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const submit = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'Submit')!
    await act(async () => submit.click())
    expect(h.addTicketComment).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain("This ticket was deleted or doesn't exist.")
    expect(h.toast).not.toHaveBeenCalled()
  })
})
