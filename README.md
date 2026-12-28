# KapyDesk

Cloud-hosted helpdesk and ticketing system built with **Next.js 16 (App Router)**, **PostgreSQL**, built-in `node:crypto` auth (`scrypt` + HMAC-signed `HttpOnly` cookies), and **Brevo** email notifications (SMTP via `nodemailer` or REST API, with console fallback).

Configured for **Render** via [`render.yaml`](./render.yaml). Database tables are auto-created in an isolated `kapydesk` schema (`kapydesk.users`, `kapydesk.tickets`, `kapydesk.ticket_comments`) on the first request, so it safely shares an existing Postgres database without touching `public.*`.

## Features

- **User & admin roles** — self-signup creates `user`; optional `ADMIN_EMAIL` + `ADMIN_PASSWORD` seeds an admin account automatically on first boot
- **Ticket creation & tracking** — human-readable `#1001+` ticket numbers, categories (`Bug`, `Billing`, `Account`, `Feature Request`, `Other`), and public reply thread
- **Priority & status system** — priorities (`Low`, `Medium`, `High`, `Urgent`) and statuses (`Open`, `In Progress`, `Resolved`, `Closed`); admins update both, users can close or reopen their own tickets
- **Search & filters** — bookmarkable GET query filters on `/tickets` and `/admin` (`q`, `status`, `priority`, `category`) plus `#1001` lookup
- **Admin KPI dashboard** — summary counts across total, open, in progress, resolved, closed, and urgent active tickets
- **Email notifications** — sent on ticket creation (user confirmation + admin alert), admin status/priority changes (requester), and new replies (other party)
- **Health endpoint** — `GET /api/health`

## Stack

- Next.js 16.5 (App Router, Server Components, Server Actions, Turbopack)
- React 19 & Tailwind CSS 4
- PostgreSQL (`pg`) with auto-initialized `kapydesk` schema
- Auth via Node's `node:crypto` (`scrypt` password hashing, `timingSafeEqual`, signed `HttpOnly` session cookies)
- Email via Brevo (`nodemailer` SMTP or REST API v3 `fetch`)

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (SSL auto-enabled for `*.render.com` and `sslmode=require`) |
| `SESSION_SECRET` | Yes | Random secret (16+ chars); Render auto-generates this via `render.yaml` |
| `ADMIN_EMAIL` | Optional | Auto-seeds an admin account on first boot (requires `ADMIN_PASSWORD`) |
| `ADMIN_PASSWORD` | Optional | Password (6+ chars) for the seeded admin account |
| `ADMIN_NOTIFICATION_EMAIL` | Optional | Comma-separated inbox(es) for new-ticket and user-reply alerts |
| `BREVO_SENDER_EMAIL` | Email | Verified sender address in Brevo |
| `BREVO_SENDER_NAME` | Email | Sender display name (defaults to `KapyDesk`) |
| `BREVO_SMTP_HOST` | SMTP | `smtp-relay.brevo.com` |
| `BREVO_SMTP_PORT` | SMTP | `587` locally; use `2525` on Render Free (ports `25`/`465`/`587` are blocked) |
| `BREVO_SMTP_USER` | SMTP | Brevo SMTP login |
| `BREVO_SMTP_KEY` | SMTP | Brevo SMTP key (`xsmtpsib-...`) |
| `BREVO_API_KEY` | REST | Brevo REST API key (`xkeysib-...`); takes precedence over SMTP and uses HTTPS port `443` |
| `APP_URL` | Optional | Base URL for email links (Render auto-sets `RENDER_EXTERNAL_URL`) |

Leave both `BREVO_API_KEY` and `BREVO_SMTP_KEY` blank to log email previews to stdout instead of sending real mail.

## Deploy on Render

1. Open https://dashboard.render.com → **New → Blueprint** and select `Kapy2003/KapDesk`.
2. Render creates the `kapydesk` Web Service using [`render.yaml`](./render.yaml) (build command `npm ci --include=dev && npm run build`, start command `npm start`, health check `/api/health`) and auto-generates `SESSION_SECRET`.
3. In **Environment**, add your `DATABASE_URL` (use **Internal Database URL** from a Render Postgres DB in the same region, or **External Database URL** across regions), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOTIFICATION_EMAIL`, and Brevo variables (without quotes).
4. **Render Free email note:** outbound SMTP ports `25`, `465`, and `587` are blocked on Free Web Services — set `BREVO_SMTP_PORT=2525`, or provide `BREVO_API_KEY` (`xkeysib-...`).
5. Save changes to deploy. Tables and the optional admin account are created automatically on the first DB request.

> Note: Render Free Web Services sleep after 15 minutes of inactivity (~30–60s cold start), and Render Free Postgres databases expire after 30 days.

## Local Development

```powershell
Copy-Item .env.example .env.local
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm install
npm run dev
```

Open `http://localhost:3000`. To promote an existing signed-up account to admin manually:

```sql
update kapydesk.users set role = 'admin' where email = 'you@example.com';
```

## Scripts

- `npm run dev` — start development server
- `npm test` — run unit tests (`node --test tests/helpers.test.ts`)
- `npm run typecheck` — run `tsc --noEmit`
- `npm run build` — production build
- `npm start` — start production server (`-H 0.0.0.0`, honors `PORT`)

## Project Structure

```text
app/
  api/health/route.ts    # Health check endpoint
  login/page.tsx         # Sign-in form
  signup/page.tsx        # Self-signup (role: user)
  tickets/page.tsx       # User ticket list + filters
  tickets/new/page.tsx   # Create ticket form
  tickets/[id]/page.tsx  # Ticket details, controls, reply thread
  admin/page.tsx         # Admin KPI strip + all-tickets table
components/              # SubmitButton, Badges, TicketFilters
lib/
  db.ts                  # pg Pool, auto-schema (kapydesk), listTickets()
  session.ts             # scrypt hashing, HMAC-signed cookies
  auth.ts                # requireUser(), requireAdmin()
  tickets.ts             # Validation, transitions, filters, KPI helpers
  email.ts               # HTML-escaped builders, Brevo REST/SMTP + fallback
  actions.ts             # Server Actions
tests/helpers.test.ts    # Built-in node:test suite
proxy.ts                 # Protected-route cookie check
render.yaml              # Render Blueprint config
```
