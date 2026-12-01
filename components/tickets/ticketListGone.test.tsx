// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({
  user: null as unknown,
  toast: vi.fn(),
  getDepartmentTickets: vi.fn(),
  takeTicket: vi.fn(),
  markTicketComplete: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/tickets',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: h.toast }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getDepartmentTickets: h.getDepartmentTickets,
  takeTicket: h.takeTicket,
  markTicketComplete: h.markTicketComplete,
}))

import TicketListPage from '@/components/tickets/TicketListPage'
import { ApiError } from '@/lib/api'
import type { AuthUser } from '@/lib/auth'

const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser

const row = (over: Record<string, unknown>) => ({
  id: 5,
  ticket_number: '10-005-2026',
  type_of_tech_support: null,
  type_of_concern: 'Network',
  nature_of_work: null,
  scope_of_work: null,
  name_of_area: 'Ward 1',
  remarks: '',
  area_supervisor: 'Ana',
  status: 'Open',
  priority: 'Low',
  department: 'ICT',
  department_id: 1,
  date_activities: [],
  requested_activity: null,
  assigned_activity: null,
  completed_activity: null,
  devices: [],
  ...over,
})

const listOf = (tickets: ReturnType<typeof row>[]) => ({
  tickets: { current_page: 1, data: tickets, last_page: 1, total: tickets.length, per_page: 10 },
  statusCounts: [],
  priorityCounts: [],
})

let container: HTMLDivElement
let root: Root | null = null

async function renderList(tickets: ReturnType<typeof row>[]) {
  h.user = staff
  h.getDepartmentTickets.mockResolvedValue(listOf(tickets))
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketListPage mode="department" />)
  })
}

const byLabel = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label^="${label}"]`)
const alerts = () => Array.from(document.querySelectorAll('[role="alert"]')).map(el => el.textContent)

beforeEach(() => {
  h.toast.mockReset()
  h.getDepartmentTickets.mockReset()
  h.takeTicket.mockReset()
  h.markTicketComplete.mockReset()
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

describe('Ticket list: an action on a deleted ticket', () => {
  it('Take: toasts "That ticket was deleted." and reloads the list', async () => {
    h.takeTicket.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderList([row({})])
    expect(h.getDepartmentTickets).toHaveBeenCalledTimes(1)

    await act(async () => byLabel('Take ticket')!.click())

    expect(h.toast).toHaveBeenCalledTimes(1)
    expect(h.toast).toHaveBeenCalledWith('That ticket was deleted.', 'error')
    expect(h.getDepartmentTickets).toHaveBeenCalledTimes(2)
  })

  it('Complete: closes the dialog with the same toast, a reload and no dialog error', async () => {
    h.markTicketComplete.mockRejectedValue(new ApiError(404, 'Resource not found.'))
    await renderList([
      row({
        status: 'In-progress',
        assigned_activity: { id: 1, created_at: '2026-01-01T00:00:00Z', user: 'Ben', user_id: 7 },
      }),
    ])
    await act(async () => byLabel('Complete ticket')!.click())

    const box = document.querySelector<HTMLTextAreaElement>('[role="dialog"] textarea')!
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
    act(() => {
      setter.call(box, 'Replaced the faulty switch.')
      box.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      document.querySelector('[role="dialog"] form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })

    expect(h.markTicketComplete).toHaveBeenCalledTimes(1)
    expect(h.toast).toHaveBeenCalledWith('That ticket was deleted.', 'error')
    expect(h.getDepartmentTickets).toHaveBeenCalledTimes(2)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(alerts()).toEqual([])
  })
})
