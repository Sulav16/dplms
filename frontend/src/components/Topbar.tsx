import { LogOut, Search, ShieldCheck } from 'lucide-react'
import type { Role } from '../types'

interface Props {
  role: Role
  instituteId: string
  onLogout: () => void
}

export default function Topbar({ role, instituteId, onLogout }: Props) {
  return (
    <header className="flex items-center gap-4 border-b border-line bg-white px-6 py-3.5">
      <div className="relative max-w-md flex-1">
        <Search
          size={16}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <input
          type="search"
          placeholder="Search students, courses, fees..."
          className="w-full rounded-xl border border-line bg-page py-2 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-all focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
        />
      </div>

      <div className="ml-auto flex items-center gap-2.5">
        <span className="rounded-full bg-brand-soft px-3.5 py-1.5 text-sm font-medium text-brand-dark">
          {instituteId}
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-page px-3 py-1.5 text-sm font-medium capitalize text-slate-800">
          <ShieldCheck size={15} className="text-brand-dark" />
          {role}
        </span>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
        >
          <LogOut size={15} />
          Sign out
        </button>
      </div>
    </header>
  )
}
