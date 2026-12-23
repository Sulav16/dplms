import { useState, useMemo } from 'react';
import type { AlertReminderDraft } from '../types';

interface AlertHistoryTableProps {
  items: AlertReminderDraft[];
  onSendBulkEmail?: (items: AlertReminderDraft[]) => void;
  isSendingBulk?: boolean;
  onBulkEmailComplete?: () => void;
}

export default function AlertHistoryTable({
  items,
  onSendBulkEmail,
  isSendingBulk = false,
  onBulkEmailComplete,
}: AlertHistoryTableProps) {
  const [searchTerm, setSearchTerm] = useState('');

  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) return items;
    const lowerSearch = searchTerm.toLowerCase();
    return items.filter(
      (item) =>
        item.student_name.toLowerCase().includes(lowerSearch) ||
        (item.recipient_email ?? '').toLowerCase().includes(lowerSearch) ||
        (item.recipient_phone ?? '').toString().includes(lowerSearch)
    );
  }, [items, searchTerm]);

  const studentGroups = useMemo(() => {
    const groups: Record<string, AlertReminderDraft[]> = {};
    filteredItems.forEach((item) => {
      if (!groups[item.student_id]) {
        groups[item.student_id] = [];
      }
      groups[item.student_id].push(item);
    });
    return groups;
  }, [filteredItems]);

  const handleBulkEmail = (studentId: string) => {
    const groupItems = studentGroups[studentId];
    if (onSendBulkEmail && groupItems.length > 0) {
      onSendBulkEmail(groupItems);
    }
  };

  const handleBulkEmailAll = () => {
    if (onSendBulkEmail && filteredItems.length > 0) {
      onSendBulkEmail(filteredItems);
    }
    onBulkEmailComplete?.();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-sm">
          <input
            id="history-search"
            name="historySearch"
            type="text"
            placeholder="Search by student name, email, or phone..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-md border border-line bg-white px-3 py-2 pr-10 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-brand"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex gap-2">
          {onSendBulkEmail && filteredItems.length > 0 && (
            <button
              type="button"
              onClick={handleBulkEmailAll}
              disabled={isSendingBulk || filteredItems.length === 0}
              className="flex items-center gap-2 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSendingBulk
                ? 'Sending...'
                : `Send Bulk Email (${filteredItems.length})`}
            </button>
          )}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
          {searchTerm
            ? 'No matching alerts found.'
            : 'No sent or dismissed alerts recorded yet.'}
        </div>
      ) : (
        <>
          {searchTerm && Object.keys(studentGroups).length > 1 && (
            <div className="text-xs text-gray-500">
              Found in {Object.keys(studentGroups).length} students
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-page text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Rule</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Date</th>
                  {onSendBulkEmail && (
                    <th className="px-4 py-3">
                      <span className="sr-only">Actions</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-white">
                {filteredItems.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-gray-900">
                      {item.student_name}
                    </td>
                    <td className="px-4 py-3 text-xs text-gray-600">
                      {item.rule_type.replace(/_/g, ' ')}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{item.subject}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          item.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-800'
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
                    {onSendBulkEmail && (
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleBulkEmail(item.student_id)}
                          disabled={isSendingBulk}
                          className="rounded-md border border-brand bg-white px-2.5 py-1 text-xs font-medium text-brand hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-50"
                          title={`Send email for ${item.student_name}`}
                        >
                          Email
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}