// components/handlers/HelpRequestBanner.tsx
import { HandHelping } from 'lucide-react'
import { btnPrimary, btnSm } from '@/lib/styles'

/** "<lead> needs a hand: <note>" with an Accept button, for other eligible staff. */
export default function HelpRequestBanner({
  leadName,
  note,
  accepting,
  onAccept,
}: {
  leadName: string
  note?: string | null
  accepting: boolean
  onAccept: () => void
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900"
    >
      <p className="min-w-0 whitespace-pre-wrap break-words">
        <span className="font-medium">{leadName} needs a hand</span>
        {note ? `: ${note}` : ''}
      </p>
      <button type="button" onClick={onAccept} disabled={accepting} className={`${btnPrimary} ${btnSm} whitespace-nowrap`}>
        <HandHelping size={12} aria-hidden="true" />
        {accepting ? 'Accepting…' : 'Accept'}
      </button>
    </div>
  )
}
