import Link from 'next/link';
import {
  NoticeBanner,
  PriorityBadge,
  StatusBadge,
} from '@/components/Badges';
import { TicketFiltersBar } from '@/components/TicketFilters';
import { requireUser } from '@/lib/auth';
import {
  CATEGORY_LABELS,
  formatRelativeDate,
  parseTicketFilters,
} from '@/lib/tickets';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@/lib/tickets';

interface TicketListRow {
  id: string;
  ticket_number: number;
  title: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  updated_at: string;
}

export default async function TicketsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase, user } = await requireUser();
  const sp = await searchParams;
  const filters = parseTicketFilters(sp);

  // ponytail: capped at 100 rows per view; add cursor pagination if volume grows.
  let query = supabase
    .from('tickets')
    .select('id, ticket_number, title, category, priority, status, updated_at')
    .eq('user_id', user.id)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (filters.status) query = query.eq('status', filters.status);
  if (filters.priority) query = query.eq('priority', filters.priority);
  if (filters.category) query = query.eq('category', filters.category);
  if (filters.q) {
    const clauses = [
      `title.ilike.%${filters.q}%`,
      `description.ilike.%${filters.q}%`,
    ];
    if (filters.ticketNumber !== null) {
      clauses.push(`ticket_number.eq.${filters.ticketNumber}`);
    }
    query = query.or(clauses.join(','));
  }

  const { data, error } = await query;
  const tickets = (data ?? []) as TicketListRow[];

  const bannerError =
    error?.message || (typeof sp.error === 'string' ? sp.error : undefined);
  const bannerNotice = typeof sp.notice === 'string' ? sp.notice : undefined;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            My Tickets
          </h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Track your open complaints and support requests.
          </p>
        </div>
        <Link
          href="/tickets/new"
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          New Ticket
        </Link>
      </div>

      <NoticeBanner error={bannerError} notice={bannerNotice} />
      <TicketFiltersBar action="/tickets" filters={filters} />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {tickets.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-600">
            No tickets found.{' '}
            <Link
              href="/tickets/new"
              className="font-medium text-slate-900 underline underline-offset-2"
            >
              Submit your first ticket
            </Link>
            .
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.map((ticket) => (
                <tr key={ticket.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link
                      href={`/tickets/${ticket.id}`}
                      className="font-medium text-slate-900 hover:underline"
                    >
                      <span className="mr-2 font-mono text-xs text-slate-500">
                        #{ticket.ticket_number}
                      </span>
                      {ticket.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {CATEGORY_LABELS[ticket.category]}
                  </td>
                  <td className="px-4 py-3">
                    <PriorityBadge priority={ticket.priority} />
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={ticket.status} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                    {formatRelativeDate(ticket.updated_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {tickets.length === 100 ? (
        <p className="mt-2 text-xs text-slate-500">
          Showing the 100 most recently updated tickets. Refine your filters to
          narrow results.
        </p>
      ) : null}
    </div>
  );
}
