'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin, requireUser } from './auth.ts';
import {
  buildNewReplyEmail,
  buildTicketCreatedAdminEmail,
  buildTicketCreatedUserEmail,
  buildTicketUpdatedEmail,
  parseAdminEmails,
  sendEmail,
} from './email.ts';
import { createClient, isSupabaseConfigured } from './supabase/server.ts';
import {
  canUserChangeStatus,
  isTicketPriority,
  isTicketStatus,
  isValidUuid,
  validateCommentInput,
  validateTicketInput,
} from './tickets.ts';
import type { TicketCategory, TicketPriority, TicketStatus } from './tickets.ts';

function getAppUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';
}

function redirectWith(
  path: string,
  key: 'error' | 'notice',
  message: string,
): never {
  const qs = new URLSearchParams({ [key]: message }).toString();
  redirect(`${path}?${qs}`);
}

function extractOwnerEmail(owner: unknown): string {
  if (!owner) return '';
  if (Array.isArray(owner)) {
    const first = owner[0] as { email?: unknown } | undefined;
    return typeof first?.email === 'string' ? first.email : '';
  }
  const obj = owner as { email?: unknown };
  return typeof obj.email === 'string' ? obj.email : '';
}

export async function loginAction(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) {
    redirectWith(
      '/login',
      'error',
      'Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.',
    );
  }

  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    redirectWith('/login', 'error', 'Email and password are required.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    redirectWith('/login', 'error', error?.message || 'Invalid credentials.');
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .single();

  redirect(profile?.role === 'admin' ? '/admin' : '/tickets');
}

export async function signupAction(formData: FormData): Promise<void> {
  if (!isSupabaseConfigured()) {
    redirectWith(
      '/signup',
      'error',
      'Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.',
    );
  }

  const fullName = String(formData.get('full_name') ?? '').trim().slice(0, 100);
  const email = String(formData.get('email') ?? '').trim();
  const password = String(formData.get('password') ?? '');

  if (!email || !email.includes('@')) {
    redirectWith('/signup', 'error', 'Please enter a valid email address.');
  }
  if (password.length < 6) {
    redirectWith(
      '/signup',
      'error',
      'Password must be at least 6 characters.',
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName },
    },
  });

  if (error) {
    redirectWith('/signup', 'error', error.message);
  }

  if (!data.session) {
    redirectWith(
      '/login',
      'notice',
      'Check your email to confirm your account, then sign in.',
    );
  }

  redirect('/tickets');
}

export async function logoutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect('/login');
}

export async function createTicketAction(formData: FormData): Promise<void> {
  const { supabase, user, profile } = await requireUser();

  const parsed = validateTicketInput({
    title: formData.get('title'),
    description: formData.get('description'),
    category: formData.get('category'),
    priority: formData.get('priority'),
  });

  if (!parsed.ok) {
    redirectWith('/tickets/new', 'error', parsed.error);
  }

  const { data: ticket, error } = await supabase
    .from('tickets')
    .insert({
      user_id: user.id,
      title: parsed.data.title,
      description: parsed.data.description,
      category: parsed.data.category,
      priority: parsed.data.priority,
      status: 'open',
    })
    .select('id, ticket_number, title, description, category, priority, status')
    .single();

  if (error || !ticket) {
    redirectWith(
      '/tickets/new',
      'error',
      error?.message || 'Failed to create ticket.',
    );
  }

  const appUrl = getAppUrl();
  const summary = {
    id: ticket.id as string,
    ticket_number: ticket.ticket_number as number,
    title: ticket.title as string,
    description: ticket.description as string,
    category: ticket.category as TicketCategory,
    priority: ticket.priority as TicketPriority,
    status: ticket.status as TicketStatus,
  };

  const adminEmails = parseAdminEmails(process.env.ADMIN_NOTIFICATION_EMAIL);
  await Promise.allSettled([
    sendEmail(buildTicketCreatedUserEmail(summary, profile.email, appUrl)),
    adminEmails.length > 0
      ? sendEmail(
          buildTicketCreatedAdminEmail(
            summary,
            profile.email,
            adminEmails,
            appUrl,
          ),
        )
      : Promise.resolve(),
  ]);

  revalidatePath('/tickets');
  revalidatePath('/admin');
  redirectWith(
    `/tickets/${summary.id}`,
    'notice',
    `Ticket #${summary.ticket_number} created.`,
  );
}

