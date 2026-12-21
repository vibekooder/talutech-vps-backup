# RelayOS — Phase 1–6

AI-powered business operations platform: CRM, inbox, tasks, knowledge base and AI drafts. Next.js 15 + Supabase + OpenAI.

## Run locally (Mac / Windows / Linux)
Requirements: Node.js 20 or newer (https://nodejs.org, LTS), a free Supabase project (https://supabase.com), optionally an OpenAI API key.

1. **Database.** Supabase → SQL Editor → New query → paste all of `supabase/setup.sql` → Run.
2. **Auth URLs.** Supabase → Authentication → URL Configuration: Site URL `http://localhost:3000`, Redirect URLs add `http://localhost:3000/auth/callback`.
3. **Env.** `cp .env.example .env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project Settings → API). Add `OPENAI_API_KEY` to enable AI.
4. **Start.** `npm install` then `npm run dev` → http://localhost:3000

Checks: `npm run typecheck`, `npm test`, `npm run build`.
Upgrading an existing database: run only the migrations you have not run yet, in order (`0003_ai.sql`, `0004_email.sql`, `0005_service_role.sql`, `0006_booking.sql`, `0007_agents.sql`).

## Try it
Sign up → verify email → create workspace → Knowledge Base: add services and prices → Settings: open the website form link, send an inquiry →
Inbox: open it, **Draft with AI**, edit, **Log reply**, **Summarize** → Leads: **Qualify with AI** → Dashboard shows real numbers and AI usage.

## Implemented
- **Phase 1** – auth (email/password, Google, verification, reset), workspaces, roles, RLS, activity log.
- **Phase 2** – leads, contacts, notes, inbox, tasks, public website form + API, automatic activity history, real dashboard metrics.
- **Phase 3** – knowledge base (entries by type, load from .txt/.md/.csv), owner AI instructions, AI reply drafts grounded in the knowledge base with source list and "missing information" warnings, conversation summaries with category and next action, lead qualification (score, fit, suggested status, reasoning, next action), per-plan monthly AI limits, per-user AI rate limit, usage records, AI activity in the log.

- **Phase 4** – email in and out: connect one mailbox per workspace (IMAP + SMTP, presets for Zoho, Zone, Gmail). New mail becomes conversations (threaded by Message-ID, auto-replies and newsletters skipped, quoted history stripped); **Send email** delivers the reviewed reply in the customer's thread and files a copy in Sent. Mailbox passwords are AES-256-GCM encrypted with a key that exists only on the server; mail hosts on private networks are refused. Needs `SUPABASE_SERVICE_ROLE_KEY`, `MAIL_ENCRYPTION_KEY` and `CRON_SECRET` on the server (the deploy script creates the last two and installs a one-minute timer).
- **Phase 5** – booking: opening hours per weekday, appointment length, notice and booking window in the workspace time zone (DST-safe). Calendar page with upcoming/past appointments, manual booking, done / no-show / cancel. Book from a conversation in one click from real free times. AI reply drafts offer only real free times (or the online booking link). Optional public booking page `/b/<key>` that shows free times only and creates a contact, lead, conversation and appointment. The database refuses overlapping bookings (exclusion constraint), so two people can never take the same time.
- **Phase 6** – AI agents and automations. Every new customer message queues its conversation; a background worker (the same one-minute timer as email) runs the agents a workspace has turned on: **Triage** (summary, category, urgency), **Lead qualifier** (score, fit, next step) and **Reply drafter** (knowledge-grounded draft with real free times, waiting in the conversation for review). Rules on top: assign new conversations, close spam, urgent → high priority + task due in N hours, hot lead → follow-up task. AI usage counts against the monthly plan limit; errors show per conversation with Retry. Nothing is ever sent automatically.

## How the AI stays honest
- Only facts from the knowledge base; the prompt forbids inventing prices, policies, hours or services and asks the model to list missing information instead.
- Customer text is fenced and treated as data (prompt-injection resistant), and the AI never sends anything: a person reviews, edits and saves every reply.
- Output is forced to a strict JSON schema and validated again with Zod.
- Retrieval: small knowledge bases are sent whole; larger ones use Postgres full-text search (no extra service, no embedding cost). Vector search (pgvector) can be added later.
- The OpenAI key lives only on the server (`server-only` module); it never reaches the browser.

## Known limitations
- One mailbox per workspace; attachments are not imported yet (the text is). Gmail/Outlook OAuth sign-in is not built; Gmail needs an app password.
- Document upload is text-based (.txt/.md/.csv pasted into an entry); PDF/DOCX parsing and file storage are not built.
- Full-text retrieval matches words, not meaning; synonyms may be missed until vector search is added.
- Analytics and billing pages are not built yet (marked "Soon"). Automations are a fixed set of rules, not a free-form builder. Booking has one shared calendar per workspace (no per-staff calendars, no Google Calendar sync, no reminder emails yet).
- Not tested end to end against live Supabase and OpenAI from this environment; see the test notes in the phase report.
