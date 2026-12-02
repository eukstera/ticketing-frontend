'use client'

import { useCallback, useEffect, useMemo, useRef } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  EMPTY_LIST_PARAMS,
  TicketListParams,
  parseListParams,
  serializeListParams,
} from '@/lib/ticketList'

type NavMode = 'push' | 'replace'

// How long a navigation we started may stay ahead of the URL before we stop trusting it.
const PENDING_MS = 5000

// The ticket list filters live in the URL so links are shareable and
// back/forward restores them. Must render inside a <Suspense> boundary
// (useSearchParams opts the subtree into client-side rendering).
export function useTicketListParams() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryString = searchParams.toString()

  const params = useMemo(() => parseListParams(new URLSearchParams(queryString)), [queryString])

  // What the callbacks below read. They must not close over `params`: a debounced
  // search fires with the `update` of the render it was typed in, and a click can
  // land before an earlier navigation has shown up in the URL (it only does after
  // the server round trip). Either way the change has to build on the latest
  // params, not on a stale render's.
  const latest = useRef({ params, queryString, pathname })
  useEffect(() => {
    latest.current = { params, queryString, pathname }
  }, [params, queryString, pathname])
  // Params we navigated to that the URL has not caught up with yet.
  const pending = useRef<{ from: string; next: TicketListParams; at: number } | null>(null)

  const currentParams = useCallback((): TicketListParams => {
    const { params, queryString } = latest.current
    const p = pending.current
    // Only while the URL still sits where we left it, and not for long in case the navigation never lands.
    if (p && p.from === queryString && Date.now() - p.at < PENDING_MS) return p.next
    return params
  }, [])

  const navigate = useCallback(
    (next: TicketListParams, mode: NavMode) => {
      const { pathname, queryString } = latest.current
      const qs = serializeListParams(next)
      const url = qs ? `${pathname}?${qs}` : pathname
      pending.current = { from: queryString, next, at: Date.now() }
      if (mode === 'push') router.push(url)
      else router.replace(url)
    },
    [router]
  )

  /**
   * Apply a patch to the current params. Any change other than `page` goes
   * back to page 1. Discrete choices (status, priority, paging, sort) push a
   * history entry; typing (`search`) and cleanups replace it.
   */
  const update = useCallback(
    (patch: Partial<TicketListParams>, mode: NavMode = 'push') => {
      const resetPage = !('page' in patch)
      navigate({ ...currentParams(), ...patch, ...(resetPage ? { page: 1 } : {}) }, mode)
    },
    [navigate, currentParams]
  )

  const clearFilters = useCallback(() => {
    const p = currentParams()
    navigate({ ...EMPTY_LIST_PARAMS, per_page: p.per_page, sort: p.sort, dir: p.dir }, 'push')
  }, [navigate, currentParams])

  /** Swap in a full set of params without adding a history entry. */
  const replaceParams = useCallback((next: TicketListParams) => navigate(next, 'replace'), [navigate])

  return { params, update, clearFilters, replaceParams }
}
