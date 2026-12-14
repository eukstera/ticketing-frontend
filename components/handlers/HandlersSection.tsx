// components/handlers/HandlersSection.tsx
import { HandHelping, LogOut, UserPlus, X } from 'lucide-react'
import { btnSecondary, btnSm, btnTint, badgeBase } from '@/lib/styles'
import type { Handler, HelpRequest } from '@/types'

interface Props {
  handlers: Handler[]
  /** The signed-in user's id: their own buddy chip says "Leave" instead of a remove (x). */
  currentUserId?: number | null
  /** Section Heads: remove buddies, add handlers. */
  canManage: boolean
  /** Add handler is disabled (with a hint) at the cap. */
  atCap: boolean
  capHint: string
  /** The lead can ask for help (no request open yet). */
  canAsk: boolean
  /** The open request, shown to the lead as "Waiting for a helper…". */
  waitingRequest: HelpRequest | null
  /** A request is running; every button waits. */
  busy: boolean
  onAsk: () => void
  onCancelRequest: () => void
  onAdd: () => void
  onRemove: (handler: Handler) => void
  onLeave: (handler: Handler) => void
}

/** The ticket's handlers: the lead first, then the buddies, with the help-request controls. */
export default function HandlersSection({
  handlers,
  currentUserId,
  canManage,
  atCap,
  capHint,
  canAsk,
  waitingRequest,
  busy,
  onAsk,
  onCancelRequest,
  onAdd,
  onRemove,
  onLeave,
}: Props) {
  const lead = handlers.filter(h => h.role === 'lead')
  const buddies = handlers.filter(h => h.role === 'buddy')
  const ordered = [...lead, ...buddies]

  if (ordered.length === 0 && !canAsk && !waitingRequest && !canManage) return null

  return (
    <section aria-labelledby="handlers-heading" className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="handlers-heading" className="text-sm font-semibold text-gray-800">
          Handlers
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {canAsk && (
            <button type="button" onClick={onAsk} disabled={busy} className={`${btnTint} ${btnSm} whitespace-nowrap`}>
              <HandHelping size={12} aria-hidden="true" />
              Ask for help
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={onAdd}
              disabled={busy || atCap}
              aria-describedby={atCap ? 'handlers-cap-hint' : undefined}
              className={`${btnSecondary} ${btnSm} whitespace-nowrap`}
            >
              <UserPlus size={12} aria-hidden="true" />
              Add handler
            </button>
          )}
        </div>
      </div>

      {ordered.length === 0 ? (
        <p className="text-sm text-gray-500">No one is handling this ticket yet.</p>
      ) : (
        <ul aria-label="Handlers" className="flex flex-wrap gap-2">
          {ordered.map(h => {
            const mine = h.id === currentUserId
            const isLead = h.role === 'lead'
            return (
              <li
                key={h.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 py-1 pl-3 pr-2 text-sm text-gray-700"
              >
                <span>{h.name}</span>
                {isLead && <span className={`${badgeBase} bg-blue-100 text-blue-800`}>Lead</span>}
                {!isLead && mine && (
                  <button
                    type="button"
                    onClick={() => onLeave(h)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded text-xs text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                  >
                    <LogOut size={12} aria-hidden="true" />
                    Leave
                  </button>
                )}
                {!isLead && !mine && canManage && (
                  <button
                    type="button"
                    onClick={() => onRemove(h)}
                    disabled={busy}
                    aria-label={`Remove ${h.name}`}
                    className="rounded-full p-1 text-gray-500 hover:bg-gray-200 hover:text-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {canManage && atCap && (
        <p id="handlers-cap-hint" className="mt-2 text-xs text-gray-500">
          {capHint}
        </p>
      )}

      {waitingRequest && (
        <p
          role="status"
          className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-900"
        >
          <span>Waiting for a helper…</span>
          <button
            type="button"
            onClick={onCancelRequest}
            disabled={busy}
            className="rounded text-xs text-violet-900 underline hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 disabled:opacity-50"
          >
            Cancel
          </button>
        </p>
      )}
    </section>
  )
}
