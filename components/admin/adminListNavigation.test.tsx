// @vitest-environment jsdom
import { act, useSyncExternalStore, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// A stand-in for the Next router: the URL is an external store, and (like a
// real navigation that needs a server round trip) a push/replace only shows up
// in useSearchParams after `latency` ms.
const nav = vi.hoisted(() => {
  const state = { url: '/admin/departments', latency: 0 }
  const listeners = new Set<() => void>()
  const go = (url: string) => {
    const apply = () => {
      state.url = url
      listeners.forEach(l => l())
    }
    if (state.latency === 0) apply()
    else setTimeout(apply, state.latency)
  }
  return { state, listeners, go }
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: (url: string) => nav.go(url), replace: (url: string) => nav.go(url) }),
  usePathname: () => '/admin/departments',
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
vi.mock('@/components/admin/AdminShell', () => ({
  default: ({ children }: { children: (me: unknown) => ReactNode }) => (
    <div>{children({ id: 1, role: { id: 2, name: 'Section Head', key: 'department-head' } })}</div>
  ),
}))
const listAdmin = vi.fn()
vi.mock('@/lib/admin', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/admin')>()
  return { ...actual, listAdmin: (...args: unknown[]) => listAdmin(...args) }
})

import AdminResourcePage from '@/components/admin/AdminResourcePage'

let container: HTMLDivElement
let root: Root | null = null

const pill = (text: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('[aria-label="Filter by status"] button')).find(b => b.textContent === text)!
const search = () => document.querySelector<HTMLInputElement>('input[type="search"]')!
const query = () => new URLSearchParams(nav.state.url.split('?')[1] ?? '')
const click = (el: HTMLElement) => act(() => el.click())
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

function type(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(search(), value)
    search().dispatchEvent(new Event('input', { bubbles: true }))
  })
}

beforeEach(async () => {
  vi.useFakeTimers()
  nav.state.url = '/admin/departments'
  nav.state.latency = 0
  listAdmin.mockReset()
  listAdmin.mockResolvedValue({ data: [{ id: 1, name: 'ICTS', status: true }], current_page: 1, last_page: 1, per_page: 15, total: 1 })
  container = document.createElement('div')
  document.body.appendChild(container)
  await act(async () => {
    root = createRoot(container)
    root.render(<AdminResourcePage resource="departments" />)
  })
  await advance(0)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('admin list: URL updates build on the latest params', () => {
  it('baseline: a status pill puts the status in the URL and refetches', async () => {
    click(pill('Inactive'))
    await advance(0)
    expect(query().get('status')).toBe('inactive')
    expect(pill('Inactive').getAttribute('aria-pressed')).toBe('true')
    expect(listAdmin.mock.lastCall![2]).toMatchObject({ status: 'inactive' })
  })

  it('a search typed just before a status click does not undo the click when its debounce fires', async () => {
    type('fin')
    await advance(100) // inside the 300 ms debounce
    click(pill('Inactive'))
    await advance(0)
    expect(query().get('status')).toBe('inactive')

    await advance(500) // the debounce fires now
    expect(query().get('search')).toBe('fin')
    expect(query().get('status')).toBe('inactive')
    expect(pill('Inactive').getAttribute('aria-pressed')).toBe('true')
  })

  it('a change made while the previous navigation is still in flight keeps both', async () => {
    nav.state.latency = 1000 // the URL only catches up after a server round trip
    click(pill('Inactive'))
    await advance(50)
    type('fin')
    await advance(400) // the debounce fires; the status push has not landed yet
    await advance(2000)
    expect(query().get('status')).toBe('inactive')
    expect(query().get('search')).toBe('fin')
  })
})
