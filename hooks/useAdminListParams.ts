'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AdminListParams, parseAdminParams, serializeAdminParams } from '@/lib/adminList'

// How long a navigation we started may stay ahead of the URL before we stop trusting it.
const PENDING_MS = 5000

export type { AdminStatus, AdminListParams } from '@/lib/adminList'

// Admin list state (page, search, status, extra filters) lives in the query
// string, like the ticket lists. Defaults are omitted from the URL. Must render
// inside a <Suspense> boundary (useSearchParams).
export function useAdminListParams(filterKeys: readonly string[]) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryString = searchParams.toString()
  const keysId = filterKeys.join(',')

  const params = useMemo<AdminListParams>(
    () => parseAdminParams(new URLSearchParams(queryString), keysId ? keysId.split(',') : []),
    [queryString, keysId]
  )

  // What `update` reads. It must not close over `params`: a debounced search fires
  // with the `update` of the render it was typed in, and a click can land before an
  // earlier navigation has shown up in the URL (after the server round trip). Either
  // way the change has to build on the latest params, not on a stale render's.
  // (Same approach as useTicketListParams.)
  const latest = useRef({ params, queryString, pathname })
  useEffect(() => {
    latest.current = { params, queryString, pathname }
  }, [params, queryString, pathname])
  // Params we navigated to that the URL has not caught up with yet.
  const pending = useRef<{ from: string; next: AdminListParams; at: number } | null>(null)

  /** Patch the params; anything other than `page` goes back to page 1. */
  const update = useCallback(
    (patch: Partial<AdminListParams>, mode: 'push' | 'replace' = 'push') => {
      const { params, queryString, pathname } = latest.current
      const p = pending.current
      // Only while the URL still sits where we left it, and not for long in case the navigation never lands.
      const base = p && p.from === queryString && Date.now() - p.at < PENDING_MS ? p.next : params
      const next = { ...base, ...patch, ...('page' in patch ? {} : { page: 1 }) }
      const qs = serializeAdminParams(next)
      const url = qs ? `${pathname}?${qs}` : pathname
      pending.current = { from: queryString, next, at: Date.now() }
      if (mode === 'push') router.push(url)
      else router.replace(url)
    },
    [router]
  )

  return { params, update }
}
