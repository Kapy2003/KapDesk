'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAppConfigured, requireAdmin, requireUser } from './auth.ts';
import { query } from './db.ts';
import {
  buildNewReplyEmail,
  buildTicketCreatedAdminEmail,
  buildTicketCreatedUserEmail,
  buildTicketUpdatedEmail,
  parseAdminEmails,
  sendEmail,
} from './email.ts';
import {
  SESSION_COOKIE_NAME,
  getAppUrl,
  getSessionSecret,
  hashPassword,
  sessionCookieOptions,
  signSessionToken,
  verifyPassword,
} from './session.ts';
import {
  canUserChangeStatus,
  isTicketPriority,
  isTicketStatus,
  isValidUuid,
  validateCommentInput,
  validateTicketInput,
} from './tickets.ts';
import type {
  TicketCategory,
  TicketPriority,
  TicketStatus,
  UserRole,
} from './tickets.ts';

function redirectWith(
  path: string,
  key: 'error' | 'notice',
  message: string,
): never {
  const qs = new URLSearchParams({ [key]: message }).toString();
  redirect(`${path}?${qs}`);
}

async function setSessionCookie(userId: string, role: UserRole): Promise<void> {
  const token = signSessionToken(userId, role, getSessionSecret());
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, sessionCookieOptions());
}

export async function loginAction(formData: FormData): Promise<void> {
  if (!isAppConfigured()) {
    redirectWith(
      '/login',
      'error',
      'Configure DATABASE_URL and SESSION_SECRET (16+ chars).',
    );
  }

  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  const password = String(formData.get('password') ?? '');
  if (!email || !password) {
    redirectWith('/login', 'error', 'Email and password are required.');
  }

  const { rows } = await query<{
    id: string;
    password_hash: string;
    role: UserRole;
  }>(
    `select id, password_hash, role from kapydesk.users where email = $1`,
    [email],
  );
  const user = rows[0];
  if (!user || !verifyPassword(password, user.password_hash)) {
    redirectWith('/login', 'error', 'Invalid email or password.');
  }

  await setSessionCookie(user.id, user.role);
  redirect(user.role === 'admin' ? '/admin' : '/tickets');
}

export async function signupAction(formData: FormData): Promise<void> {
  if (!isAppConfigured()) {
    redirectWith(
      '/signup',
      'error',
      'Configure DATABASE_URL and SESSION_SECRET (16+ chars).',
    );
  }

  const fullName = String(formData.get('full_name') ?? '').trim().slice(0, 100);
  const email = String(formData.get('email') ?? '').trim().toLowerCase();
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

  let newUserId: string;
  try {
    const { rows } = await query<{ id: string }>(
      `insert into kapydesk.users (email, password_hash, full_name, role)
       values ($1, $2, $3, 'user')
       returning id`,
      [email, hashPassword(password), fullName],
    );
    newUserId = rows[0].id;
  } catch (err) {
    const pgErr = err as { code?: string };
    if (pgErr.code === '23505') {
      redirectWith(
        '/signup',
        'error',
        'An account with that email already exists.',
      );
    }
    throw err;
  }

  await setSessionCookie(newUserId, 'user');
  redirect('/tickets');
}

export async function logoutAction(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect('/login');
}

