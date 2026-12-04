import RequesterEmail from '@/components/ui/RequesterEmail'
import { btnSecondary, btnSm } from '@/lib/styles'

/**
 * The requester's email (or "No email provided") with the edit action next to it:
 * an "Add email" button when there is none, a small "Change" link when there is.
 * Nothing extra is shown unless `onEdit` is given.
 */
export default function RequesterEmailEdit({
  email,
  onEdit,
}: {
  email: string | null | undefined
  onEdit?: () => void
}) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <RequesterEmail email={email} />
      {onEdit && email && (
        <button
          type="button"
          onClick={onEdit}
          aria-label="Change requester email"
          className="rounded text-xs text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Change
        </button>
      )}
      {onEdit && !email && (
        <button type="button" onClick={onEdit} className={`${btnSecondary} ${btnSm} whitespace-nowrap`}>
          Add email
        </button>
      )}
    </span>
  )
}
