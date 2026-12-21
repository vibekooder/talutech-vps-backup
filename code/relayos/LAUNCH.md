# RelayOS launch checklist

The code is launch-ready. The steps below need you (accounts, keys, legal details). Done = [x].

## 1. Database (5 min)
- [x] Run in Supabase -> SQL Editor, in order: `0009_account.sql`, `0010_analytics.sql`, `0011_billing.sql` (supabase/migrations). Enables account/workspace deletion, Analytics and billing columns.

## 2. Supabase settings (10 min)
- [ ] Authentication -> URL Configuration: Site URL `https://relayos.talutech.ee`, Redirect URLs `https://relayos.talutech.ee/**`.
- [ ] Authentication -> SMTP: add your own SMTP sender (e.g. Brevo, Resend, Zone). The built-in sender allows only a few emails per hour, so sign-up confirmations would fail at launch.
- [ ] Authentication -> Emails: put the RelayOS name in the confirmation and reset email templates.
- [ ] (Optional) Google sign-in: Authentication -> Providers -> Google with a Google OAuth client. The button appears by itself once enabled.
- [ ] Check the project region (Settings -> General). If it is not in the EU, consider moving before customers arrive; the privacy policy mentions transfers.

## 3. Server keys (enter in a terminal; never paste keys in chat)
- [ ] OpenAI: `ssh -t root@185.80.131.227 'bash ~/relayos/deploy/setup-vps.sh relayos.talutech.ee info@talutech.ee'` and paste the key at the prompt. Then set a monthly spend limit at platform.openai.com.
- [ ] Stripe (when you want to take money): create products Starter €29, Pro €79, Business €199 (monthly, recurring), a webhook to `https://relayos.talutech.ee/api/billing/webhook` with events `checkout.session.completed` and `customer.subscription.*`, enable the Customer portal, then run the same command with `SETUP_STRIPE=1 ` in front of `bash`. Test with a `sk_test_` key and card 4242 4242 4242 4242 first.

## 4. Email sending
- [ ] Ask vpsnet.cloud support to open outbound ports 465 and 587 (SMTP). Until then RelayOS receives email but replies must be sent another way.

## 5. Legal (needs a person, ideally a lawyer)
- [ ] Set your real company details in `/opt/relayos/.env.local` on the server: `NEXT_PUBLIC_LEGAL_ENTITY`, `NEXT_PUBLIC_LEGAL_REGISTRY_CODE`, `NEXT_PUBLIC_LEGAL_ADDRESS`, `NEXT_PUBLIC_SUPPORT_EMAIL`, then redeploy. These are build-time values.
- [ ] Have the Privacy policy (/privacy) and Terms (/terms) reviewed. They are a solid template, not legal advice.
- [ ] Prices in `lib/plans.ts` are a hypothesis: confirm them.

## 6. Operations
- [ ] Uptime monitor (e.g. UptimeRobot, free) on `https://relayos.talutech.ee/api/health` - it returns 503 if the database is unreachable.
- [ ] Supabase backups: the free plan keeps none you can restore yourself; the Pro plan has daily backups. Decide before real customer data arrives.
- [ ] Change the server root password (`passwd`) - it was shared in chat earlier - and consider disabling password SSH logins.

## 7. Smoke test before announcing
- [ ] Sign up with a new email, confirm, create a workspace.
- [ ] Connect a mailbox, send it an email, see it in the inbox within a minute.
- [ ] Open the booking page link from Settings, book a time, see it in Calendar.
- [ ] Invite a teammate, accept in a private window.
- [ ] Generate an AI draft (after the OpenAI key), approve and send it (after SMTP opens).
- [ ] Export leads as CSV; delete a test workspace.
