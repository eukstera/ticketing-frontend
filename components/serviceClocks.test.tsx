// @vitest-environment jsdom
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const h = vi.hoisted(() => ({ user: null as unknown, getTicket: vi.fn() }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), back: vi.fn(), push: vi.fn() }) }))
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))
vi.mock('@/hooks/useUser', () => ({ useUser: () => h.user }))
vi.mock('@/hooks/useAuthGuard', () => ({ useAuthGuard: () => true }))
vi.mock('@/components/NavBar', () => ({ default: () => null }))
vi.mock('@/components/Toast', () => ({ toast: vi.fn() }))
vi.mock('@/lib/tickets', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/tickets')>()),
  getTicket: h.getTicket,
}))

import TicketDetailPage from '@/app/tickets/[id]/page'
import AreaHeatMap, { areaTileLabel } from '@/components/consolidation/AreaHeatMap'
import KpiTiles, { buildTiles } from '@/components/consolidation/KpiTiles'
import FilterPills from '@/components/department-tickets/FilterPills'
import StatusCell from '@/components/department-tickets/StatusCell'
import { buildListQuery, hasActiveFilters, parseListParams, serializeListParams } from '@/lib/ticketList'
import { heldDaysText, takeState, takenText } from '@/lib/take'
import type { AuthUser } from '@/lib/auth'
import type { AreaStat, ConsolidationSummary } from '@/types/consolidation'
import type { DepartmentTicket } from '@/types'
import PreviewTable from '@/components/consolidation/PreviewTable'
import { getDepartmentTickets, getMyTickets } from '@/lib/tickets'
import { EMPTY_LIST_PARAMS } from '@/lib/ticketList'

describe('take timer states', () => {
  const open = (over: Record<string, unknown> = {}) => ({ status: 'Open', ...over })

  it('within: "Take within 2h 10m" from the working minutes left', () => {
    expect(takeState(open({ take_remaining_minutes: 130 }))).toEqual({ kind: 'within', label: 'Take within 2h 10m' })
  })

  it('late: a red state with how late, from is_take_late or a negative remainder', () => {
    expect(takeState(open({ take_remaining_minutes: -65, is_take_late: true }))).toEqual({
      kind: 'late',
      label: 'Late to take',
      detail: 'late by 1h 5m',
    })
    expect(takeState(open({ take_remaining_minutes: -5 }))).toMatchObject({ kind: 'late', detail: 'late by 5m' })
    expect(takeState(open({ is_take_late: true }))).toEqual({ kind: 'late', label: 'Late to take', detail: null })
  })

  it('nothing for other statuses, a taken ticket, or an older API without the clock', () => {
    for (const status of ['In-progress', 'Pending', 'Overdue', 'Completed']) {
      expect(takeState({ status, take_remaining_minutes: 30, is_take_late: true })).toBeNull()
    }
    expect(takeState(open({ take_remaining_minutes: null }))).toBeNull()
    expect(takeState(open())).toBeNull()
  })

  it('taken: "Taken in 5h 20m", with "(late)" when it was late; nothing until taken', () => {
    expect(takenText({ take_minutes: 320, was_take_late: false })).toBe('Taken in 5h 20m')
    expect(takenText({ take_minutes: 320, was_take_late: true })).toBe('Taken in 5h 20m (late)')
    expect(takenText({ take_minutes: null })).toBeNull()
    expect(takenText({})).toBeNull()
  })

  it('hold days read as working days and are quiet at 0', () => {
    expect(heldDaysText(1)).toBe('1 working day on hold')
    expect(heldDaysText(4)).toBe('4 working days on hold')
    expect(heldDaysText(0)).toBeNull()
    expect(heldDaysText(undefined)).toBeNull()
  })
})

describe('take clock in the lists', () => {
  const row = (over: Record<string, unknown>) => ({ id: 1, status: 'Open', ...over }) as unknown as DepartmentTicket

  it('shows the countdown under an Open ticket status, and the red badge when late', () => {
    expect(renderToString(<StatusCell ticket={row({ take_remaining_minutes: 130 })} />)).toContain('Take within 2h 10m')
    const late = renderToString(<StatusCell ticket={row({ take_remaining_minutes: -65, is_take_late: true })} />)
    expect(late).toContain('Late to take')
    expect(late).toContain('late by 1h 5m')
    expect(late).toContain('bg-red-100')
  })

  it('leaves the badge alone on other statuses and without the clock, and never styles Open as Overdue', () => {
    const plain = renderToString(<StatusCell ticket={row({ status: 'In-progress', take_remaining_minutes: 30 })} />)
    expect(plain).not.toContain('Take within')
    const open = renderToString(<StatusCell ticket={row({})} />)
    expect(open).not.toContain('Take within')
    expect(open).not.toContain('bg-red')
  })

  it('"Late to take" filter round-trips through the URL and the request', () => {
    expect(parseListParams(new URLSearchParams('')).take_late).toBe(false)
    const p = parseListParams(new URLSearchParams('take_late=1'))
    expect(p.take_late).toBe(true)
    expect(serializeListParams(p)).toBe('take_late=1')
    expect(serializeListParams({ ...p, take_late: false })).toBe('')
    expect(buildListQuery(p).get('take_late')).toBe('1')
    expect(buildListQuery({ ...p, take_late: false }).has('take_late')).toBe(false)
    expect(hasActiveFilters(p)).toBe(true)
    expect(hasActiveFilters({ ...p, take_late: false })).toBe(false)
  })
})

