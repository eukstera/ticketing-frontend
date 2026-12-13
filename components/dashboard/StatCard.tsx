'use client'

/**
 * Dashboard stat card; clicking it opens Department Tickets filtered by that status.
 */
import { useRouter } from 'next/navigation'
import { STATUS_FALLBACK, STATUS_STYLES } from '@/lib/styles'

export default function StatCard({
  value,
  label,
  status,
  href,
  cardClass,
}: {
  value: number
  label: string
  color?: string // unused; callers may still pass it
  status: string
  /** Where the card goes instead of the status list (e.g. the follow-up list). */
  href?: string
  /** Colours instead of the status's own. */
  cardClass?: string
}) {
  const router = useRouter()

  return (
    <button
      type="button"
      onClick={() => {
        router.push(href ?? `/tickets?status=${encodeURIComponent(status)}`)
      }}
      className={`block text-left w-full rounded-xl border px-4 py-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 sm:px-6 sm:py-5 ${cardClass ?? (STATUS_STYLES[status] ?? STATUS_FALLBACK).card}`}
    >
      <div className="text-2xl font-semibold sm:text-3xl">{value}</div>
      <div className="mt-1 text-xs text-gray-700 sm:text-sm">{label}</div>
    </button>
  )
}
