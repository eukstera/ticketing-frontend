'use client'

import { statusLabel } from '@/lib/statuses'
import { useEffect, useRef, useState } from 'react'
import { Inbox, Lock, Search, SearchX } from 'lucide-react'
import AdminShell from '@/components/admin/AdminShell'
import ConfirmModal from '@/components/ConfirmModal'
import Pagination from '@/components/department-tickets/Pagination'
import EmptyState from '@/components/ui/EmptyState'
import ErrorState from '@/components/ui/ErrorState'
import { TableSkeleton } from '@/components/ui/Skeleton'
import { toast } from '@/components/Toast'
import { useAdminListParams } from '@/hooks/useAdminListParams'
import { isAbortError, isApiError } from '@/lib/api'
import { safeErrorMessage } from '@/lib/adminErrors'
import { Paginator } from '@/lib/admin'
import {
  ALREADY_RESTORED_MESSAGE,
  DeletedTicket,
  isAlreadyRestored,
  listDeletedTickets,
  restoreTicket,
} from '@/lib/deletedTickets'
import { formatDateTimeText } from '@/lib/format'
import { STATUS_FALLBACK, STATUS_STYLES, btnSecondary, btnSm, input } from '@/lib/styles'

const SEARCH_DEBOUNCE_MS = 300

interface ListResult {
  key: string
  data?: Paginator<DeletedTicket>
  error?: string
  forbidden?: boolean
}

const dash = <span className="text-gray-500">—</span>

function dateCell(value: string | null) {
  return value ? formatDateTimeText(value) : dash
}