describe('Late to take pill', () => {
  let container: HTMLDivElement
  let root: Root | null = null
  afterEach(() => {
    act(() => root?.unmount())
    root = null
    container?.remove()
  })

  it('toggles take_late and shows its pressed state', () => {
    const onChange = vi.fn()
    container = document.createElement('div')
    document.body.appendChild(container)
    const render = (takeLate: boolean) =>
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
            takeLate={takeLate}
            onTakeLateChange={onChange}
          />
        )
      })
    render(false)
    const pill = () => Array.from(container.querySelectorAll('button')).find(b => b.textContent === 'Late to take')!
    expect(pill().getAttribute('aria-pressed')).toBe('false')
    act(() => pill().click())
    expect(onChange).toHaveBeenCalledWith(true)
    render(true)
    expect(pill().getAttribute('aria-pressed')).toBe('true')
    act(() => pill().click())
    expect(onChange).toHaveBeenLastCalledWith(false)
  })
})

describe('ticket page clocks', () => {
  const staff = { id: 7, department_id: 1, role: { id: 2, name: 'Normal User', key: 'user' } } as AuthUser
  const params = Object.assign(Promise.resolve({ id: '5' }), { status: 'fulfilled', value: { id: '5' } })
  let container: HTMLDivElement
  let root: Root | null = null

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
    assignee: null,
    is_overdue: false,
    due_at: '2026-12-01T00:00:00Z',
    timeline: [],
    comments: [],
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  })

  async function show(ticket: unknown) {
    h.user = staff
    h.getTicket.mockResolvedValue({ result: { ticket } })
    await act(async () => {
      root = createRoot(container)
      root.render(<TicketDetailPage params={params as Promise<{ id: string }>} />)
    })
    return document.body.textContent ?? ''
  }

  beforeEach(() => {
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

  it('an Open ticket shows the countdown and "Take by <date>", with no Overdue badge', async () => {
    const text = await show(
      detail('Open', 1, { take_remaining_minutes: 130, take_due_at: '2026-12-07T15:00:00+08:00', is_overdue: true })
    )
    expect(text).toContain('Take within 2h 10m')
    expect(text).toContain('Take by')
    expect(text).not.toContain('Overdue')
  })

  it('a late Open ticket shows "Late to take" and how late', async () => {
    const text = await show(detail('Open', 1, { take_remaining_minutes: -65, is_take_late: true, take_due_at: '2026-12-07T15:00:00+08:00' }))
    expect(text).toContain('Late to take')
    expect(text).toContain('late by 1h 5m')
  })

  it('a taken ticket shows how long it took, "(late)" if it was, and the due date from resolve_due_at', async () => {
    const text = await show(
      detail('In-progress', 2, {
        take_minutes: 320,
        was_take_late: true,
        resolve_due_at: '2026-12-20T10:00:00+08:00',
        on_hold_days: 2,
      })
    )
    expect(text).toContain('Taken in 5h 20m (late)')
    expect(text).toContain('2 working days on hold')
    expect(text).toContain('due 20 December 2026')
    expect(text).not.toContain('due 1 December 2026')
  })

  it('an older API without the clocks still shows due_at and no clock lines', async () => {
    const text = await show(detail('In-progress', 2))
    expect(text).toContain('due 1 December 2026')
    expect(text).not.toContain('Taken in')
    expect(text).not.toContain('on hold')
  })
})

