import type { Metadata } from "next";
import { LegalPage } from "@/components/site";
import { brand, legal } from "@/lib/brand";
import { getLocale } from "@/lib/i18n/server";
import { Estonian } from "./et";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getLocale()) === "et" ? "Privaatsuspoliitika" : "Privacy policy" }; }
export default async function Privacy() {
  if ((await getLocale()) === "et") return <LegalPage title="Privaatsuspoliitika"><Estonian /></LegalPage>;
  return (<LegalPage title="Privacy policy">
    <p>This policy explains how {legal.entity}{legal.registryCode && ` (registry code ${legal.registryCode})`}, {legal.address} (“we”) handles personal data in {brand.name}. Contact: <a href={`mailto:${legal.email}`}>{legal.email}</a>.</p>
    <h2>Two roles</h2>
    <p><strong>Your account data</strong> (your name, email, login and billing details): we are the controller.</p>
    <p><strong>Your customers’ data</strong> (the emails, inquiries, bookings, names and phone numbers your business puts into {brand.name}): your business is the controller and we process it only on your instructions, to provide the service. Our <a href="/terms#dpa">data processing terms</a> are part of the Terms.</p>
    <h2>What we collect and why</h2>
    <ul><li>Account: name, email, password hash, workspace memberships. Needed to provide the service (GDPR art. 6(1)(b)).</li>
      <li>Workspace content: messages, customers, leads, tasks, appointments, knowledge base, connected mailbox settings. Processed to provide the service on your behalf.</li>
      <li>Technical logs: IP address, browser and error logs, kept up to 30 days for security and troubleshooting (legitimate interest, art. 6(1)(f)).</li>
      <li>Billing: plan and payment status. Card details are handled by Stripe, never by us.</li></ul>
    <h2>Who processes data for us</h2>
    <ul><li>Supabase Inc. – database and authentication.</li><li>Our server provider – hosting of the application in the EU.</li>
      <li>OpenAI – only when an AI feature runs: the relevant conversation text and knowledge base entries are sent to generate a draft, summary or score. OpenAI does not use API data to train models.</li>
      <li>Your own email provider (e.g. Google, Zone, Zoho) – when you connect a mailbox.</li><li>Stripe – payments, if you subscribe to a paid plan.</li></ul>
    <p>Where a processor is outside the EU/EEA, transfers rely on the EU Standard Contractual Clauses or the EU–US Data Privacy Framework.</p>
    <h2>Security</h2>
    <p>All traffic is encrypted (HTTPS). Each workspace is isolated at the database level. Mailbox passwords are stored encrypted (AES-256-GCM). Nothing is sent to your customers without a person approving it.</p>
    <h2>How long we keep data</h2>
    <p>As long as your account or workspace exists. When you delete a workspace or your account in Settings, the data is deleted immediately from the live database and disappears from backups within 30 days.</p>
    <h2>Your rights</h2>
    <p>You can access, correct, export (Settings → Data) and delete your data, object to processing and lodge a complaint with the Estonian Data Protection Inspectorate (<a href="https://www.aki.ee">aki.ee</a>). Write to <a href={`mailto:${legal.email}`}>{legal.email}</a> for anything else.</p>
    <h2>Cookies</h2>
    <p>We only use cookies that are strictly needed: to keep you signed in and to remember the selected workspace. No advertising or tracking cookies.</p>
  </LegalPage>);
}