// The "Deleted tickets" admin screen: a list of soft-deleted tickets with a
// Restore button per row. Follows AdminResourcePage's patterns (URL-backed
// page and search, same table look). Must render inside a <Suspense> boundary.
export default function DeletedTicketsPage() {
  const { params, update } = useAdminListParams([])

  const [refresh, setRefresh] = useState(0)
  const [result, setResult] = useState<ListResult | null>(null)
  const [toRestore, setToRestore] = useState<DeletedTicket | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState('')

  // The draft only wins while the URL still holds the value it was typed over.
  const [draft, setDraft] = useState<{ base: string; value: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchValue = draft && draft.base === params.search ? draft.value : params.search

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  function handleSearch(value: string) {
    setDraft({ base: params.search, value })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => update({ search: value.trim() }, 'replace'), SEARCH_DEBOUNCE_MS)
  }

  const key = JSON.stringify([params.page, params.search, refresh])

  useEffect(() => {
    const controller = new AbortController()
    listDeletedTickets({ page: params.page, search: params.search }, controller.signal)
      .then(data => setResult({ key, data }))
      .catch(err => {
        if (isAbortError(err)) return
        // 403 must not refetch: only a 401 ends the session (api.ts).
        if (isApiError(err) && err.status === 403) return setResult({ key, forbidden: true })
        console.error(err)
        setResult({ key, error: `Couldn't load deleted tickets. ${safeErrorMessage(err, 'Try again.')}` })
      })
    return () => controller.abort()
  }, [key, params.page, params.search])

  const data = result?.data
  const stale = !!result && result.key !== key
  const loadingFirst = !result || (!data && !result.error && !result.forbidden && stale)
  const error = result && !stale ? result.error : undefined
  const forbidden = result && !stale ? result.forbidden : undefined

  // Restoring the last row on the last page leaves an empty page behind.
  useEffect(() => {
    if (data && !stale && data.data.length === 0 && params.page > 1 && data.last_page < params.page) {
      update({ page: Math.max(1, data.last_page) }, 'replace')
    }
  }, [data, stale, params.page, update])

  function clearSearch() {
    setDraft(null)
    update({ search: '' })
  }

  async function handleRestore() {
    if (!toRestore) return
    const number = toRestore.ticket_number
    setRestoring(true)
    setRestoreError('')
    try {
      await restoreTicket(toRestore.id)
      toast(`Ticket ${number} restored`)
      setToRestore(null)
      setRefresh(n => n + 1)
    } catch (err) {
      if (isAlreadyRestored(err)) {
        toast(ALREADY_RESTORED_MESSAGE)
        setToRestore(null)
        setRefresh(n => n + 1)
      } else {
        // 403 and everything else: show the message in the dialog.
        setRestoreError(safeErrorMessage(err))
      }
    } finally {
      setRestoring(false)
    }
  }

  return (
    <AdminShell
      title="Deleted tickets"
      subtitle="Tickets a Section Head deleted. Restore one to put it back in the lists and reports."
      back
    >
      {() => (
        <>
          {!forbidden && (
            <div className="mb-4 flex flex-wrap items-end gap-3">
              <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium text-gray-500 sm:max-w-xs">
                Search
                <span className="relative">
                  <Search
                    size={14}
                    aria-hidden="true"
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="search"
                    value={searchValue}
                    onChange={e => handleSearch(e.target.value)}
                    placeholder="Search by ticket number"
                    className={`${input} pl-8`}
                  />
                </span>
              </label>
              {params.search && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="rounded pb-2 text-sm text-blue-600 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {forbidden ? (
            <div className="rounded-xl border border-gray-200 bg-white">
              <EmptyState
                icon={Lock}
                title="You don't have access to deleted tickets"
                description="Ask an administrator if you think this is wrong."
              />
            </div>
          ) : error ? (
            <ErrorState message={error} onRetry={() => setRefresh(n => n + 1)} />
          ) : loadingFirst ? (
            <TableSkeleton rows={8} columns={8} />
          ) : data ? (
            <>
              <div
                className={`overflow-x-auto rounded-xl border border-gray-200 bg-white transition-opacity ${
                  stale ? 'opacity-60' : ''
                }`}
                aria-busy={stale}
              >
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="border-b border-gray-200 bg-gray-50">
                    <tr>
                      {['Ticket no.', 'Status', 'Department', 'Requested', 'Deleted', 'Deleted by', 'Reason'].map(h => (
                        <th key={h} scope="col" className="px-4 py-3 text-left text-xs font-medium text-gray-500">
                          {h}
                        </th>
                      ))}
                      <th scope="col" className="px-4 py-3 text-right text-xs font-medium text-gray-500">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.data.length === 0 ? (
                      <tr>
                        <td colSpan={8}>
                          {params.search ? (
                            <EmptyState
                              icon={SearchX}
                              title="No deleted tickets match your search"
                              action={{ label: 'Clear filters', onClick: clearSearch }}
                            />
                          ) : (
                            <EmptyState icon={Inbox} title="No deleted tickets." />
                          )}
                        </td>
                      </tr>
                    ) : (
                      data.data.map(row => (
                        <tr key={row.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-medium text-gray-800">{row.ticket_number}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                (STATUS_STYLES[row.status] ?? STATUS_FALLBACK).badge
                              }`}
                            >
                              {statusLabel(row.status)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-700">{row.department || dash}</td>
                          <td className="px-4 py-3 text-gray-700">{dateCell(row.requested_at)}</td>
                          <td className="px-4 py-3 text-gray-700">{dateCell(row.deleted_at)}</td>
                          <td className="px-4 py-3 text-gray-700">{row.deleted_by_name || dash}</td>
                          <td className="px-4 py-3 text-gray-700">{row.delete_reason || dash}</td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setRestoreError('')
                                  setToRestore(row)
                                }}
                                aria-label={`Restore ticket ${row.ticket_number}`}
                                className={`${btnSecondary} ${btnSm}`}
                              >
                                Restore
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {data.last_page > 1 && (
                <Pagination
                  currentPage={data.current_page}
                  lastPage={data.last_page}
                  total={data.total}
                  noun="deleted tickets"
                  onPageChange={page => update({ page })}
                />
              )}
            </>
          ) : null}

          <ConfirmModal
            isOpen={!!toRestore}
            title={`Restore ticket ${toRestore?.ticket_number ?? ''}?`}
            message="It goes back to the lists, counts and reports with its old status and dates."
            confirmLabel="Restore"
            loadingLabel="Restoring…"
            loading={restoring}
            error={restoreError}
            onConfirm={handleRestore}
            onCancel={() => setToRestore(null)}
          />
        </>
      )}
    </AdminShell>
  )
}
