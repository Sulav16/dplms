import type { AlertReminderDraft } from '../types';

interface AlertHistoryTableProps {
  items: AlertReminderDraft[];
}

export default function AlertHistoryTable({ items }: AlertHistoryTableProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line bg-page p-8 text-center text-sm text-gray-500">
        No sent or dismissed alerts recorded yet.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-page text-xs uppercase text-gray-500">
          <tr>
            <th className="px-4 py-3">Student</th>
            <th className="px-4 py-3">Rule</th>
            <th className="px-4 py-3">Subject</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Date</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line bg-white">
          {items.map((item) => (
            <tr key={item.id}>
              <td className="px-4 py-3 font-medium text-gray-900">
                {item.student_name}
              </td>
              <td className="px-4 py-3 text-xs text-gray-600">
                {item.rule_type.replace('_', ' ')}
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
                {new Date(item.sent_at ?? item.updated_at).toLocaleDateString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}