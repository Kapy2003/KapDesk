import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUserWithProfile } from '@/lib/auth';
import { isSupabaseConfigured } from '@/lib/supabase/server';

export default async function HomePage() {
  const ctx = await getCurrentUserWithProfile();
  if (ctx) {
    redirect(ctx.profile.role === 'admin' ? '/admin' : '/tickets');
  }

  const configured = isSupabaseConfigured();

  return (
    <section className="mx-auto max-w-xl py-16 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
        Simple support ticketing, built for clarity.
      </h1>
      <p className="mt-4 text-base text-slate-600">
        Submit complaints or support requests, track priority and status updates
        in real time, and get notified by email whenever your ticket moves.
      </p>

      {!configured ? (
        <div
          role="alert"
          className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900"
        >
          <p className="font-medium">Setup required</p>
          <p className="mt-1 text-amber-800">
            Copy <code className="rounded bg-amber-100 px-1">.env.example</code>{' '}
            to <code className="rounded bg-amber-100 px-1">.env.local</code>,
            add your Supabase URL and anon key, and run{' '}
            <code className="rounded bg-amber-100 px-1">
              supabase/schema.sql
            </code>{' '}
            in the Supabase SQL Editor.
          </p>
        </div>
      ) : null}

      <div className="mt-8 flex items-center justify-center gap-3">
        <Link
          href="/signup"
          className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
        >
          Create account
        </Link>
        <Link
          href="/login"
          className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          Sign in
        </Link>
      </div>
    </section>
  );
}
