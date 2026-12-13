// KPI tiles. Static (not links), so they are plain divs with StatCard's shell.
import { Skeleton } from '@/components/ui/Skeleton'
import { formatCount, formatPercent, formatScore } from '@/lib/consolidation'
import { formatDuration } from '@/lib/format'
import { STATUS_STYLES } from '@/lib/styles'
import type { ConsolidationSummary } from '@/types/consolidation'

const NEUTRAL = 'border-gray-200 bg-white text-gray-900'

// StatusStyle.card includes hover colours meant for links; tiles are static.
function tone(status: string): string {
  return (STATUS_STYLES[status]?.card ?? NEUTRAL).split(' ').filter(c => !c.startsWith('hover:')).join(' ')
}

interface Tile {
  label: string
  /** null renders "—" with a screen-reader "No data". */
  value: string | null
  caption?: string
  className: string
}

export function buildTiles(s: ConsolidationSummary): Tile[] {
  const dash = (text: string) => (text === '—' ? null : text)
  return [
    { label: 'Total tickets', value: formatCount(s.total), className: NEUTRAL },
    { label: 'Completed', value: formatCount(s.completed), className: tone('Completed') },
    { label: 'Within SLA', value: dash(formatPercent(s.within_sla_percent)), className: NEUTRAL },
    { label: 'Avg. resolution time', value: dash(formatDuration(s.avg_resolution_minutes)), className: NEUTRAL },
    // The two service clocks; an older API sends neither, so the tiles stay away.
    ...(s.avg_take_minutes !== undefined
      ? [{ label: 'Avg. time to take', value: dash(formatDuration(s.avg_take_minutes)), className: NEUTRAL }]
      : []),
    ...(s.avg_resolve_minutes !== undefined
      ? [{ label: 'Avg. time to resolve (excl. holds)', value: dash(formatDuration(s.avg_resolve_minutes)), className: NEUTRAL }]
      : []),
    { label: 'Overdue', value: formatCount(s.overdue), className: tone('Overdue') },
    {
      label: 'False alarm rate',
      value: dash(formatPercent(s.false_alarm_rate_percent)),
      caption: typeof s.false_alarms === 'number' ? `${formatCount(s.false_alarms)} false alarms` : undefined,
      className: tone('False Alarm'),
    },
    { label: 'Avg. satisfaction', value: dash(formatScore(s.avg_satisfaction)), className: NEUTRAL },
    { label: 'Not fixed', value: formatCount(s.disputes), className: NEUTRAL },
    { label: 'Voided', value: dash(formatCount(s.voided)), className: NEUTRAL },
  ]
}

// 9 tiles (11 with the take and resolve clocks): 3 columns from md up; on phones (2 columns) the last one spans both.
const LAST_TILE = 'col-span-2 md:col-span-1'
const GRID = 'grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 md:gap-5'

export function KpiSkeleton() {
  return (
    <div role="status" aria-busy="true" className={GRID}>
      <span className="sr-only">Loading…</span>
      {Array.from({ length: 9 }, (_, i) => (
        <Skeleton key={i} className={`h-20 rounded-xl ${i === 8 ? LAST_TILE : ''}`} />
      ))}
    </div>
  )
}

export default function KpiTiles({ summary }: { summary: ConsolidationSummary }) {
  return (
    <dl className={GRID}>
      {buildTiles(summary).map((t, i, all) => (
        // DOM order is dt, dd, dd (valid); `order-*` shows value, label, caption.
        <div key={t.label} className={`flex flex-col rounded-xl border px-4 py-4 sm:px-6 sm:py-5 ${i === all.length - 1 ? LAST_TILE : ''} ${t.className}`}>
          <dt className="order-2 mt-1 text-xs text-gray-700 sm:text-sm">{t.label}</dt>
          <dd className="order-1 text-2xl font-semibold sm:text-3xl">
            {t.value ?? (
              <>
                <span aria-hidden="true">—</span>
                <span className="sr-only">No data</span>
              </>
            )}
          </dd>
          {t.caption && <dd className="order-3 mt-0.5 text-xs text-gray-600">{t.caption}</dd>}
        </div>
      ))}
    </dl>
  )
}
