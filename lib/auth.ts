import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from './supabase/server.ts';
import type { UserRole } from './tickets.ts';

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
}

export async function getCurrentUserWithProfile() {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return null;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) {
    return null;
  }

  return {
    supabase,
    user,
    profile: profile as Profile,
  };
}

export async function requireUser() {
  if (!isSupabaseConfigured()) {
    redirect('/login?error=Supabase+env+vars+are+not+configured.');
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
