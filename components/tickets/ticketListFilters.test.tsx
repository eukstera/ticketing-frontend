// @vitest-environment jsdom
import { act, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// A stand-in for the Next router: the URL is an external store, and (like a
// real navigation that needs a server round trip) a push/replace only shows up
// in useSearchParams after `latency` ms.
const nav = vi.hoisted(() => {
  const state = { url: '/tickets', latency: 0, log: [] as string[] }
  const listeners = new Set<() => void>()
  const apply = (url: string) => {
    state.url = url
    listeners.forEach(l => l())
  }
  const go = (kind: 'push' | 'replace', url: string) => {
    state.log.push(`${kind} ${url}`)
    if (state.latency === 0) apply(url)
    else setTimeout(() => apply(url), state.latency)
  }
  return { state, listeners, apply, go }
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: (url: string) => nav.go('push', url),
    replace: (url: string) => nav.go('replace', url),
    back: vi.fn(),
  }),
  usePathname: () => '/tickets',
  useSearchParams: () => {
    const search = useSyncExternalStore(
      cb => {
        nav.listeners.add(cb)
        return () => nav.listeners.delete(cb)
      },
      () => nav.state.url.split('?')[1] ?? '',
      () => ''
    )
    return new URLSearchParams(search)
  },
}))
const h = vi.hoisted(() => ({ getDepartmentTickets: vi.fn() }))
vi.mock('@/hooks/useUser', () => ({ useUser: () => ({ id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } }) }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: vi.fn() }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getDepartmentTickets: h.getDepartmentTickets,
}))

import TicketListPage from '@/components/tickets/TicketListPage'

const STATUS_COUNTS = [
  { id: null, label: 'All', count: 3 },
  { id: 1, label: 'Open', count: 1 },
  { id: 2, label: 'In-progress', count: 1 },
  { id: 3, label: 'Completed', count: 1 },
]
const PRIORITY_COUNTS = [
  { id: 1, level: 'Urgent', sla_days: 1, count: 2 },
  { id: 2, level: 'Simple', sla_days: 5, count: 1 },
]
const ticket = {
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
}
const result = {
  tickets: { current_page: 1, data: [ticket], last_page: 1, total: 1, per_page: 10 },
  statusCounts: STATUS_COUNTS,
  priorityCounts: PRIORITY_COUNTS,
}

let container: HTMLDivElement
let root: Root | null = null

const pill = (text: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="Filter by status"] button')).find(b => b.textContent?.includes(text))!
const search = () => document.querySelector<HTMLInputElement>('input[type="search"]')!
const query = () => new URLSearchParams(nav.state.url.split('?')[1] ?? '')

function type(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search(), value)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const click = (el: HTMLElement) => act(() => el.click())
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

async function renderAt(url: string) {
  nav.state.url = url
  await act(async () => {
    root = createRoot(container)
    root.render(<TicketListPage mode="department" />)
  })
  await advance(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  nav.state.url = '/tickets'
  nav.state.latency = 0
  nav.state.log = []
  h.getDepartmentTickets.mockReset()
  h.getDepartmentTickets.mockResolvedValue(result)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ticket list status filter', () => {
  it('baseline: clicking a status pill puts it in the URL, highlights it and refetches with it', async () => {
    await renderAt('/tickets')
    click(pill('Completed'))
    await advance(0)
    expect(query().get('status_id')).toBe('3')
    expect(pill('Completed').getAttribute('aria-pressed')).toBe('true')
    expect(h.getDepartmentTickets.mock.lastCall![0]).toMatchObject({ status_id: 3 })
  })

  it('a search typed just before a pill click does not undo the click when its debounce fires', async () => {
    await renderAt('/tickets')
    type('switch')
    await advance(100) // inside the 300 ms debounce
    click(pill('Completed'))
    await advance(0)
    expect(query().get('status_id')).toBe('3')

    await advance(500) // the debounce fires now
    expect(query().get('search')).toBe('switch')
    expect(query().get('status_id')).toBe('3')
    expect(pill('Completed').getAttribute('aria-pressed')).toBe('true')
  })

  it('a second filter clicked while the first navigation is still in flight keeps both', async () => {
    await renderAt('/tickets')
    nav.state.latency = 400 // the URL only catches up after a server round trip
    click(pill('Completed'))
    await advance(50)
    // the priority listbox
    click(document.querySelector<HTMLButtonElement>('[aria-haspopup="listbox"]')!)
    const urgent = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="option"]')).find(o => o.textContent?.includes('Urgent'))!
    click(urgent)
    await advance(1000)
    expect(query().get('status_id')).toBe('3')
    expect(query().get('priority_id')).toBe('1')
  })
})
