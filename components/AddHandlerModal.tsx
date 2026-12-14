// components/AddHandlerModal.tsx
'use client'

import { useState, useEffect, useMemo } from 'react'
import { Check, Search, UserPlus } from 'lucide-react'
import { getEmployees, Employee } from '@/lib/employees'
import { getErrorMessage, isAbortError } from '@/lib/api'
import { btnPrimary, btnSecondary } from '@/lib/styles'
import Modal from '@/components/ui/Modal'
import Avatar from '@/components/ui/Avatar'
import ErrorState from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'

interface Props {
  isOpen: boolean
  ticketId: number | null
  /** The handling department's staff are offered. */
  departmentId: number
  /** The lead and the current buddies are left out of the list. */
  handlerIds: number[]
  /** The buddy cap is reached: nobody can be added. */
  atCap?: boolean
  capHint?: string
  onClose: () => void
  /** Adds the person. Throw to keep the dialog open; the message is shown inline. */
  onAdd: (ticketId: number, employee: Employee) => Promise<void>
}

/** Section Heads only: pick department staff to add as a handler. Mount-on-open. */
export default function AddHandlerModal({ isOpen, ticketId, ...rest }: Props) {
  if (!isOpen || ticketId == null) return null
  return <Dialog key={ticketId} ticketId={ticketId} {...rest} />
}

function Dialog({
  ticketId,
  departmentId,
  handlerIds,
  atCap = false,
  capHint,
  onClose,
  onAdd,
}: Omit<Props, 'isOpen' | 'ticketId'> & { ticketId: number }) {
  const [search, setSearch] = useState('')
  const [employees, setEmployees] = useState<Employee[]>([])
  const [selected, setSelected] = useState<Employee | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [adding, setAdding] = useState(false)
  const [banner, setBanner] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getEmployees(departmentId, controller.signal)
      .then(res => setEmployees(res.result.users || []))
      .catch(err => {
        if (isAbortError(err)) return
        console.error(err)
        setLoadError("Couldn't load the department's staff.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [departmentId, reloadToken])

  function retryLoad() {
    setLoadError('')
    setLoading(true)
    setReloadToken(t => t + 1)
  }

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    const open = employees.filter(e => !handlerIds.includes(e.id))
    if (!term) return open
    return open.filter(
      e =>
        `${e.first_name} ${e.last_name}`.toLowerCase().includes(term) ||
        (e.designation ?? '').toLowerCase().includes(term)
    )
  }, [search, employees, handlerIds])

  async function handleAdd() {
    if (!selected || atCap) return
    setAdding(true)
    setBanner('')
    try {
      await onAdd(ticketId, selected)
      onClose()
    } catch (err) {
      console.error(err)
      setBanner(getErrorMessage(err, "Couldn't add the handler. Try again."))
    } finally {
      setAdding(false)
    }
  }

  return (
    <Modal
      isOpen
      // A request is in flight: don't let Escape / X / backdrop dismiss it
      onClose={adding ? () => {} : onClose}
      title="Add handler"
      closeOnBackdrop={!adding}
      panelClassName="h-[600px] max-h-[90dvh]"
      bodyClassName="px-3 py-2"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={adding} className={btnSecondary}>
            Cancel
          </button>
          <button type="button" onClick={handleAdd} disabled={!selected || adding || atCap} className={btnPrimary}>
            <UserPlus size={14} aria-hidden="true" />
            {adding ? 'Adding…' : 'Add'}
          </button>
        </>
      }
    >
      <p className="px-3 pb-2 text-sm text-gray-500">
        The person joins as a helper, with the same rights as the lead.
      </p>

      {atCap && (
        <p role="status" className="mx-3 mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {capHint}
        </p>
      )}
      {banner && (
        <p role="alert" className="mx-3 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {banner}
        </p>
      )}

      <div className="px-3 pb-2">
        <div className="flex items-center gap-2 border border-gray-300 rounded-lg px-3 py-2 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/30">
          <Search size={16} className="flex-shrink-0 text-gray-400" aria-hidden="true" />
          <input
            type="text"
            aria-label="Search employees"
            placeholder="Search by name or designation"
            value={search}
            onChange={e => setSearch(e.target.value)}
            disabled={atCap}
            className="flex-1 text-sm outline-none"
            autoFocus
          />
        </div>
      </div>

      {loading ? (
        <div role="status" aria-busy="true" className="space-y-2 px-3 py-2">
          <span className="sr-only">Loading employees…</span>
          {[0, 1, 2, 3, 4].map(i => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="px-3 py-2">
          <ErrorState message={loadError} onRetry={retryLoad} />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-center text-gray-500 text-sm py-6">No employees found</p>
      ) : (
        filtered.map(emp => (
          <button
            key={emp.id}
            type="button"
            onClick={() => setSelected(emp)}
            disabled={atCap}
            aria-pressed={selected?.id === emp.id}
            className={`w-full flex focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 items-center gap-3 px-3 py-2.5 rounded-lg text-left transition disabled:opacity-50 ${
              selected?.id === emp.id
                ? 'bg-blue-50 border border-blue-400'
                : 'hover:bg-gray-50 border border-transparent'
            }`}
          >
            <Avatar firstName={emp.first_name} lastName={emp.last_name} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800 truncate">
                {emp.first_name} {emp.last_name}
              </p>
              <p className="text-xs text-gray-500 truncate">{emp.designation}</p>
            </div>
            {selected?.id === emp.id && <Check size={16} className="flex-shrink-0 text-blue-600" aria-hidden="true" />}
          </button>
        ))
      )}
    </Modal>
  )
}
