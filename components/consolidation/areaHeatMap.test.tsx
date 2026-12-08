// @vitest-environment jsdom
import { act } from 'react'
import { renderToString } from 'react-dom/server'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import AreaHeatMap, { areaTileLabel } from '@/components/consolidation/AreaHeatMap'
import { buildChips, withoutChip } from '@/components/consolidation/AppliedChips'
import PreviewTable from '@/components/consolidation/PreviewTable'
import { ReportBody } from '@/components/consolidation/ConsolidationPage'
import {
  activeFilterCount,
  buildQuery,
  defaultFilters,
  heatStep,
  parseFilters,
  serializeFilters,
} from '@/lib/consolidation'
import type { AreaStat, ConsolidationReport, ConsolidationTicket } from '@/types/consolidation'

const TODAY = new Date(2026, 9, 31)

const stat = (name: string, count: number, over: Partial<AreaStat> = {}): AreaStat => ({
  name,
  count,
  completed: count - 1,
  overdue: 0,
  avg_satisfaction: 4.6,
  avg_resolution_minutes: 135,
  ...over,
})

const AREAS = [stat('Pharmacy', 20, { overdue: 2 }), stat('Ward 3', 10), stat('Laboratory', 6), stat('Billing', 4), stat('Records', 1, { avg_satisfaction: null, avg_resolution_minutes: null })]

let container: HTMLDivElement
let root: Root | null = null

function mount(ui: React.ReactElement) {
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(ui)
  })
}

afterEach(() => {
  act(() => root?.unmount())
  root = null
  container?.remove()
})

const tiles = () => Array.from(container.querySelectorAll<HTMLButtonElement>('li button'))

describe('remarks filter (URL and query)', () => {
  it('is off by default and not in the URL or the query', () => {
    const f = defaultFilters(TODAY)
    expect(f.withRemarks).toBe(false)
    expect(serializeFilters(f, TODAY)).toBe('')
    expect(new URLSearchParams(buildQuery(f)).has('has_survey_comment')).toBe(false)
  })

  it('round-trips as remarks=1 and sends has_survey_comment=1, with and without paging', () => {
    const f = { ...defaultFilters(TODAY), withRemarks: true }
    expect(serializeFilters(f, TODAY)).toBe('remarks=1')
    expect(parseFilters(new URLSearchParams('remarks=1'), TODAY).withRemarks).toBe(true)
    expect(parseFilters(new URLSearchParams('remarks=yes'), TODAY).withRemarks).toBe(false)
    expect(new URLSearchParams(buildQuery(f)).get('has_survey_comment')).toBe('1')
    expect(new URLSearchParams(buildQuery(f, { withPage: false })).get('has_survey_comment')).toBe('1')
  })

  it('counts as an active filter and gets a removable "With client remarks" chip', () => {
    const f = { ...defaultFilters(TODAY), withRemarks: true, area: ['ER'] }
    expect(activeFilterCount(f)).toBe(2)
    const chips = buildChips(f, {})
    expect(chips.map(c => c.name)).toEqual(['ER', 'With client remarks'])
    const next = withoutChip(f, chips[1])
    expect(next.withRemarks).toBe(false)
    expect(next.area).toEqual(['ER'])
  })
})

describe('heatStep', () => {
  it('scales the share of the biggest count into 5 steps', () => {
    expect(heatStep(20, 20)).toBe(5)
    expect(heatStep(10, 20)).toBe(3)
    expect(heatStep(4, 20)).toBe(1)
    expect(heatStep(1, 20)).toBe(1)
    expect(heatStep(0, 0)).toBe(1)
  })
})

