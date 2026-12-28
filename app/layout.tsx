import type { Metadata } from 'next';
import Link from 'next/link';
import { logoutAction } from '@/lib/actions';
import { getCurrentUserWithProfile } from '@/lib/auth';
import './globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'KapyDesk — Support Helpdesk',
  description: 'Minimal cloud-hosted helpdesk and ticketing system.',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getCurrentUserWithProfile();
  const profile = ctx?.profile ?? null;

  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-6">
              <Link
                href={
                  profile
                    ? profile.role === 'admin'
                      ? '/admin'
                      : '/tickets'
                    : '/'
                }
                className="text-base font-semibold tracking-tight text-slate-900"
              >
                KapyDesk
              </Link>
              {profile ? (
                <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
                  {profile.role === 'admin' ? (
                    <Link href="/admin" className="hover:text-slate-900">
                      Dashboard
                    </Link>
                  ) : null}
                  <Link href="/tickets" className="hover:text-slate-900">
                    My Tickets
                  </Link>
                  <Link href="/tickets/new" className="hover:text-slate-900">
                    New Ticket
                  </Link>
                </nav>
              ) : null}
            </div>

            <div className="flex items-center gap-3 text-sm">
              {profile ? (
                <>
                  <span className="hidden items-center gap-2 text-slate-600 sm:inline-flex">
                    <span className="max-w-[200px] truncate">
                      {profile.email}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700 ring-1 ring-inset ring-slate-200">
                      {profile.role}
                    </span>
                  </span>
                  <form action={logoutAction}>
                    <button
                      type="submit"
                      className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Sign out
                    </button>
                  </form>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="rounded-lg px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Sign in
                  </Link>
                  <Link
                    href="/signup"
                    className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
                  >
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
      </body>
    </html>
  );
}
