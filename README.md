# KapyDesk

Minimal cloud-hosted helpdesk and ticketing system built with Next.js (App Router), Supabase (Postgres, Auth, RLS), and Resend (REST API with console fallback).

## Features

- User & admin roles (`user` self-signup, `admin` promoted via SQL; no `SUPABASE_SERVICE_ROLE_KEY` needed)
- Ticket creation and tracking with `#1001+` sequence numbers, categories, priorities (`low`/`medium`/`high`/`urgent`), and statuses (`open`/`in_progress`/`resolved`/`closed`)
- Public reply thread between requester and support
- Bookmarkable GET search & filter bar on both `/tickets` and `/admin`
- Admin KPI summary strip (total, by status, urgent open)
- Email notifications via Resend REST API (falls back to server console logs when `RESEND_API_KEY` is unset)
- Defense-in-depth Postgres RLS + column-immutability triggers

## Local Setup

1. **Create a Supabase project** (free tier at https://supabase.com):
   - Open **SQL Editor**, paste [`supabase/schema.sql`](./supabase/schema.sql), and run it.
   - Optional (for quick demos without email confirmation): in **Authentication → Providers → Email**, turn off **Confirm email**.

2. **Configure environment variables**:
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `ADMIN_NOTIFICATION_EMAIL`.
   - Leave `RESEND_API_KEY` blank to log email previews in the server terminal.
   - With a Resend free-tier key and no custom domain, `onboarding@resend.dev` only delivers to the email registered on your Resend account.

3. **Install and run**:
   ```bash
   npm install
   npm run dev
   ```

4. **Promote an admin account**:
   Sign up at `/signup`, then run in Supabase SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```

## Scripts

- `npm run dev` — start Next.js dev server
- `npm test` — run pure helper unit tests (`node --test`)
- `npm run typecheck` — run `tsc --noEmit`
- `npm run build` — production build

## Deploy to Vercel

1. Push this repo to GitHub and import it in Vercel.
2. Add the same env vars from `.env.example` in Vercel project settings, setting `NEXT_PUBLIC_APP_URL` to your Vercel URL (e.g. `https://kapydesk.vercel.app`).
3. In Supabase **Authentication → URL Configuration**, set **Site URL** and add your Vercel URL to **Redirect URLs**.
