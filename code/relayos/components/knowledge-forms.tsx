"use client";
import { useT } from "@/components/i18n";
import { Tr } from "@/components/i18n-bits";
import { useActionState, useRef, useState } from "react";
import { Button, Field, FormError, Select, Textarea } from "@/components/ui";
import { createKnowledge, saveInstructions, updateKnowledge } from "@/lib/actions/knowledge";
import { KNOWLEDGE_KINDS, label } from "@/lib/constants";

type Entry = { id: string; title: string; kind: string; content: string };
export function KnowledgeForm({ entry, onDone }: { entry?: Entry; onDone?: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(async (s: { error?: string } | undefined, fd: FormData) => {
    const r = await (entry ? updateKnowledge : createKnowledge)(s, fd);
    if (!r?.error) { if (!entry) { formRef.current?.reset(); setContent(""); } onDone?.(); }
    return r;
  }, undefined);
  const formRef = useRef<HTMLFormElement>(null); const [content, setContent] = useState(entry?.content ?? ""); const [fileError, setFileError] = useState<string>();
  async function loadFile(f?: File) {
    setFileError(undefined); if (!f) return;
    if (!/\.(txt|md|csv)$/i.test(f.name) || f.size > 200_000) return setFileError("Use a .txt, .md or .csv file under 200 KB.");
    setContent((await f.text()).slice(0, 50000));
  }
  const p = entry ? `k-${entry.id}-` : "new-";
  return (<form ref={formRef} action={action} className="space-y-4">{entry && <input type="hidden" name="id" value={entry.id} />}
    <div className="grid gap-4 sm:grid-cols-[1fr_180px]"><Field label={t("Title")} id={`${p}title`} name="title" defaultValue={entry?.title} required maxLength={200} placeholder={t("Pricing")} />
      <div className="space-y-1.5"><label htmlFor={`${p}kind`} className="text-sm font-medium"><Tr s="Type" /></label><Select id={`${p}kind`} name="kind" defaultValue={entry?.kind ?? "services"} className="w-full">{KNOWLEDGE_KINDS.map((k) => <option key={k} value={k}>{t(label(k))}</option>)}</Select></div></div>
    <div className="space-y-1.5"><label htmlFor={`${p}content`} className="text-sm font-medium"><Tr s="Content" /></label>
      <Textarea id={`${p}content`} name="content" rows={entry ? 10 : 8} value={content} onChange={(e) => setContent(e.target.value)} required maxLength={50000} placeholder={"Write facts the AI may use, for example:\nTire change (4 wheels, incl. balancing): 45 EUR.\nWe do not work on electric vehicles."} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted"><label className="cursor-pointer underline"><Tr s="Load from file" /><input type="file" accept=".txt,.md,.csv,text/plain,text/markdown,text/csv" className="sr-only" onChange={(e) => loadFile(e.target.files?.[0])} /></label><span>{content.length.toLocaleString("en")} / 50,000</span></div>
      <FormError message={fileError} /></div>
    <FormError message={state?.error} /><Button type="submit" disabled={pending}>{pending ? "Saving…" : entry ? t("Save changes") : t("Add to knowledge base")}</Button></form>);
}
export function InstructionsForm({ value, canEdit }: { value: string; canEdit: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveInstructions, undefined);
  return (<form action={action} className="space-y-3"><Textarea id="instructions" name="instructions" rows={4} maxLength={4000} defaultValue={value} disabled={!canEdit} aria-label={t("AI instructions")} placeholder={t("Tone, how to greet, how to sign off, what to always mention. Example: Be warm and brief. Sign as 'The Acme team'. Always offer a phone call for quotes over 500 EUR.")} />
    <FormError message={state?.error} />{canEdit && <Button type="submit" variant="outline" disabled={pending}>{pending ? t("Saving…") : t("Save instructions")}</Button>}</form>);
}