describe('AreaHeatMap', () => {
  it('shows a tile per area, biggest first, with the numbers', () => {
    mount(<AreaHeatMap areas={[AREAS[2], AREAS[0], AREAS[1]]} selected={[]} onToggle={() => {}} />)
    const t = tiles()
    expect(t.map(b => b.getAttribute('aria-label')!.split(':')[0])).toEqual(['Pharmacy', 'Ward 3', 'Laboratory'])
    expect(t[0].textContent).toContain('20')
    expect(t[0].textContent).toContain('19 completed')
    expect(t[0].textContent).toContain('2 overdue')
    expect(t[0].textContent).toContain('★ 4.6')
    expect(t[0].textContent).toContain('avg 2h 15m')
    expect(container.textContent).toContain('Fewer')
    expect(container.textContent).toContain('More tickets')
  })

  it('shows dashes when there is no rating or resolution time, and reads out the numbers', () => {
    mount(<AreaHeatMap areas={[AREAS[4]]} selected={[]} onToggle={() => {}} />)
    expect(tiles()[0].textContent).toContain('—')
    expect(tiles()[0].textContent).not.toContain('★')
    expect(tiles()[0].getAttribute('aria-label')).toBe(
      'Records: 1 ticket, 0 completed, 0 overdue, no satisfaction rating, no average resolution time'
    )
    expect(areaTileLabel(AREAS[0])).toBe(
      'Pharmacy: 20 tickets, 19 completed, 2 overdue, satisfaction 4.6 / 5, average resolution 2h 15m'
    )
  })

  it('colours by share of the biggest area and makes the top three double width', () => {
    mount(<AreaHeatMap areas={AREAS} selected={[]} onToggle={() => {}} />)
    const t = tiles()
    expect(t[0].className).toContain('bg-blue-800') // 20 of 20
    expect(t[1].className).toContain('bg-blue-300') // 10 of 20
    expect(t[4].className).toContain('bg-blue-50') // 1 of 20
    expect(t.map(b => b.parentElement!.className.includes('col-span-2'))).toEqual([true, true, true, false, false])
  })

  it('marks overdue in red only when there are some', () => {
    mount(<AreaHeatMap areas={[AREAS[0], AREAS[1]]} selected={[]} onToggle={() => {}} />)
    const overdue = (b: HTMLElement) => Array.from(b.querySelectorAll('span')).find(s => /^\d+ overdue$/.test(s.textContent ?? ''))!
    expect(overdue(tiles()[0]).className).toContain('text-red')
    expect(overdue(tiles()[1]).className).not.toContain('text-red')
  })

  it('clicking a tile asks to toggle that area', () => {
    const onToggle = vi.fn()
    mount(<AreaHeatMap areas={AREAS} selected={[]} onToggle={onToggle} />)
    act(() => tiles()[1].click())
    expect(onToggle).toHaveBeenCalledWith('Ward 3')
  })

  it('shows selected tiles pressed and ringed, and dims the others', () => {
    mount(<AreaHeatMap areas={AREAS} selected={['Ward 3']} onToggle={() => {}} />)
    const t = tiles()
    expect(t[1].getAttribute('aria-pressed')).toBe('true')
    expect(t[1].className).toContain('ring-2')
    expect(t[1].className).not.toContain('opacity-50')
    expect(t[0].getAttribute('aria-pressed')).toBe('false')
    expect(t[0].className).toContain('opacity-50')
  })

  it('dims nothing when nothing is selected', () => {
    mount(<AreaHeatMap areas={AREAS} selected={[]} onToggle={() => {}} />)
    expect(tiles().some(b => b.className.includes('opacity-50'))).toBe(false)
  })

  it('says so when there are no areas', () => {
    mount(<AreaHeatMap areas={[]} selected={[]} onToggle={() => {}} />)
    expect(container.textContent).toContain('No tickets in this period.')
    expect(tiles()).toHaveLength(0)
  })
})

describe('the heat map in the report', () => {
  const ticket: ConsolidationTicket = {
    id: 7,
    ticket_number: '10-007-2026',
    requested_at: '2026-10-20T03:05:00Z',
    requester: 'Ana Cruz',
    requesting_area: 'Ward 3',
    concern_type: 'Network',
    priority: 'Urgent',
    status: 'Completed',
    handled_by: 'Ben Reyes',
    completed_at: null,
    resolution_minutes: 330,
    within_sla: true,
    is_overdue: false,
    survey_score: 4,
    disputed: false,
    action_taken: null,
  }
  const report = (over: Partial<ConsolidationReport> = {}): ConsolidationReport => ({
    summary: {
      total: 1, completed: 1, within_sla_percent: 100, avg_resolution_minutes: 330, overdue: 0,
      false_alarm_rate_percent: null, false_alarms: 0, avg_satisfaction: 4, disputes: 0,
    },
    breakdowns: { by_status: [], by_priority: [] },
    tickets: { data: [ticket], current_page: 1, last_page: 1, per_page: 15, total: 1 },
    ...over,
  })
  const body = (data: ConsolidationReport) =>
    renderToString(<ReportBody data={data} error="" forbidden={false} refreshing={false} onRetry={() => {}} onReset={() => {}} onPage={() => {}} />)

  it('shows "Requesting areas" when the API sends area_stats', () => {
    const html = body(report({ area_stats: [stat('Ward 3', 5)] }))
    expect(html).toContain('Requesting areas')
    expect(html).toContain('Ward 3')
  })

  it('hides it when an older API sends none', () => {
    expect(body(report())).not.toContain('Requesting areas')
  })

  it('wires a click to the area filter', () => {
    const onToggleArea = vi.fn()
    mount(
      <ReportBody
        data={report({ area_stats: [stat('Ward 3', 5)] })}
        error=""
        forbidden={false}
        refreshing={false}
        onRetry={() => {}}
        onReset={() => {}}
        onPage={() => {}}
        selectedAreas={[]}
        onToggleArea={onToggleArea}
      />
    )
    act(() => tiles()[0].click())
    expect(onToggleArea).toHaveBeenCalledWith('Ward 3')
  })
})

describe('Client remarks column', () => {
  const row = (over: Partial<ConsolidationTicket>): ConsolidationTicket => ({
    id: 1, ticket_number: '10-001-2026', requested_at: '2026-10-20T03:05:00Z', requester: null, requesting_area: null,
    concern_type: null, priority: null, status: 'Completed', handled_by: null, completed_at: null, resolution_minutes: null,
    within_sla: null, is_overdue: false, survey_score: null, disputed: false, action_taken: null, ...over,
  })

  it('has the header after Survey, the remark with its full text as a tooltip, and a dash when empty', () => {
    const html = renderToString(
      <PreviewTable tickets={[row({ survey_comment: 'Fast and polite, thank you' }), row({ id: 2, survey_comment: null })]} />
    )
    expect(html.indexOf('>Survey<')).toBeLessThan(html.indexOf('>Client remarks<'))
    expect(html).toContain('title="Fast and polite, thank you"')
    expect(html).toContain('>Fast and polite, thank you<')
    expect(html).toContain('truncate')
  })

  it('tolerates an older API without the field', () => {
    expect(() => renderToString(<PreviewTable tickets={[row({})]} />)).not.toThrow()
  })
})
