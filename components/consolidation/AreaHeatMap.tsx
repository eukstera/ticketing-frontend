// "Requesting areas": one tile per area, coloured by how many tickets it sent.
// Tiles are toggle buttons for the requesting-area filter.
import { DASH, formatCount, formatScore, heatStep } from '@/lib/consolidation'
import { formatDuration } from '@/lib/format'
import type { AreaStat } from '@/types/consolidation'

// One blue scale, palest to darkest. `overdue` is the red that stays readable on that step.
const STEPS = {
  1: { tile: 'bg-blue-50 text-gray-900 border-blue-100 hover:bg-blue-100', overdue: 'text-red-700', muted: 'text-gray-600' },
  2: { tile: 'bg-blue-100 text-gray-900 border-blue-200 hover:bg-blue-200', overdue: 'text-red-700', muted: 'text-gray-700' },
  3: { tile: 'bg-blue-300 text-gray-900 border-blue-400 hover:bg-blue-400', overdue: 'text-red-800', muted: 'text-gray-800' },
  4: { tile: 'bg-blue-600 text-white border-blue-700 hover:bg-blue-700', overdue: 'text-red-100', muted: 'text-blue-100' },
  5: { tile: 'bg-blue-800 text-white border-blue-900 hover:bg-blue-900', overdue: 'text-red-100', muted: 'text-blue-100' },
} as const

const LEGEND_SWATCH: Record<number, string> = {
  1: 'bg-blue-50 border-blue-100',
  2: 'bg-blue-100 border-blue-200',
  3: 'bg-blue-300 border-blue-400',
  4: 'bg-blue-600 border-blue-700',
  5: 'bg-blue-800 border-blue-900',
}

/** How many of the biggest tiles are drawn double width. */
const BIG_TILES = 3

/** The API sends the two service clocks (an older one doesn't). */
function hasClocks(a: AreaStat): boolean {
  return a.avg_take_minutes !== undefined || a.avg_resolve_minutes !== undefined
}

export function areaTileLabel(a: AreaStat): string {
  const parts = [
    `${a.name}: ${a.count} ${a.count === 1 ? 'ticket' : 'tickets'}`,
    `${a.completed} completed`,
    `${a.overdue} overdue`,
    a.avg_satisfaction == null ? 'no satisfaction rating' : `satisfaction ${formatScore(a.avg_satisfaction)}`,
    a.avg_resolution_minutes == null ? 'no average resolution time' : `average resolution ${formatDuration(a.avg_resolution_minutes)}`,
  ]
  if (hasClocks(a)) {
    parts.push(
      a.avg_take_minutes == null ? 'no average time to take' : `average time to take ${formatDuration(a.avg_take_minutes)}`,
      a.avg_resolve_minutes == null ? 'no average time to resolve' : `average time to resolve ${formatDuration(a.avg_resolve_minutes)}`
    )
  }
  return parts.join(', ')
}

export default function AreaHeatMap({
  areas,
  selected,
  onToggle,
}: {
  areas: AreaStat[]
  /** Area names in the requesting-area filter. */
  selected: string[]
  onToggle: (name: string) => void
}) {
  const sorted = [...areas].sort((a, b) => b.count - a.count)
  const max = sorted[0]?.count ?? 0
  const anySelected = sorted.some(a => selected.includes(a.name))

  return (
    <section aria-labelledby="area-heatmap-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="area-heatmap-heading" className="text-sm font-semibold text-gray-800">
          Requesting areas
        </h2>
        {sorted.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-gray-500" aria-hidden="true">
            <span>Fewer</span>
            {[1, 2, 3, 4, 5].map(n => (
              <span key={n} className={`h-3 w-5 rounded-sm border ${LEGEND_SWATCH[n]}`} />
            ))}
            <span>More tickets</span>
          </div>
        )}
      </div>

      {sorted.length === 0 ? (
        <p className="text-sm text-gray-500">No tickets in this period.</p>
      ) : (
        <>
          <p className="mb-3 text-xs text-gray-500">Select an area to filter the report to it.</p>
          <ul className="grid grid-flow-dense grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {sorted.map((a, index) => {
              const step = STEPS[heatStep(a.count, max)]
              const isSelected = selected.includes(a.name)
              return (
                <li key={a.name} className={index < BIG_TILES ? 'col-span-2' : undefined}>
                  <button
                    type="button"
                    onClick={() => onToggle(a.name)}
                    aria-pressed={isSelected}
                    aria-label={areaTileLabel(a)}
                    className={`flex h-full w-full flex-col rounded-lg border p-3 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 ${step.tile} ${
                      isSelected ? 'ring-2 ring-blue-600 ring-offset-2' : ''
                    } ${anySelected && !isSelected ? 'opacity-50' : ''}`}
                  >
                    <span className="truncate text-sm font-medium" title={a.name}>
                      {a.name}
                    </span>
                    <span className={`font-semibold tabular-nums ${index < BIG_TILES ? 'text-3xl' : 'text-2xl'}`}>
                      {formatCount(a.count)}
                    </span>
                    <span className={`mt-1 text-xs ${step.muted}`}>
                      {formatCount(a.completed)} completed ·{' '}
                      <span className={a.overdue > 0 ? `font-semibold ${step.overdue}` : undefined}>
                        {formatCount(a.overdue)} overdue
                      </span>
                    </span>
                    <span className={`text-xs ${step.muted}`}>
                      {a.avg_satisfaction == null ? DASH : `★ ${a.avg_satisfaction.toFixed(1)}`}
                      {hasClocks(a) ? null : (
                        <>
                          {' · '}
                          {a.avg_resolution_minutes == null ? DASH : `avg ${formatDuration(a.avg_resolution_minutes)}`}
                        </>
                      )}
                    </span>
                    {hasClocks(a) && (
                      <span className={`text-xs ${step.muted}`}>
                        take {a.avg_take_minutes == null ? DASH : formatDuration(a.avg_take_minutes)} · resolve{' '}
                        {a.avg_resolve_minutes == null ? DASH : formatDuration(a.avg_resolve_minutes)}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
