// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import FilterPills from '@/components/department-tickets/FilterPills'
import { buildListQuery, hasActiveFilters, parseListParams, serializeListParams, EMPTY_LIST_PARAMS } from '@/lib/ticketList'
import { getDepartmentTickets, getMyTickets } from '@/lib/tickets'

let container: HTMLDivElement
let root: Root | null = null

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
})

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container.remove()
})

describe('Help needed filter', () => {
  it('round-trips through the URL and the request, next to the other filters', () => {
    expect(parseListParams(new URLSearchParams('')).help_needed).toBe(false)
    const p = parseListParams(new URLSearchParams('help_needed=1'))
    expect(p.help_needed).toBe(true)
    expect(serializeListParams(p)).toBe('help_needed=1')
    expect(serializeListParams({ ...p, help_needed: false })).toBe('')
    expect(buildListQuery(p).get('help_needed')).toBe('1')
    expect(buildListQuery({ ...p, help_needed: false }).has('help_needed')).toBe(false)
    expect(hasActiveFilters(p)).toBe(true)
    expect(hasActiveFilters(EMPTY_LIST_PARAMS)).toBe(false)
    const both = parseListParams(new URLSearchParams('follow_up=1&help_needed=1'))
    expect(both).toMatchObject({ follow_up: true, help_needed: true })
  })

  it('is sent to the department list (list and counts) and left off My Tickets', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: 'ok',
            result: { ticket: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 10 }, status_counts: [], priority_counts: [] },
          })
        )
    )
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    const url = () => new URL((fetchMock.mock.calls.at(-1) as unknown as [string])[0])
    await getDepartmentTickets({ ...EMPTY_LIST_PARAMS, help_needed: true })
    expect(url().searchParams.get('help_needed')).toBe('1')
    await getMyTickets({ ...EMPTY_LIST_PARAMS, help_needed: true })
    expect(url().searchParams.has('help_needed')).toBe(false)
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  describe('the pill', () => {
    const render = (props: { helpNeeded?: boolean; onHelpNeededChange?: (v: boolean) => void }) =>
      act(() => {
        root ??= createRoot(container)
        root.render(
          <FilterPills
            statusPills={[]}
            priorityPills={[]}
            statusFilter={null}
            priorityFilter={null}
            onStatusChange={() => {}}
            onPriorityChange={() => {}}
            {...props}
          />
        )
      })
    const pill = () =>
      Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent === 'Help needed') ?? null

    it('toggles and shows its pressed state', () => {
      const onChange = vi.fn()
      render({ helpNeeded: false, onHelpNeededChange: onChange })
      expect(pill()!.getAttribute('aria-pressed')).toBe('false')
      act(() => pill()!.click())
      expect(onChange).toHaveBeenLastCalledWith(true)
      render({ helpNeeded: true, onHelpNeededChange: onChange })
      expect(pill()!.getAttribute('aria-pressed')).toBe('true')
      act(() => pill()!.click())
      expect(onChange).toHaveBeenLastCalledWith(false)
    })

    it('is absent where the list has no such filter (My Tickets)', () => {
      render({})
      expect(pill()).toBeNull()
    })

    it('sits right after the Follow-up pill', () => {
      render({ onHelpNeededChange: () => {}, ...{ onFollowUpChange: () => {} } } as never)
      const labels = Array.from(container.querySelectorAll('button')).map(b => b.textContent)
      expect(labels.indexOf('Help needed')).toBe(labels.indexOf('Follow-up') + 1)
    })
  })
})