export async function addReplyAction(
  ticketId: string,
  formData: FormData,
): Promise<void> {
  const { supabase, user, profile } = await requireUser();

  if (!isValidUuid(ticketId)) {
    redirectWith('/tickets', 'error', 'Invalid ticket ID.');
  }

  const parsed = validateCommentInput(formData.get('body'));
  if (!parsed.ok) {
    redirectWith(`/tickets/${ticketId}`, 'error', parsed.error);
  }

  const isAdmin = profile.role === 'admin';
  const selectCols = isAdmin
    ? 'id, ticket_number, title, priority, status, user_id, owner:profiles!tickets_user_id_fkey(email)'
    : 'id, ticket_number, title, priority, status, user_id';

  const { data: ticket, error: ticketError } = await supabase
    .from('tickets')
    .select(selectCols)
    .eq('id', ticketId)
    .single();

  if (ticketError || !ticket) {
    redirectWith('/tickets', 'error', 'Ticket not found.');
  }

  const row = ticket as unknown as {
    id: string;
    ticket_number: number;
    title: string;
    priority: TicketPriority;
    status: TicketStatus;
    user_id: string;
    owner?: unknown;
  };

  const { error: insertError } = await supabase.from('ticket_comments').insert({
    ticket_id: ticketId,
    author_id: user.id,
    body: parsed.data,
  });

  if (insertError) {
    redirectWith(
      `/tickets/${ticketId}`,
      'error',
      insertError.message || 'Failed to post reply.',
    );
  }

  const recipients = isAdmin
    ? (() => {
        const ownerEmail = extractOwnerEmail(row.owner);
        return ownerEmail && ownerEmail !== profile.email ? [ownerEmail] : [];
      })()
    : parseAdminEmails(process.env.ADMIN_NOTIFICATION_EMAIL);

  if (recipients.length > 0) {
    const authorName =
      profile.full_name.trim() || profile.email.split('@')[0] || 'User';
    await sendEmail(
      buildNewReplyEmail(
        row,
        { authorName, authorRole: profile.role, body: parsed.data },
        recipients,
        getAppUrl(),
      ),
    );
  }

  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/tickets');
  revalidatePath('/admin');
  redirectWith(`/tickets/${ticketId}`, 'notice', 'Reply posted.');
}

export async function updateTicketStatusByUserAction(
  ticketId: string,
  formData: FormData,
): Promise<void> {
  const { supabase, user } = await requireUser();

  if (!isValidUuid(ticketId)) {
    redirectWith('/tickets', 'error', 'Invalid ticket ID.');
  }

  const nextStatus = String(formData.get('status') ?? '');
  if (!isTicketStatus(nextStatus)) {
    redirectWith(`/tickets/${ticketId}`, 'error', 'Invalid status.');
  }

  const { data: ticket, error: fetchError } = await supabase
    .from('tickets')
    .select('id, status, user_id')
    .eq('id', ticketId)
    .single();

  if (fetchError || !ticket || ticket.user_id !== user.id) {
    redirectWith('/tickets', 'error', 'Ticket not found.');
  }

  const currentStatus = ticket.status as TicketStatus;
  if (!canUserChangeStatus(currentStatus, nextStatus)) {
    redirectWith(
      `/tickets/${ticketId}`,
      'error',
      'That status change is not allowed.',
    );
  }

  const { error: updateError } = await supabase
    .from('tickets')
    .update({ status: nextStatus })
    .eq('id', ticketId)
    .eq('user_id', user.id);

  if (updateError) {
    redirectWith(
      `/tickets/${ticketId}`,
      'error',
      updateError.message || 'Failed to update ticket.',
    );
  }

  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/tickets');
  revalidatePath('/admin');
  redirectWith(
    `/tickets/${ticketId}`,
    'notice',
    nextStatus === 'closed' ? 'Ticket closed.' : 'Ticket reopened.',
  );
}

export async function updateTicketByAdminAction(
  ticketId: string,
  formData: FormData,
): Promise<void> {
  const { supabase } = await requireAdmin();

  if (!isValidUuid(ticketId)) {
    redirectWith('/admin', 'error', 'Invalid ticket ID.');
  }

  const nextStatus = String(formData.get('status') ?? '');
  const nextPriority = String(formData.get('priority') ?? '');
  if (!isTicketStatus(nextStatus) || !isTicketPriority(nextPriority)) {
    redirectWith(`/tickets/${ticketId}`, 'error', 'Invalid status or priority.');
  }

  const { data: ticket, error: fetchError } = await supabase
    .from('tickets')
    .select(
      'id, ticket_number, title, status, priority, owner:profiles!tickets_user_id_fkey(email)',
    )
    .eq('id', ticketId)
    .single();

  if (fetchError || !ticket) {
    redirectWith('/admin', 'error', 'Ticket not found.');
  }

  const row = ticket as unknown as {
    id: string;
    ticket_number: number;
    title: string;
    status: TicketStatus;
    priority: TicketPriority;
    owner?: unknown;
  };

  const statusChanged = row.status !== nextStatus;
  const priorityChanged = row.priority !== nextPriority;
  if (!statusChanged && !priorityChanged) {
    redirectWith(`/tickets/${ticketId}`, 'notice', 'No changes to save.');
  }

  const { error: updateError } = await supabase
    .from('tickets')
    .update({ status: nextStatus, priority: nextPriority })
    .eq('id', ticketId);

  if (updateError) {
    redirectWith(
      `/tickets/${ticketId}`,
      'error',
      updateError.message || 'Failed to update ticket.',
    );
  }

  const ownerEmail = extractOwnerEmail(row.owner);
  if (ownerEmail) {
    await sendEmail(
      buildTicketUpdatedEmail(
        { ...row, status: nextStatus, priority: nextPriority },
        {
          oldStatus: statusChanged ? row.status : undefined,
          newStatus: statusChanged ? nextStatus : undefined,
          oldPriority: priorityChanged ? row.priority : undefined,
          newPriority: priorityChanged ? nextPriority : undefined,
        },
        ownerEmail,
        getAppUrl(),
      ),
    );
  }

  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/admin');
  revalidatePath('/tickets');
  redirectWith(`/tickets/${ticketId}`, 'notice', 'Ticket updated.');
}
