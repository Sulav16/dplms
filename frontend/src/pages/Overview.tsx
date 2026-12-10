import { useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { GraduationCap, UserCheck, Banknote, BookOpen } from 'lucide-react'
import { getOverview } from '../services/api'
import type { OverviewData } from '../services/api'
import type { Role } from '../types'

type IconType = ComponentType<{ size?: number }>

interface Props {
  role: Role
}

export default function Overview({ role }: Props) {
  const [data, setData] = useState<OverviewData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getOverview(role)
      .then((d) => {
        if (!cancelled) {
          setData(d)
          setError(null)
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message)
      })
    return () => {
      cancelled = true
    }
  }, [role])

  // Show "..." while loading and "-" if the request failed.
  const show = (n: number | undefined) => (n !== undefined ? n.toLocaleString() : error ? '-' : '...')

  const kpis: { label: string; value: string; note: string; icon: IconType }[] = [
    { label: 'Total Students', value: show(data?.total_students), note: 'Live from database', icon: GraduationCap },
    { label: 'Total Instructors', value: show(data?.total_instructors), note: 'Live from database', icon: UserCheck },
    // No revenue endpoint yet, so this card is still mock data.
    { label: 'Total Revenue', value: 'Rs. 48.6 L', note: 'Mock data', icon: Banknote },
    { label: 'Total Courses', value: show(data?.total_courses), note: 'Live from database', icon: BookOpen },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Good Morning, Sangroula!</h1>
        <p className="mt-1 text-sm text-gray-500">Here is what is happening at your institute today.</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Could not load live numbers: {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map(({ label, value, note, icon: Icon }) => (
          <div key={label} className="rounded-xl border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm text-gray-500">{label}</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Icon size={18} />
              </span>
            </div>
            <p className="mt-3 text-2xl font-semibold">{value}</p>
            <p className="mt-1 text-xs text-gray-500">{note}</p>
          </div>
        ))}
      </div>
    </div>
  )
}