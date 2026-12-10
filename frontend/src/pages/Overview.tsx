import type { ComponentType } from 'react'
import { GraduationCap, UserCheck, Banknote, BookOpen } from 'lucide-react'

type IconType = ComponentType<{ size?: number }>

// Mock data: replace with Supabase queries later.
const kpis: { label: string; value: string; note: string; icon: IconType }[] = [
  { label: 'Total Students', value: '1,248', note: '+32 this month', icon: GraduationCap },
  { label: 'Total Instructors', value: '64', note: '+2 this month', icon: UserCheck },
  { label: 'Total Revenue', value: 'Rs. 48.6 L', note: '+8.4% vs last month', icon: Banknote },
  { label: 'Total Courses', value: '37', note: '3 new this term', icon: BookOpen },
]

export default function Overview() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Good Morning, Sangroula!</h1>
        <p className="mt-1 text-sm text-gray-500">Here is what is happening at your institute today.</p>
      </div>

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