describe('Consolidation take and resolve', () => {
  const summary = (over: Partial<ConsolidationSummary> = {}): ConsolidationSummary => ({
    total: 10, completed: 5, within_sla_percent: 80, avg_resolution_minutes: 3120, overdue: 1,
    false_alarm_rate_percent: null, false_alarms: 0, avg_satisfaction: 4.3, disputes: 0, ...over,
  })
  const labels = (s: ConsolidationSummary) => buildTiles(s).map(t => t.label)

  it('adds "Avg. time to take" and "Avg. time to resolve (excl. holds)" and keeps the resolution tile', () => {
    const tiles = buildTiles(summary({ avg_take_minutes: 70, avg_resolve_minutes: 1500 }))
    expect(tiles.map(t => t.label)).toEqual(expect.arrayContaining(['Avg. resolution time', 'Avg. time to take', 'Avg. time to resolve (excl. holds)']))
    expect(tiles.find(t => t.label === 'Avg. time to take')!.value).toBe('1h 10m')
    expect(tiles.find(t => t.label === 'Avg. time to resolve (excl. holds)')!.value).toBe('1d 1h')
    expect(tiles.find(t => t.label === 'Avg. resolution time')!.value).toBe('2d 4h')
  })

  it('shows a dash for null, and no new tiles from an older API', () => {
    const tiles = buildTiles(summary({ avg_take_minutes: null, avg_resolve_minutes: null }))
    expect(tiles.find(t => t.label === 'Avg. time to take')!.value).toBeNull()
    expect(labels(summary())).not.toContain('Avg. time to take')
    expect(labels(summary())).toHaveLength(9)
    expect(renderToString(<KpiTiles summary={summary({ avg_take_minutes: null, avg_resolve_minutes: 90 })} />)).toContain('1h 30m')
  })

  const area = (over: Partial<AreaStat> = {}): AreaStat => ({
    name: 'Ward 3', count: 5, completed: 4, overdue: 0, avg_satisfaction: 4.6, avg_resolution_minutes: 135, ...over,
  })
  const tile = (a: AreaStat) =>
    renderToString(<AreaHeatMap areas={[a]} selected={[]} onToggle={() => {}} />)

  it('area tiles get a compact "take 1h 10m · resolve 2d 3h" line, and the label gets the full wording', () => {
    const a = area({ avg_take_minutes: 70, avg_resolve_minutes: 3060 })
    const html = tile(a)
    expect(html).toMatch(/take (<!-- -->)?1h 10m/)
    expect(html).toContain('2d 3h')
    expect(areaTileLabel(a)).toContain('average time to take 1h 10m, average time to resolve 2d 3h')
  })

  it('handles nulls on the clocks, and leaves tiles from an older API as they were', () => {
    const nulls = area({ avg_take_minutes: null, avg_resolve_minutes: 90 })
    expect(areaTileLabel(nulls)).toContain('no average time to take, average time to resolve 1h 30m')
    expect(tile(nulls)).not.toContain('undefined')
    const old = tile(area())
    expect(old).toContain('avg')
    expect(old).not.toContain('resolve')
    expect(areaTileLabel(area())).not.toContain('time to take')
  })
})

describe('final API details', () => {
  it('a remainder of 0 is not late unless is_take_late says so, and "late by" needs a negative remainder', () => {
    expect(takeState({ status: 'Open', take_remaining_minutes: 0, is_take_late: false })).toEqual({ kind: 'within', label: 'Take within <1m' })
    expect(takeState({ status: 'Open', take_remaining_minutes: 0, is_take_late: true })).toEqual({ kind: 'late', label: 'Late to take', detail: null })
  })

  it('shows no timer for Blank, Void and False Alarm, whose clocks are null', () => {
    for (const status of ['Blank', 'Void', 'False Alarm']) {
      expect(takeState({ status, take_remaining_minutes: null, is_take_late: false })).toBeNull()
    }
  })
})

describe('take_late is only for the department list', () => {
  const fetchMock = vi.fn()
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'http://api.test/api')
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockReset().mockImplementation(async () =>
      new Response(JSON.stringify({ message: 'ok', result: { ticket: { data: [], current_page: 1, last_page: 1, total: 0, per_page: 10 }, status_counts: [], priority_counts: [] } }))
    )
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  const lastUrl = () => new URL((fetchMock.mock.calls.at(-1) as [string])[0])

  it('is sent to /getDepartmentTickets and left off /getMyTickets', async () => {
    await getDepartmentTickets({ ...EMPTY_LIST_PARAMS, take_late: true })
    expect(lastUrl().pathname).toBe('/api/getDepartmentTickets')
    expect(lastUrl().searchParams.get('take_late')).toBe('1')
    await getMyTickets({ ...EMPTY_LIST_PARAMS, take_late: true })
    expect(lastUrl().pathname).toBe('/api/getMyTickets')
    expect(lastUrl().searchParams.has('take_late')).toBe(false)
  })
})

describe('Consolidation preview take and resolve columns', () => {
  const row = (over: Record<string, unknown> = {}) =>
    ({
      id: 1, ticket_number: '10-001-2026', requested_at: '2026-10-20T03:05:00Z', requester: null, requesting_area: null,
      concern_type: null, priority: null, status: 'Completed', handled_by: null, completed_at: null, resolution_minutes: null,
      within_sla: null, is_overdue: false, survey_score: null, disputed: false, action_taken: null, ...over,
    }) as never

  it('adds "Time to take" and "Time to resolve" when rows carry them, with dashes for null', () => {
    const html = renderToString(<PreviewTable tickets={[row({ take_minutes: 70, resolve_minutes: 1500 }), row({ id: 2, take_minutes: null, resolve_minutes: null })]} />)
    expect(html).toContain('Time to take')
    expect(html).toContain('Time to resolve')
    expect(html).toContain('1h 10m')
    expect(html).toContain('1d 1h')
  })

  it('leaves the table as it was for an older API', () => {
    const html = renderToString(<PreviewTable tickets={[row()]} />)
    expect(html).not.toContain('Time to take')
    expect(html).toContain('min-w-[1100px]')
  })
})
