import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  NoticeBanner,
  PriorityBadge,
  StatusBadge,
} from '@/components/Badges';
import { SubmitButton } from '@/components/SubmitButton';
import {
  addReplyAction,
  updateTicketByAdminAction,
  updateTicketStatusByUserAction,
} from '@/lib/actions';
import { requireUser } from '@/lib/auth';
import {
  CATEGORY_LABELS,
  PRIORITY_LABELS,
  STATUS_LABELS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  canUserChangeStatus,
  formatRelativeDate,
  isValidUuid,
} from '@/lib/tickets';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@/lib/tickets';

interface TicketDetail {
  id: string;
  ticket_number: number;
  title: string;
  description: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  user_id: string;
  created_at: string;
  updated_at: string;
  owner?: { email?: string; full_name?: string } | Array<{ email?: string; full_name?: string }>;
}

interface CommentRow {
  id: string;
  author_name: string;
  author_role: 'user' | 'admin';
  body: string;
  created_at: string;
}

function getOwnerLabel(owner: TicketDetail['owner']): string {
  const row = Array.isArray(owner) ? owner[0] : owner;
  if (!row) return 'Unknown';
  if (row.full_name?.trim() && row.email) {
    return `${row.full_name.trim()} (${row.email})`;
  }
  return row.email || row.full_name || 'Unknown';
}

export default async function TicketDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  if (!isValidUuid(id)) {
    notFound();
  }

  const { supabase, user, profile } = await requireUser();
  const isAdmin = profile.role === 'admin';

  const selectCols = isAdmin
    ? 'id, ticket_number, title, description, category, priority, status, user_id, created_at, updated_at, owner:profiles!tickets_user_id_fkey(email, full_name)'
    : 'id, ticket_number, title, description, category, priority, status, user_id, created_at, updated_at';

  const [{ data: ticketData, error: ticketError }, { data: commentsData }] =
    await Promise.all([
      supabase.from('tickets').select(selectCols).eq('id', id).single(),
      supabase
        .from('ticket_comments')
        .select('id, author_name, author_role, body, created_at')
        .eq('ticket_id', id)
        .order('created_at', { ascending: true }),
    ]);

  if (ticketError || !ticketData) {
    notFound();
  }

  const ticket = ticketData as unknown as TicketDetail;
  const comments = (commentsData ?? []) as CommentRow[];
  const isOwner = ticket.user_id === user.id;

  const canClose = !isAdmin && isOwner && canUserChangeStatus(ticket.status, 'closed');
  const canReopen = !isAdmin && isOwner && canUserChangeStatus(ticket.status, 'open');

  return (
    <div>
      <Link
        href={isAdmin ? '/admin' : '/tickets'}
        className="text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        &larr; {isAdmin ? 'Back to Dashboard' : 'Back to My Tickets'}
      </Link>

      <div className="mt-3">
        <NoticeBanner error={sp.error} notice={sp.notice} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-medium text-slate-500">
                #{ticket.ticket_number}
              </span>
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                {CATEGORY_LABELS[ticket.category]}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-semibold text-slate-900">
              {ticket.title}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Opened {formatRelativeDate(ticket.created_at)} &middot; Updated{' '}
              {formatRelativeDate(ticket.updated_at)}
            </p>

            <div className="mt-5 whitespace-pre-wrap border-t border-slate-100 pt-4 text-sm leading-relaxed text-slate-800">
              {ticket.description}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">
              Replies ({comments.length})
            </h2>

            <div className="mt-4 space-y-3">
              {comments.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No replies yet. Add a message below.
                </p>
              ) : (
                comments.map((comment) => {
                  const isSupport = comment.author_role === 'admin';
                  return (
                    <div
                      key={comment.id}
                      className={`rounded-lg border p-4 ${
                        isSupport
                          ? 'border-blue-200 bg-blue-50/50'
                          : 'border-slate-200 bg-slate-50/70'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {comment.author_name}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              isSupport
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {isSupport ? 'Support' : 'Requester'}
                          </span>
                        </div>
                        <span className="text-slate-500">
                          {formatRelativeDate(comment.created_at)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">
                        {comment.body}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            <form
              action={addReplyAction.bind(null, ticket.id)}
              className="mt-5 space-y-3 border-t border-slate-100 pt-5"
            >
              <label
                htmlFor="reply-body"
                className="block text-sm font-medium text-slate-700"
              >
                Add a reply
              </label>
              <textarea
                id="reply-body"
                name="body"
                rows={4}
                required
                minLength={1}
                maxLength={4000}
                placeholder="Write your update or question..."
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
              />
              <SubmitButton
                pendingText="Posting..."
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Post Reply
              </SubmitButton>
            </form>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">Details</h2>

            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Status</dt>
                <dd>
                  <StatusBadge status={ticket.status} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Priority</dt>
                <dd>
                  <PriorityBadge priority={ticket.priority} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Category</dt>
                <dd className="text-slate-900">
                  {CATEGORY_LABELS[ticket.category]}
                </dd>
              </div>
              {isAdmin ? (
                <div className="border-t border-slate-100 pt-2.5">
                  <dt className="text-xs text-slate-500">Requester</dt>
                  <dd className="mt-0.5 break-all text-slate-900">
                    {getOwnerLabel(ticket.owner)}
                  </dd>
                </div>
              ) : null}
            </dl>

            {isAdmin ? (
              <form
                action={updateTicketByAdminAction.bind(null, ticket.id)}
                className="mt-5 space-y-3 border-t border-slate-100 pt-4"
              >
                <div>
                  <label
                    htmlFor="admin-status"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Update status
                  </label>
                  <select
                    id="admin-status"
                    name="status"
                    defaultValue={ticket.status}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    {TICKET_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {STATUS_LABELS[status]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admin-priority"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Update priority
                  </label>
                  <select
                    id="admin-priority"
                    name="priority"
                    defaultValue={ticket.priority}
                    className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
                  >
                    {TICKET_PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>
                        {PRIORITY_LABELS[priority]}
                      </option>
                    ))}
                  </select>
                </div>

                <SubmitButton
                  pendingText="Updating..."
                  className="w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Save changes
                </SubmitButton>
              </form>
            ) : canClose || canReopen ? (
              <div className="mt-5 space-y-2 border-t border-slate-100 pt-4">
                {canClose ? (
                  <form
                    action={updateTicketStatusByUserAction.bind(
                      null,
                      ticket.id,
                    )}
                  >
                    <input type="hidden" name="status" value="closed" />
                    <SubmitButton
                      pendingText="Closing..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Close ticket
                    </SubmitButton>
                  </form>
                ) : null}
                {canReopen ? (
                  <form
                    action={updateTicketStatusByUserAction.bind(
                      null,
                      ticket.id,
                    )}
                  >
                    <input type="hidden" name="status" value="open" />
                    <SubmitButton
                      pendingText="Reopening..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    >
                      Reopen ticket
                    </SubmitButton>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    </div>
  );
}
