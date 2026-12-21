"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getAppContext } from "@/lib/workspace";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient, adminConfigured } from "@/lib/supabase/admin";
import { loadBooking } from "@/lib/booking/data";
import { fmtSlot, isOfferedSlot, isValidTimeZone, validHHMM, WEEKDAYS, zonedTimeToUtc, type Hours } from "@/lib/booking/slots";
import { appointmentSchema, appointmentStatusSchema, firstError, must, publicBookingSchema } from "@/lib/validation";

export type BookingState = { error?: string; ok?: string } | undefined;
const OVERLAP = "23P01";

export async function saveBookingSettings(_: BookingState, fd: FormData): Promise<BookingState> {
  const { supabase, current } = await getAppContext();
  if (!["owner", "admin"].includes(current.role)) return { error: "Only owners and admins can change booking settings." };
  const tz = String(fd.get("timezone") ?? "").trim();
  if (!isValidTimeZone(tz)) return { error: "Unknown time zone. Use a name like Europe/Tallinn." };
  const num = (k: string, min: number, max: number) => { const n = Number(fd.get(k)); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
  const slot = num("slot_minutes", 15, 480), notice = num("min_notice_hours", 0, 336), ahead = num("max_days_ahead", 1, 180);
  if (slot === null || slot % 5 !== 0) return { error: "Appointment length must be 15 to 480 minutes, in steps of 5." };
  if (notice === null) return { error: "Minimum notice must be 0 to 336 hours." };
  if (ahead === null) return { error: "Booking window must be 1 to 180 days." };
  const hours: Hours = {};
  for (const [k, name] of WEEKDAYS) {
    if (fd.get(`open_${k}`) !== "on") continue;
    const from = String(fd.get(`from_${k}`)), to = String(fd.get(`to_${k}`));
    if (!validHHMM(from) || !validHHMM(to) || from >= to) return { error: `${name}: opening time must be before closing time.` };
    hours[k] = [from, to];
  }
  const row = { workspace_id: current.id, timezone: tz, slot_minutes: slot, hours, min_notice_minutes: notice * 60, max_days_ahead: ahead, public_enabled: fd.get("public_enabled") === "on" };
  const { error } = await supabase.from("booking_settings").upsert(row);
  if (error) return { error: "Could not save. Was supabase/migrations/0006_booking.sql run?" };
  revalidatePath("/settings"); revalidatePath("/calendar");
  return { ok: "Booking settings saved." };
}

/** Books from the calendar page (date + time) or from a conversation (one of the offered slots). */
export async function createAppointment(_: BookingState, fd: FormData): Promise<BookingState> {
  const { supabase, current, user } = await getAppContext();
  if (current.role === "viewer") return { error: "Viewers cannot book appointments." };
  const parsed = appointmentSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  const { settings } = await loadBooking(supabase, current.id);
  let start: Date;
  if (d.start) start = new Date(d.start);
  else { const [y, m, day] = d.date!.split("-").map(Number); const [h, mi] = d.time!.split(":").map(Number); start = zonedTimeToUtc(y, m, day, h, mi, settings.timezone); }
  const end = new Date(start.getTime() + (d.duration ?? settings.slot_minutes) * 60_000);

  let customerId: string | null = null, leadId: string | null = null, conversationId: string | null = null;
  if (d.conversationId) {
    const { data: conv } = await supabase.from("conversations").select("id,customer_id,lead_id").eq("id", d.conversationId).eq("workspace_id", current.id).maybeSingle();
    if (!conv) return { error: "Conversation not found." };
    ({ customer_id: customerId, lead_id: leadId, id: conversationId } = conv);
  } else if (d.email || d.name) {
    if (d.email) { const { data } = await supabase.from("customers").select("id").eq("workspace_id", current.id).eq("email", d.email).maybeSingle(); customerId = data?.id ?? null; }
    if (!customerId) {
      const { data, error } = await supabase.from("customers").insert({ workspace_id: current.id, name: d.name || d.email!, email: d.email ?? null, phone: d.phone ?? null, created_by: user.id }).select("id").single();
      if (error) return { error: "Could not save the contact." };
      customerId = data.id;
    }
  }
  const { error } = await supabase.from("appointments").insert({ workspace_id: current.id, customer_id: customerId, lead_id: leadId, conversation_id: conversationId,
    title: d.title, notes: d.notes ?? null, starts_at: start.toISOString(), ends_at: end.toISOString(), source: "manual", created_by: user.id });
  if (error) return { error: error.code === OVERLAP ? "That time overlaps another appointment. Pick another time." : "Could not book the appointment. You may not have permission." };
  const when = fmtSlot(start, settings.timezone);
  if (conversationId) {
    await supabase.from("messages").insert({ workspace_id: current.id, conversation_id: conversationId, kind: "internal", body: `Appointment booked: ${d.title}, ${when}.`, author_id: user.id });
    revalidatePath(`/inbox/${conversationId}`);
  }
  revalidatePath("/calendar"); revalidatePath("/dashboard");
  return { ok: `Booked for ${when}.` };
}

export async function setAppointmentStatus(fd: FormData) {
  const { supabase, current } = await getAppContext();
  const d = must(appointmentStatusSchema, Object.fromEntries(fd));
  const { error } = await supabase.from("appointments").update({ status: d.status }).eq("id", d.id).eq("workspace_id", current.id);
  if (error) throw new Error(error.code === OVERLAP ? "That time is taken by another appointment now." : "Could not update the appointment. You may not have permission.");
  revalidatePath("/calendar"); revalidatePath("/dashboard");
}

/** Customer self-booking from the public page. Runs with the service-role client after strict validation. */
export async function publicBook(_: BookingState, fd: FormData): Promise<BookingState> {
  const parsed = publicBookingSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (d.website) return { ok: "Booked." }; // honeypot
  if (!adminConfigured()) return { error: "Online booking is not available right now." };
  const ip = ((await headers()).get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (!rateLimit(`book:${ip}`, 5, 10 * 60_000) || !rateLimit(`book:${d.key}`, 40, 60 * 60_000)) return { error: "Too many bookings. Try again later." };
  const db = createAdminClient();
  const { data: ws } = await db.from("workspaces").select("id,name").eq("intake_key", d.key).maybeSingle();
  if (!ws) return { error: "Booking page not found." };
  const w = ws as { id: string; name: string };
  const { settings, busy } = await loadBooking(db, w.id);
  if (!settings.public_enabled) return { error: "Online booking is turned off." };
  const start = new Date(d.start);
  if (!isOfferedSlot(settings, busy, new Date(), start)) return { error: "That time is no longer available. Pick another one." };
  const end = new Date(start.getTime() + settings.slot_minutes * 60_000);
  const when = fmtSlot(start, settings.timezone);

  let { data: cust } = await db.from("customers").select("id").eq("workspace_id", w.id).eq("email", d.email).maybeSingle();
  if (!cust) ({ data: cust } = await db.from("customers").insert({ workspace_id: w.id, name: d.name, email: d.email, phone: d.phone ?? null, created_by: null } as never).select("id").single());
  const customerId = (cust as { id: string } | null)?.id ?? null;
  // Insert the appointment first: the database rejects it if someone took the slot a moment ago.
  const { data: appt, error } = await db.from("appointments").insert({ workspace_id: w.id, customer_id: customerId, title: `Booking: ${d.name}`.slice(0, 200), notes: d.note ?? null,
    starts_at: start.toISOString(), ends_at: end.toISOString(), source: "public", created_by: null } as never).select("id").single();
  if (error || !appt) return { error: error?.code === OVERLAP ? "That time was just taken. Pick another one." : "Could not book. Try again." };
  const { data: lead } = await db.from("leads").insert({ workspace_id: w.id, customer_id: customerId, title: `Booking from ${d.name}`.slice(0, 200), source: "booking", created_by: null } as never).select("id").single();
  const { data: conv } = await db.from("conversations").insert({ workspace_id: w.id, customer_id: customerId, lead_id: (lead as { id: string } | null)?.id ?? null, subject: `Booking ${when}`.slice(0, 200), channel: "web_form" } as never).select("id").single();
  const convId = (conv as { id: string } | null)?.id;
  if (convId) {
    await db.from("messages").insert({ workspace_id: w.id, conversation_id: convId, kind: "inbound", body: `Booked online for ${when}.${d.phone ? `\nPhone: ${d.phone}` : ""}${d.note ? `\n\n${d.note}` : ""}` } as never);
    await db.from("appointments").update({ conversation_id: convId, lead_id: (lead as { id: string } | null)?.id ?? null } as never).eq("id", (appt as { id: string }).id);
  }
  return { ok: `You're booked with ${w.name} for ${when}. We'll be in touch at ${d.email} if anything changes.` };
}
