// Pure slot calculation (no I/O), covered by tests/booking.test.ts. All instants are UTC Date objects; days and hours are in the workspace time zone.

export type Hours = Partial<Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", [string, string]>>;
export type BookingSettings = { timezone: string; slot_minutes: number; hours: Hours; min_notice_minutes: number; max_days_ahead: number; public_enabled: boolean };
export const DEFAULT_SETTINGS: BookingSettings = {
  timezone: "Europe/Tallinn", slot_minutes: 60, min_notice_minutes: 120, max_days_ahead: 30, public_enabled: false,
  hours: { "1": ["09:00", "17:00"], "2": ["09:00", "17:00"], "3": ["09:00", "17:00"], "4": ["09:00", "17:00"], "5": ["09:00", "17:00"] },
};
export const WEEKDAYS = [["1", "Monday"], ["2", "Tuesday"], ["3", "Wednesday"], ["4", "Thursday"], ["5", "Friday"], ["6", "Saturday"], ["7", "Sunday"]] as const;
export type Interval = { start: Date; end: Date };
export type Slot = { start: Date; end: Date };

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const wd = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday as string] ?? 1;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, s: +p.second, weekday: wd };
}

/** The UTC instant at which the wall clock in `tz` shows y-m-d h:min. Handles DST by correcting the offset twice. */
export function zonedTimeToUtc(y: number, m: number, d: number, h: number, min: number, tz: string): Date {
  const target = Date.UTC(y, m - 1, d, h, min);
  let guess = target;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), tz);
    const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
    guess += target - shown;
  }
  return new Date(guess);
}

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const validHHMM = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Free slots from `now` within the settings' window, excluding anything that overlaps a busy interval. */
export function freeSlots(s: BookingSettings, busy: Interval[], now: Date, limit = 500): Slot[] {
  const out: Slot[] = [];
  const earliest = now.getTime() + s.min_notice_minutes * 60_000;
  const today = zonedParts(now, s.timezone);
  for (let day = 0; day <= s.max_days_ahead && out.length < limit; day++) {
    const base = new Date(Date.UTC(today.y, today.m - 1, today.d + day, 12)); // noon UTC: the calendar date is unambiguous
    const y = base.getUTCFullYear(), m = base.getUTCMonth() + 1, d = base.getUTCDate();
    const weekday = ((base.getUTCDay() + 6) % 7) + 1;
    const hrs = s.hours[String(weekday) as keyof Hours];
    if (!hrs || !validHHMM(hrs[0]) || !validHHMM(hrs[1])) continue;
    const open = toMin(hrs[0]), close = toMin(hrs[1]);
    for (let t = open; t + s.slot_minutes <= close && out.length < limit; t += s.slot_minutes) {
      const start = zonedTimeToUtc(y, m, d, Math.floor(t / 60), t % 60, s.timezone);
      const end = new Date(start.getTime() + s.slot_minutes * 60_000);
      if (start.getTime() < earliest) continue;
      if (busy.some((b) => b.start < end && b.end > start)) continue;
      out.push({ start, end });
    }
  }
  return out;
}

/** True if `start` is exactly one of the offered free slots (used to validate bookings from the public page). */
export const isOfferedSlot = (s: BookingSettings, busy: Interval[], now: Date, start: Date) =>
  freeSlots(s, busy, now).some((x) => x.start.getTime() === start.getTime());

export function fmtSlot(d: Date, tz: string, withDate = true, intl = "et-EE"): string {
  return d.toLocaleString(intl, { timeZone: tz, ...(withDate ? { weekday: "short", day: "numeric", month: "short" } : {}), hour: "2-digit", minute: "2-digit" });
}
export const fmtDay = (d: Date, tz: string, intl = "et-EE") => d.toLocaleDateString(intl, { timeZone: tz, weekday: "long", day: "numeric", month: "long" });
export const dayKey = (d: Date, tz: string) => { const p = zonedParts(d, tz); return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`; };

/** Normalizes stored settings (jsonb may be anything). */
export function normalizeSettings(row: Partial<BookingSettings> | null | undefined): BookingSettings {
  if (!row) return DEFAULT_SETTINGS;
  const hours: Hours = {};
  for (const [k] of WEEKDAYS) { const v = (row.hours as Record<string, unknown> | undefined)?.[k]; if (Array.isArray(v) && v.length === 2 && validHHMM(String(v[0])) && validHHMM(String(v[1])) && toMin(String(v[0])) < toMin(String(v[1]))) hours[k] = [String(v[0]), String(v[1])]; }
  return { ...DEFAULT_SETTINGS, ...row, timezone: row.timezone && isValidTimeZone(row.timezone) ? row.timezone : DEFAULT_SETTINGS.timezone, hours };
}
