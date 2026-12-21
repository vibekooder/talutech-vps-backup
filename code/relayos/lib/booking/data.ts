import "server-only";
import { brand } from "@/lib/brand";
import { fmtSlot, freeSlots, normalizeSettings, type BookingSettings, type Interval, type Slot } from "./slots";

// Works with both the user's RLS client and the service-role client.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

export async function loadBooking(db: Db, workspaceId: string, now = new Date()): Promise<{ settings: BookingSettings; busy: Interval[]; configured: boolean }> {
  const [{ data: row }, { data: appts }] = await Promise.all([
    db.from("booking_settings").select("timezone,slot_minutes,hours,min_notice_minutes,max_days_ahead,public_enabled").eq("workspace_id", workspaceId).maybeSingle(),
    db.from("appointments").select("starts_at,ends_at").eq("workspace_id", workspaceId).eq("status", "booked").gt("ends_at", now.toISOString()).limit(2000),
  ]);
  const busy = ((appts ?? []) as { starts_at: string; ends_at: string }[]).map((a) => ({ start: new Date(a.starts_at), end: new Date(a.ends_at) }));
  return { settings: normalizeSettings(row as Partial<BookingSettings> | null), busy, configured: Boolean(row) };
}

export async function nextFreeSlots(db: Db, workspaceId: string, count: number, now = new Date()): Promise<{ settings: BookingSettings; slots: Slot[] }> {
  const { settings, busy } = await loadBooking(db, workspaceId, now);
  return { settings, slots: freeSlots(settings, busy, now, count) };
}

/** Availability for AI drafts: up to 6 real free times (max 2 per day), this conversation's bookings, and the public link if enabled. Never throws. */
export async function loadAvailability(db: Db, workspaceId: string, conversationId: string) {
  try {
    const [{ settings, slots }, { data: booked }, { data: ws }] = await Promise.all([nextFreeSlots(db, workspaceId, 60),
      db.from("appointments").select("starts_at,title").eq("conversation_id", conversationId).eq("status", "booked").gte("ends_at", new Date().toISOString()),
      db.from("workspaces").select("intake_key").eq("id", workspaceId).single()]);
    const perDay = new Map<string, number>(); const picked: string[] = [];
    for (const s of slots as Slot[]) { const day = s.start.toISOString().slice(0, 10); if ((perDay.get(day) ?? 0) >= 2) continue; perDay.set(day, (perDay.get(day) ?? 0) + 1); picked.push(fmtSlot(s.start, settings.timezone)); if (picked.length >= 6) break; }
    return { freeTimes: picked, booked: ((booked ?? []) as { starts_at: string; title: string }[]).map((b) => `${fmtSlot(new Date(b.starts_at), settings.timezone)} (${b.title})`),
      bookingUrl: settings.public_enabled && ws?.intake_key ? `${brand.siteUrl}/b/${ws.intake_key}` : null };
  } catch { return null; }
}
