import { ChevronDown, Search } from 'lucide-react'
import type { Role } from '../types'

interface Props {
  role: Role
  onRoleChange: (role: Role) => void
}

export default function Topbar({ role, onRoleChange }: Props) {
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

      <div className="ml-auto flex items-center gap-3">
        <span className="rounded-full bg-brand-soft px-3.5 py-1.5 text-sm font-medium text-brand-dark">
          SULAV
        </span>
        <div className="relative">
          <select
            value={role}
            onChange={(e) => onRoleChange(e.target.value as Role)}
            aria-label="Switch role"
            className="appearance-none rounded-xl border border-line bg-white py-2 pl-3.5 pr-9 text-sm font-medium capitalize text-slate-800 outline-none transition-colors hover:border-slate-300 focus:border-brand cursor-pointer"
          >
            <option value="admin">Admin</option>
            <option value="teacher">Teacher</option>
            <option value="student">Student</option>
          </select>
          <ChevronDown
            size={15}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
          />
        </div>
      </div>
    </header>
  )
}
