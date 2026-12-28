import Link from 'next/link';
import {
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
} from '@/lib/tickets';
import type { TicketFilters } from '@/lib/tickets';

export function TicketFiltersBar({
  action,
  filters,
}: {
  action: '/tickets' | '/admin';
  filters: TicketFilters;
}) {
  const hasFilters = Boolean(
    filters.q || filters.status || filters.priority || filters.category,
  );

  return (
    <form
      method="GET"
      action={action}
      className="mb-4 grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-[1fr_150px_140px_160px_auto]"
    >
      <input
        type="search"
        name="q"
        defaultValue={filters.q}
        placeholder="Search title, description, or #1001"
        aria-label="Search tickets"
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
      />
      <select
        name="status"
        defaultValue={filters.status}
        aria-label="Filter by status"
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
      >
        <option value="">All statuses</option>
        {TICKET_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
      <select
        name="priority"
        defaultValue={filters.priority}
        aria-label="Filter by priority"
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
      >
        <option value="">All priorities</option>
        {TICKET_PRIORITIES.map((priority) => (
          <option key={priority} value={priority}>
            {PRIORITY_LABELS[priority]}
          </option>
        ))}
      </select>
      <select
        name="category"
        defaultValue={filters.category}
        aria-label="Filter by category"
        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
      >
        <option value="">All categories</option>
        {TICKET_CATEGORIES.map((category) => (
          <option key={category} value={category}>
            {CATEGORY_LABELS[category]}
          </option>
        ))}
      </select>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          className="cursor-pointer rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Filter
        </button>
        {hasFilters ? (
          <Link
            href={action}
            className="rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
