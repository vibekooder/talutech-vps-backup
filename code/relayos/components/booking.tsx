"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useMemo, useState } from "react";
import { Button, Field, FormError, Select, Textarea } from "@/components/ui";
import { createAppointment, publicBook, saveBookingSettings, type BookingState } from "@/lib/actions/booking";

export type SlotOption = { start: string; label: string; day: string };
const Ok = ({ s }: { s: BookingState }) => (s?.ok ? <p role="status" className="text-sm text-muted">{s.ok}</p> : null);

export function NewAppointmentForm({ defaultDuration, defaultDate, defaultTime }: { defaultDuration: number; defaultDate?: string; defaultTime?: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(createAppointment, undefined);
  return (<form action={action} className="grid gap-3 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2">
    <div className="sm:col-span-2"><Field label={t("What is it for")} id="title" required maxLength={200} placeholder={t("Engine diagnostics")} /></div>
    <Field label={t("Date")} id="date" type="date" required defaultValue={defaultDate} /><Field label={t("Time")} id="time" type="time" required step={300} defaultValue={defaultTime} />
    <Field label={t("Length (minutes)")} id="duration" type="number" min={5} max={720} step={5} defaultValue={defaultDuration} />
    <Field label={t("Customer name (optional)")} id="name" maxLength={120} />
    <Field label={t("Customer email (optional)")} id="email" type="email" /><Field label={t("Phone (optional)")} id="phone" type="tel" maxLength={40} />
    <div className="sm:col-span-2 space-y-1.5"><label htmlFor="notes" className="text-sm font-medium"><Tr s="Notes (optional)" /></label><Textarea id="notes" name="notes" rows={2} maxLength={2000} /></div>
    <div className="sm:col-span-2 flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending}>{pending ? t("Booking…") : t("Book appointment")}</Button><FormError message={state?.error} /><Ok s={state} /></div>
  </form>);
}

export function BookFromConversation({ conversationId, slots, defaultTitle }: { conversationId: string; slots: SlotOption[]; defaultTitle: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(createAppointment, undefined);
  if (!slots.length) return <p className="text-muted"><Tr s="No free times in the booking window. Check opening hours in Settings." /></p>;
  return (<form action={action} className="space-y-2"><input type="hidden" name="conversationId" value={conversationId} />
    <Field label={t("What for")} id="title" required maxLength={200} defaultValue={defaultTitle} />
    <Select name="start" aria-label={t("Time")} className="w-full">{slots.map((s) => <option key={s.start} value={s.start}>{s.label}</option>)}</Select>
    <Button type="submit" variant="outline" disabled={pending}>{pending ? t("Booking…") : t("Book")}</Button>
    <FormError message={state?.error} /><Ok s={state} /></form>);
}

type Hours = Record<string, [string, string] | undefined>;
export function BookingSettingsForm({ initial, weekdays, isAdmin, bookingUrl }: {
  initial: { timezone: string; slot_minutes: number; hours: Hours; min_notice_minutes: number; max_days_ahead: number; public_enabled: boolean };
  weekdays: readonly (readonly [string, string])[]; isAdmin: boolean; bookingUrl: string;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveBookingSettings, undefined);
  const [open, setOpen] = useState<Record<string, boolean>>(() => Object.fromEntries(weekdays.map(([k]) => [k, Boolean(initial.hours[k])])));
  const [pub, setPub] = useState(initial.public_enabled);
  return (<form action={action} className="space-y-4"><fieldset disabled={!isAdmin} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label={t("Time zone")} id="timezone" defaultValue={initial.timezone} required maxLength={64} />
      <Field label={t("Appointment length (min)")} id="slot_minutes" type="number" min={15} max={480} step={5} defaultValue={initial.slot_minutes} required />
      <Field label={t("Minimum notice (hours)")} id="min_notice_hours" type="number" min={0} max={336} defaultValue={Math.round(initial.min_notice_minutes / 60)} required />
      <Field label={t("Book up to (days ahead)")} id="max_days_ahead" type="number" min={1} max={180} defaultValue={initial.max_days_ahead} required />
    </div>
    <div className="overflow-x-auto rounded-md border border-line"><table className="w-full text-sm"><tbody>{weekdays.map(([k, name]) => (
      <tr key={k} className="border-t border-line first:border-0"><td className="px-3 py-2"><label className="flex items-center gap-2"><input type="checkbox" name={`open_${k}`} checked={open[k]} onChange={(e) => setOpen({ ...open, [k]: e.target.checked })} />{t(name)}</label></td>
        <td className="px-3 py-2">{open[k] ? <span className="flex items-center gap-2"><input type="time" name={`from_${k}`} defaultValue={initial.hours[k]?.[0] ?? "09:00"} aria-label={t("{name} opens", { name: t(name) })} className="h-8 rounded-md border border-line bg-bg px-2" />–
          <input type="time" name={`to_${k}`} defaultValue={initial.hours[k]?.[1] ?? "17:00"} aria-label={t("{name} closes", { name: t(name) })} className="h-8 rounded-md border border-line bg-bg px-2" /></span> : <span className="text-muted"><Tr s="Closed" /></span>}</td></tr>))}</tbody></table></div>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="public_enabled" checked={pub} onChange={(e) => setPub(e.target.checked)} className="mt-0.5" />
      <span><Tr s="Let customers book online" /><span className="block text-muted"><Tr s="They pick a free time on your booking page. Each booking creates a contact, a lead and a conversation." /></span></span></label>
    {pub && <code className="block break-all rounded-md border border-line bg-surface p-3 text-sm">{bookingUrl}</code>}
  </fieldset>
    {isAdmin && <div className="flex flex-wrap items-center gap-3"><Button type="submit" disabled={pending}>{pending ? t("Saving…") : t("Save booking settings")}</Button><FormError message={state?.error} /><Ok s={state} /></div>}
  </form>);
}

export function PublicBookingForm({ formKey, slots }: { formKey: string; slots: SlotOption[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(publicBook, undefined);
  const days = useMemo(() => [...new Set(slots.map((s) => s.day))], [slots]);
  const [day, setDay] = useState(days[0]); const [start, setStart] = useState<string>();
  if (state?.ok) return <p role="status" className="text-sm">{state.ok}</p>;
  if (!slots.length) return <p className="text-sm text-muted"><Tr s="There are no free times right now. Please contact us directly." /></p>;
  return (<form action={action} className="space-y-4"><input type="hidden" name="key" value={formKey} /><input type="hidden" name="start" value={start ?? ""} />
    <div className="space-y-1.5"><label htmlFor="day" className="text-sm font-medium"><Tr s="Day" /></label>
      <Select id="day" value={day} onChange={(e) => { setDay(e.target.value); setStart(undefined); }} className="w-full">{days.map((d) => <option key={d}>{d}</option>)}</Select></div>
    <fieldset className="space-y-1.5"><legend className="text-sm font-medium"><Tr s="Time" /></legend><div className="grid grid-cols-3 gap-2">
      {slots.filter((s) => s.day === day).map((s) => <button key={s.start} type="button" aria-pressed={start === s.start} onClick={() => setStart(s.start)}
        className={`h-9 rounded-md border text-sm ${start === s.start ? "border-fg bg-fg text-bg" : "border-line hover:bg-surface"}`}>{s.label}</button>)}</div></fieldset>
    <Field label={t("Name")} id="name" autoComplete="name" required maxLength={120} /><Field label={t("Email")} id="email" type="email" autoComplete="email" required />
    <Field label={t("Phone (optional)")} id="phone" type="tel" autoComplete="tel" maxLength={40} />
    <div className="space-y-1.5"><label htmlFor="note" className="text-sm font-medium">What do you need? (optional)</label><Textarea id="note" name="note" rows={3} maxLength={1000} /></div>
    <div aria-hidden="true" className="absolute left-[-9999px]"><input name="website" tabIndex={-1} autoComplete="off" /></div>
    <FormError message={state?.error ?? (start ? undefined : undefined)} />
    <Button type="submit" className="w-full" disabled={pending || !start}>{pending ? "Booking…" : start ? t("Book this time") : t("Pick a time")}</Button></form>);
}
