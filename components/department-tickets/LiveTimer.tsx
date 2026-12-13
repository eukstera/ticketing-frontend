/**
 * Elapsed time since a date, ticking live (used for Processing tickets). A ticket on hold
 * (Pending) is paused: it says so instead of counting.
 */
import { useElapsedTime } from '@/hooks/useElapsedTime'

export default function LiveTimer({ startDate, paused = false }: { startDate: string; paused?: boolean }) {
  const elapsed = useElapsedTime(startDate, paused)
  if (paused) return <span className="text-orange-600 font-medium">On hold</span>
  return <span className="text-amber-600 font-medium tabular-nums">{elapsed}</span>
}
