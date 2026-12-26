import { useState, useMemo } from 'react';
import { ALERT_CATEGORY_OPTIONS, type AlertReminderDraft } from '../types';

interface AlertHistoryTableProps {
  items: AlertReminderDraft[];
}

const PAGE_SIZE = 10;

export default function AlertHistoryTable({ items }: AlertHistoryTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.student_name.toLowerCase().includes(q) ||
        (item.recipient_email ?? '').toLowerCase().includes(q) ||
        (item.recipient_phone ?? '').toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const da = new Date(a.sent_at ?? a.updated_at).getTime();
      const db = new Date(b.sent_at ?? b.updated_at).getTime();
      return sortOrder === 'newest' ? db - da : da - db;
    });
  }, [items, searchTerm, statusFilter, categoryFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginated = filteredItems.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(1);
          }}
          placeholder="Search student, teacher, email, phone, or subject..."
          className="min-w-[240px] flex-1 rounded-md border border-line bg-white px-3 py-2 text-sm focus:outline-none"
        />

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-line bg-white px-3 py-2 text-xs text-gray-700"
        >
          <option value="all">All Statuses</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
          <option value="cancelled">Cancelled</option>
          <option value="rejected">Dismissed</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-line bg-white px-3 py-2 text-xs text-gray-700"
        >
          <option value="all">All Categories</option>
          {ALERT_CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort order"
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
          className="rounded-md border border-line bg-white px-3 py-2 text-xs text-gray-700"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
        </select>
      </div>

      {paginated.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          No alert history records match your filters.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-page text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Subject</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-white">
              {paginated.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">
                      {item.student_name}
                    </p>
                    <p className="text-xs text-gray-500">
                      {item.recipient_email}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-gray-600">
                    {item.recipient_role ?? 'student'}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-600">
                    {item.category.replace(/_/g, ' ')}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{item.subject}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        item.status === 'sent'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'failed'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {item.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    {new Date(
                      item.sent_at ?? item.updated_at
                    ).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-gray-600">
          <span>
            Page {safePage} of {totalPages} ({filteredItems.length} total)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-line bg-white px-3 py-1 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-line bg-white px-3 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}