export async function createTicketAction(formData: FormData): Promise<void> {
  const { profile } = await requireUser();

  const parsed = validateTicketInput({
    title: formData.get('title'),
    description: formData.get('description'),
    category: formData.get('category'),
    priority: formData.get('priority'),
  });

  if (!parsed.ok) {
    redirectWith('/tickets/new', 'error', parsed.error);
  }

  const { rows } = await query<{
    id: string;
    ticket_number: string | number;
    title: string;
    description: string;
    category: TicketCategory;
    priority: TicketPriority;
    status: TicketStatus;
  }>(
    `insert into kapydesk.tickets (user_id, title, description, category, priority, status)
     values ($1, $2, $3, $4, $5, 'open')
     returning id, ticket_number, title, description, category, priority, status`,
    [
      profile.id,
      parsed.data.title,
      parsed.data.description,
      parsed.data.category,
      parsed.data.priority,
    ],
  );
  const ticket = rows[0];
  const summary = {
    ...ticket,
    ticket_number: Number(ticket.ticket_number),
  };

  const appUrl = getAppUrl();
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
  const { profile } = await requireUser();

  if (!isValidUuid(ticketId)) {
    redirectWith('/tickets', 'error', 'Invalid ticket ID.');
  }

  const parsed = validateCommentInput(formData.get('body'));
  if (!parsed.ok) {
    redirectWith(`/tickets/${ticketId}`, 'error', parsed.error);
  }

  const isAdmin = profile.role === 'admin';
  const { rows } = await query<{
    id: string;
    ticket_number: string | number;
    title: string;
    priority: TicketPriority;
    status: TicketStatus;
    user_id: string;
    owner_email: string;
  }>(
    `select t.id, t.ticket_number, t.title, t.priority, t.status, t.user_id, u.email as owner_email
       from kapydesk.tickets t
       join kapydesk.users u on u.id = t.user_id
      where t.id = $1`,
    [ticketId],
  );
  const ticket = rows[0];
  if (!ticket || (!isAdmin && ticket.user_id !== profile.id)) {
    redirectWith('/tickets', 'error', 'Ticket not found.');
  }

  const authorName =
    profile.full_name.trim() ||
    profile.email.split('@')[0] ||
    (isAdmin ? 'Support Team' : 'User');

  await query(
    `insert into kapydesk.ticket_comments (ticket_id, author_id, author_name, author_role, body)
     values ($1, $2, $3, $4, $5)`,
    [ticketId, profile.id, authorName, profile.role, parsed.data],
  );
  await query(`update kapydesk.tickets set updated_at = now() where id = $1`, [
    ticketId,
  ]);

  const recipients = isAdmin
    ? ticket.owner_email !== profile.email
      ? [ticket.owner_email]
      : []
    : parseAdminEmails(process.env.ADMIN_NOTIFICATION_EMAIL);

  if (recipients.length > 0) {
    await sendEmail(
      buildNewReplyEmail(
        { ...ticket, ticket_number: Number(ticket.ticket_number) },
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
  const { profile } = await requireUser();

  if (!isValidUuid(ticketId)) {
    redirectWith('/tickets', 'error', 'Invalid ticket ID.');
  }

  const nextStatus = String(formData.get('status') ?? '');
  if (!isTicketStatus(nextStatus)) {
    redirectWith(`/tickets/${ticketId}`, 'error', 'Invalid status.');
  }

  const { rows } = await query<{
    id: string;
    status: TicketStatus;
    user_id: string;
  }>(`select id, status, user_id from kapydesk.tickets where id = $1`, [
    ticketId,
  ]);
  const ticket = rows[0];
  if (!ticket || ticket.user_id !== profile.id) {
    redirectWith('/tickets', 'error', 'Ticket not found.');
  }

  if (!canUserChangeStatus(ticket.status, nextStatus)) {
    redirectWith(
      `/tickets/${ticketId}`,
      'error',
      'That status change is not allowed.',
    );
  }

  await query(
    `update kapydesk.tickets set status = $1, updated_at = now() where id = $2 and user_id = $3`,
    [nextStatus, ticketId, profile.id],
  );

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
  await requireAdmin();

  if (!isValidUuid(ticketId)) {
    redirectWith('/admin', 'error', 'Invalid ticket ID.');
  }

  const nextStatus = String(formData.get('status') ?? '');
  const nextPriority = String(formData.get('priority') ?? '');
  if (!isTicketStatus(nextStatus) || !isTicketPriority(nextPriority)) {
    redirectWith(`/tickets/${ticketId}`, 'error', 'Invalid status or priority.');
  }

  const { rows } = await query<{
    id: string;
    ticket_number: string | number;
    title: string;
    status: TicketStatus;
    priority: TicketPriority;
    owner_email: string;
  }>(
    `select t.id, t.ticket_number, t.title, t.status, t.priority, u.email as owner_email
       from kapydesk.tickets t
       join kapydesk.users u on u.id = t.user_id
      where t.id = $1`,
    [ticketId],
  );
  const ticket = rows[0];
  if (!ticket) {
    redirectWith('/admin', 'error', 'Ticket not found.');
  }

  const statusChanged = ticket.status !== nextStatus;
  const priorityChanged = ticket.priority !== nextPriority;
  if (!statusChanged && !priorityChanged) {
    redirectWith(`/tickets/${ticketId}`, 'notice', 'No changes to save.');
  }

  await query(
    `update kapydesk.tickets set status = $1, priority = $2, updated_at = now() where id = $3`,
    [nextStatus, nextPriority, ticketId],
  );

  if (ticket.owner_email) {
    await sendEmail(
      buildTicketUpdatedEmail(
        {
          ...ticket,
          ticket_number: Number(ticket.ticket_number),
          status: nextStatus,
          priority: nextPriority,
        },
        {
          oldStatus: statusChanged ? ticket.status : undefined,
          newStatus: statusChanged ? nextStatus : undefined,
          oldPriority: priorityChanged ? ticket.priority : undefined,
          newPriority: priorityChanged ? nextPriority : undefined,
        },
        ticket.owner_email,
        getAppUrl(),
      ),
    );
  }

  revalidatePath(`/tickets/${ticketId}`);
  revalidatePath('/admin');
  revalidatePath('/tickets');
  redirectWith(`/tickets/${ticketId}`, 'notice', 'Ticket updated.');
}
