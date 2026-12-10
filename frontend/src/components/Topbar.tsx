import { Search } from 'lucide-react'
import type { Role } from '../types'

interface Props {
  role: Role
  onRoleChange: (role: Role) => void
}

export default function Topbar({ role, onRoleChange }: Props) {
  return (
    <header className="flex items-center gap-3 border-b border-line bg-white px-6 py-3">
      <div className="relative max-w-md flex-1">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          placeholder="Search students, courses, fees..."
          className="w-full rounded-lg border border-line bg-page py-2 pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
      </div>

      <div className="ml-auto flex items-center gap-3">
        <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-medium text-brand">
          Institute Code: SULAV
        </span>
        <select
          value={role}
          onChange={(e) => onRoleChange(e.target.value as Role)}
          aria-label="Switch role"
          className="rounded-lg border border-line bg-white px-3 py-2 text-sm capitalize outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
        >
          <option value="admin">admin</option>
          <option value="teacher">teacher</option>
          <option value="student">student</option>
        </select>
      </div>
    </header>
  )
}
