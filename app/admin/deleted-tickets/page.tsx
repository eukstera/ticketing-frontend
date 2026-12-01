import { Suspense } from 'react'
import DeletedTicketsPage from '@/components/admin/DeletedTicketsPage'
import { TableSkeleton } from '@/components/ui/Skeleton'

// useSearchParams (inside DeletedTicketsPage) needs a Suspense boundary.
export default function Page() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 sm:px-6 py-6"><TableSkeleton rows={8} columns={8} /></div>}>
      <DeletedTicketsPage />
    </Suspense>
  )
}
