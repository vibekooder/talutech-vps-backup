import { getT } from "@/lib/i18n/server";
import { getLocale } from "@/lib/i18n/server";
import { intlLocale } from "@/lib/i18n";
import { titled } from "@/lib/i18n/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthShell } from "@/components/ui";
import { PublicBookingForm } from "@/components/booking";
import { adminConfigured, createAdminClient } from "@/lib/supabase/admin";
import { loadBooking } from "@/lib/booking/data";
import { fmtDay, fmtSlot, freeSlots } from "@/lib/booking/slots";
export const generateMetadata = titled("Book a time");
export const dynamic = "force-dynamic";

export default async function BookingPage({ params }: { params: Promise<{ key: string }> }) {
  const intl = intlLocale(await getLocale());
  const { key } = await params;
  if (!/^[a-f0-9]{64}$/.test(key) || !adminConfigured()) notFound();
  const db = createAdminClient();
  const { data: ws } = await db.from("workspaces").select("id,name").eq("intake_key", key).maybeSingle();
  if (!ws) notFound();
  const w = ws as { id: string; name: string };
  const { settings, busy } = await loadBooking(db, w.id);
  if (!settings.public_enabled) notFound();
  // Only free times are sent to the browser, never other customers' bookings.
  const slots = freeSlots(settings, busy, new Date(), 400).map((s) => ({ start: s.start.toISOString(), label: fmtSlot(s.start, settings.timezone, false, intl), day: fmtDay(s.start, settings.timezone, intl) }));
  const t = await getT();
  return (<AuthShell title={t("Book a time with {name}", { name: w.name })} subtitle={t("{n} minutes · times in {tz}", { n: settings.slot_minutes, tz: settings.timezone })}><PublicBookingForm formKey={key} slots={slots} /></AuthShell>);
}
