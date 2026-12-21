import type { Metadata } from "next";
import { LegalPage } from "@/components/site";
import { brand, legal } from "@/lib/brand";
import { getLocale } from "@/lib/i18n/server";
import { Estonian } from "./et";
export async function generateMetadata(): Promise<Metadata> { return { title: (await getLocale()) === "et" ? "Kasutustingimused" : "Terms of service" }; }
export default async function Terms() {
  if ((await getLocale()) === "et") return <LegalPage title="Kasutustingimused"><Estonian /></LegalPage>;
  return (<LegalPage title="Terms of service">
    <p>These terms are an agreement between you (the business using {brand.name}) and {legal.entity}{legal.registryCode && `, registry code ${legal.registryCode}`}. By creating an account you accept them.</p>
    <h2>The service</h2>
    <p>{brand.name} is a business tool for handling customer inquiries, conversations, bookings and tasks, with optional AI assistance. It is meant for businesses, not consumers.</p>
    <h2>Your responsibilities</h2>
    <ul><li>Keep your login safe and give team members only the access they need.</li>
      <li>You have a lawful basis to process your customers’ data in {brand.name} and you inform them as required by law.</li>
      <li>Do not use the service for spam, unlawful content or to break into other systems.</li>
      <li>AI drafts can be wrong. You review every message before it is sent and you are responsible for what you send.</li></ul>
    <h2>Plans and payment</h2>
    <p>The Free plan costs nothing. Paid plans are billed monthly in advance through Stripe; prices are shown without VAT. You can cancel any time; the plan stays active until the end of the paid period. We may change prices with 30 days’ notice.</p>
    <h2>Availability</h2>
    <p>We work to keep the service available and your data safe, but the service is provided “as is”, without a guaranteed uptime. Planned maintenance is announced in advance when possible.</p>
    <h2>Liability</h2>
    <p>Neither side is liable for indirect damage or lost profit. Our total liability is limited to the fees you paid in the 12 months before the claim. Nothing limits liability for intent or gross negligence.</p>
    <h2 id="dpa">Data processing terms</h2>
    <p>For personal data of your customers, you are the controller and we are the processor (GDPR art. 28). We process the data only to provide the service and on your documented instructions; keep it confidential; protect it with appropriate security measures; use only the sub-processors listed in the <a href="/privacy">privacy policy</a> and tell you before adding new ones; help you answer data subject requests; notify you without undue delay of a personal data breach; and delete the data when you delete it or end the service.</p>
    <h2>Ending the agreement</h2>
    <p>You can delete your workspace or account in Settings at any time. We may suspend accounts that break these terms. Export your data before you leave.</p>
    <h2>Law</h2>
    <p>Estonian law applies. Disputes go to Harju County Court, unless the law requires otherwise. Questions: <a href={`mailto:${legal.email}`}>{legal.email}</a>.</p>
  </LegalPage>);
}
