import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { isDatabaseConfigured, query } from './db.ts';
import {
  SESSION_COOKIE_NAME,
  getSessionSecret,
  verifySessionToken,
} from './session.ts';
import type { UserRole } from './tickets.ts';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
}

export function isAppConfigured(): boolean {
  return (
    isDatabaseConfigured() &&
    (process.env.SESSION_SECRET?.trim().length ?? 0) >= 16
  );
}

export async function getCurrentUserWithProfile(): Promise<{
  profile: Profile;
} | null> {
  if (!isAppConfigured()) {
    return null;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = verifySessionToken(token, getSessionSecret());
  if (!session) {
    return null;
  }

  const { rows } = await query<Profile>(
    `select id, email, full_name, role from kapydesk.users where id = $1`,
    [session.sub],
  );
  const profile = rows[0];
  if (!profile) {
    return null;
  }

  return { profile };
}

export async function requireUser() {
  if (!isAppConfigured()) {
    redirect('/login?error=Database+env+vars+are+not+configured.');
  }

  const ctx = await getCurrentUserWithProfile();
  if (!ctx) {
    redirect('/login');
  }
  return ctx;
}

export async function requireAdmin() {
  const ctx = await requireUser();
  if (ctx.profile.role !== 'admin') {
    redirect('/tickets?error=Admin+access+required.');
  }
  return ctx;
}
