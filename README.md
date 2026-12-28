# KapyDesk

Minimal cloud-hosted helpdesk and ticketing system built with **Next.js (App Router)**, **PostgreSQL**, built-in `node:crypto` auth (`scrypt` + HMAC-signed `HttpOnly` cookies), and **Brevo** (REST API with console fallback).

Configured for one-click deployment on **Render** (`render.yaml` Blueprint) with zero external auth vendors and automatic schema creation on first request.

## Features

- User & admin roles (self-signup creates `user`; optional `ADMIN_EMAIL` + `ADMIN_PASSWORD` seeds the initial admin automatically)
- Ticket creation and tracking with `#1001+` sequence numbers, categories, priorities (`low`/`medium`/`high`/`urgent`), and statuses (`open`/`in_progress`/`resolved`/`closed`)
- Public reply thread between requester and support
- Bookmarkable GET search & filter bar on both `/tickets` and `/admin`
- Admin KPI summary strip (total, by status, urgent open)
- Email notifications via Brevo REST API (falls back to server console logs when `BREVO_API_KEY` is unset)
- Health check endpoint at `/api/health`

## Deploy on Render (Blueprint — Recommended)

1. Go to https://dashboard.render.com → **New → Blueprint**.
2. Select the `Kapy2003/KapDesk` repository — Render detects [`render.yaml`](./render.yaml) and provisions both the **Web Service** (`kapydesk`) and **PostgreSQL database** (`kapydesk-db`), generating `SESSION_SECRET` and wiring `DATABASE_URL` automatically.
3. Fill the prompted env vars:
   - `ADMIN_EMAIL` & `ADMIN_PASSWORD` (min 6 chars) — seeds your admin account automatically on first boot
   - `ADMIN_NOTIFICATION_EMAIL` — inbox for new-ticket and user-reply alerts
   - `BREVO_API_KEY` & `BREVO_SENDER_EMAIL` — optional (verify a single sender email in Brevo; free tier gives 300 emails/day to any recipient; leave `BREVO_API_KEY` blank to log emails in Render service logs)
4. Click **Apply**. Tables are created automatically on the first DB request.

> Note: Render's free Postgres expires after 30 days and free Web Services sleep after 15 minutes of inactivity (~30–60s cold start).

## Local Setup

1. Start a local PostgreSQL instance (or paste an external Render Postgres URL into `DATABASE_URL`).
2. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` and `SESSION_SECRET`:
   ```powershell
   Copy-Item .env.example .env.local
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Run:
   ```powershell
   npm install
   npm run dev
   ```
4. Open `http://localhost:3000`. Tables (and the optional `ADMIN_EMAIL` / `ADMIN_PASSWORD` account) are created automatically on first DB request.

To promote an existing signed-up user manually via SQL:
```sql
update public.users set role = 'admin' where email = 'you@example.com';
```

## Scripts

- `npm run dev` — start Next.js dev server
- `npm test` — run pure helper, password-hash, and session-token unit tests (`node --test`)
- `npm run typecheck` — run `tsc --noEmit`
- `npm run build` — production build
