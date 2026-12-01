// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => '/admin/deleted-tickets',
  useSearchParams: () => new URLSearchParams(),
}))
// The shell's job (403 gate, nav) is tested elsewhere; here it renders the page for a Section Head.
vi.mock('@/components/admin/AdminShell', () => ({
  default: ({ title, subtitle, children }: { title: string; subtitle?: string; children: (me: unknown) => ReactNode }) => (
    <div>
      <h1>{title}</h1>
      <p>{subtitle}</p>
      {children({ id: 1, role: { id: 2, name: 'Section Head', key: 'department-head' } })}
    </div>
  ),
}))
const toast = vi.fn()
vi.mock('@/components/Toast', () => ({ toast: (...args: unknown[]) => toast(...args) }))
const listDeletedTickets = vi.fn()
const restoreTicket = vi.fn()
vi.mock('@/lib/deletedTickets', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/deletedTickets')>()
  return {
    ...actual,
    listDeletedTickets: (...args: unknown[]) => listDeletedTickets(...args),
    restoreTicket: (...args: unknown[]) => restoreTicket(...args),
  }
})

import DeletedTicketsPage from '@/components/admin/DeletedTicketsPage'
import { ApiError } from '@/lib/api'

const ROWS = [
  {
    id: 7,
    ticket_number: '10-007-2026',
    status: 'In-progress',
    department: 'ICTS',
    requested_at: '2026-11-20T01:05:00+00:00',
    deleted_at: '2026-11-30T06:00:00+00:00',
    deleted_by_name: 'Sample Head',
    delete_reason: 'Duplicate ticket',
  },
  {
    id: 8,
    ticket_number: '10-008-2026',
    status: 'Open',
    department: null,
    requested_at: null,
    deleted_at: '2026-11-29T06:00:00+00:00',
    deleted_by_name: null,
    delete_reason: null,
  },
]
const page = (data: unknown[]) => ({ data, current_page: 1, last_page: 1, per_page: 15, total: data.length })

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  listDeletedTickets.mockReset()
  restoreTicket.mockReset()
  toast.mockReset()
  replace.mockReset()
  listDeletedTickets.mockResolvedValue(page(ROWS))
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
})

async function render() {
  await act(async () => {
    root = createRoot(container)
    root.render(<DeletedTicketsPage />)
  })
}

// The last match: the modal renders after the table, so its "Restore" wins over the row buttons.
const button = (label: string) =>
  [...document.body.querySelectorAll('button')].findLast(b => b.textContent?.trim() === label || b.getAttribute('aria-label') === label)

async function click(el: Element | undefined) {
  expect(el).toBeDefined()
  await act(async () => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
}

describe('Deleted tickets page', () => {
  it('has the title and subtitle, asks for page 1 with no search, and renders a row per ticket', async () => {
    await render()
    const text = container.textContent ?? ''
    expect(text).toContain('Deleted tickets')
    expect(text).toContain('Tickets a Section Head deleted. Restore one to put it back in the lists and reports.')
    expect(listDeletedTickets).toHaveBeenCalledWith({ page: 1, search: '' }, expect.any(AbortSignal))
    const headers = [...container.querySelectorAll('th')].map(th => th.textContent?.trim())
    expect(headers).toEqual(['Ticket no.', 'Status', 'Department', 'Requested', 'Deleted', 'Deleted by', 'Reason', 'Actions'])
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(text).toContain('10-007-2026')
    expect(text).toContain('In-progress')
    expect(text).toContain('Sample Head')
    expect(text).toContain('Duplicate ticket')
    expect(text).toContain('November 2026')
  })

  it('shows a dash for a missing department, request date, deleter and reason', async () => {
    await render()
    const cells = [...container.querySelectorAll('tbody tr')[1].querySelectorAll('td')].map(td => td.textContent)
    expect(cells.filter(c => c === '—')).toHaveLength(4)
  })

  it('shows "No deleted tickets." when there are none', async () => {
    listDeletedTickets.mockResolvedValue(page([]))
    await render()
    expect(container.textContent).toContain('No deleted tickets.')
    expect(container.querySelector('tbody button')).toBeNull()
  })

  it('shows a retryable error when the list fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    listDeletedTickets.mockRejectedValue(new ApiError(500, 'boom'))
    await render()
    expect(container.textContent).toContain("Couldn't load deleted tickets.")
  })

  it('shows the no-access state on a 403', async () => {
    listDeletedTickets.mockRejectedValue(new ApiError(403, 'Forbidden'))
    await render()
    expect(container.textContent).toContain("You don't have access to deleted tickets")
    expect(listDeletedTickets).toHaveBeenCalledTimes(1)
  })
})

describe('Restore', () => {
  async function openConfirm() {
    await render()
    await click(button('Restore ticket 10-007-2026'))
  }

  it('asks first, with the ticket number and what restoring does', async () => {
    await openConfirm()
    const body = document.body.textContent ?? ''
    expect(body).toContain('Restore ticket 10-007-2026?')
    expect(body).toContain('It goes back to the lists, counts and reports with its old status and dates.')
    expect(restoreTicket).not.toHaveBeenCalled()
  })

  it('restores, toasts and refreshes the list', async () => {
    restoreTicket.mockResolvedValue({})
    await openConfirm()
    await click(button('Restore'))
    expect(restoreTicket).toHaveBeenCalledWith(7)
    expect(toast).toHaveBeenCalledWith('Ticket 10-007-2026 restored')
    expect(listDeletedTickets).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).not.toContain('Restore ticket 10-007-2026?')
  })

  it('a 404 says it was already restored and refreshes the list', async () => {
    restoreTicket.mockRejectedValue(new ApiError(404, 'Not found'))
    await openConfirm()
    await click(button('Restore'))
    expect(toast).toHaveBeenCalledWith('This ticket was already restored.')
    expect(listDeletedTickets).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).not.toContain('Restore ticket 10-007-2026?')
  })

  it('a 403 shows the message in the dialog and keeps it open', async () => {
    restoreTicket.mockRejectedValue(new ApiError(403, 'Only a Section Head can restore tickets.'))
    await openConfirm()
    await click(button('Restore'))
    expect(document.body.textContent).toContain('Only a Section Head can restore tickets.')
    expect(document.body.textContent).toContain('Restore ticket 10-007-2026?')
    expect(toast).not.toHaveBeenCalled()
    expect(listDeletedTickets).toHaveBeenCalledTimes(1)
  })
})
