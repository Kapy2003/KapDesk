import Link from 'next/link';
import {
  NoticeBanner,
  PriorityBadge,
  StatusBadge,
} from '@/components/Badges';
import { TicketFiltersBar } from '@/components/TicketFilters';
import { requireAdmin } from '@/lib/auth';
import {
  CATEGORY_LABELS,
  formatRelativeDate,
  parseTicketFilters,
  summarizeKpis,
} from '@/lib/tickets';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@/lib/tickets';

interface AdminTicketRow {
  id: string;
  ticket_number: number;
  title: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  updated_at: string;
  owner?: { email?: string } | Array<{ email?: string }>;
}

function getEmail(owner: AdminTicketRow['owner']): string {
  const row = Array.isArray(owner) ? owner[0] : owner;
  return row?.email || '—';
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const filters = parseTicketFilters(sp);

  // ponytail: counts computed in JS; switch to a Postgres group-by RPC past ~10k tickets.
  const kpiPromise = supabase.from('tickets').select('status, priority');

  // ponytail: capped at 100 rows per view; add cursor pagination if volume grows.
  let listQuery = supabase
    .from('tickets')
    .select(
      'id, ticket_number, title, category, priority, status, updated_at, owner:profiles!tickets_user_id_fkey(email)',
    )
    .order('updated_at', { ascending: false })
    .limit(100);

  if (filters.status) listQuery = listQuery.eq('status', filters.status);
  if (filters.priority) listQuery = listQuery.eq('priority', filters.priority);
  if (filters.category) listQuery = listQuery.eq('category', filters.category);
  if (filters.q) {
    const clauses = [
      `title.ilike.%${filters.q}%`,
      `description.ilike.%${filters.q}%`,
    ];
    if (filters.ticketNumber !== null) {
      clauses.push(`ticket_number.eq.${filters.ticketNumber}`);
    }
    listQuery = listQuery.or(clauses.join(','));
  }

  const [{ data: allRows }, { data: listRows, error }] = await Promise.all([
    kpiPromise,
    listQuery,
  ]);

  const kpis = summarizeKpis(
    (allRows ?? []) as Array<{ status: TicketStatus; priority: TicketPriority }>,
  );
  const tickets = (listRows ?? []) as unknown as AdminTicketRow[];

  const bannerError =
    error?.message || (typeof sp.error === 'string' ? sp.error : undefined);
  const bannerNotice = typeof sp.notice === 'string' ? sp.notice : undefined;

  const cards = [
    { label: 'Total', value: kpis.total, accent: 'text-slate-900' },
    { label: 'Open', value: kpis.open, accent: 'text-blue-700' },
    { label: 'In Progress', value: kpis.in_progress, accent: 'text-amber-700' },
    { label: 'Resolved', value: kpis.resolved, accent: 'text-emerald-700' },
    { label: 'Closed', value: kpis.closed, accent: 'text-slate-600' },
    {
      label: 'Urgent Active',
      value: kpis.urgentOpen,
      accent: kpis.urgentOpen > 0 ? 'text-red-700' : 'text-slate-600',
    },
  ];

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Admin Dashboard
        </h1>
        <p className="mt-0.5 text-sm text-slate-600">
          Review, prioritize, and respond to all customer tickets.
        </p>
      </div>

      <NoticeBanner error={bannerError} notice={bannerNotice} />

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3"
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className={`mt-1 text-2xl font-semibold ${card.accent}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <TicketFiltersBar action="/admin" filters={filters} />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        {tickets.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-slate-600">
            No tickets match the current filters.
          </div>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Ticket</th>
                <th className="px-4 py-3">Requester</th>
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
                    {getEmail(ticket.owner)}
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
