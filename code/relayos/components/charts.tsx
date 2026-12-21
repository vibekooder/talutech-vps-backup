"use client";
import { useLocale, useT } from "@/components/i18n";
import { intlLocale } from "@/lib/i18n";
import { Tr } from "@/components/i18n-bits";
import { useState } from "react";

/** Single-series daily column chart: one ink color, rounded data-ends on the baseline, hover tooltip, table fallback. */
export function DailyBars({ data, label, unit = "" }: { data: { d: string; n: number }[]; label: string; unit?: string }) {
  const locale = useLocale();
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((x) => x.n));
  const W = 640, H = 160, gap = 2, bw = Math.max(2, W / data.length - gap);
  const ticks = [0, Math.ceil(max / 2), max].filter((v, i, a) => a.indexOf(v) === i);
  const fmt = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short" });
  const h = hover == null ? null : data[hover];
  return (<figure className="space-y-2">
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-auto w-full" role="img" aria-label={`${label}, last ${data.length} days`} onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => { const y = H - (t / max) * (H - 8); return (<g key={t}><line x1={0} x2={W} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} /><text x={W} y={y - 3} textAnchor="end" fontSize={10} fill="var(--muted)">{t}</text></g>); })}
        {data.map((x, i) => { const bh = (x.n / max) * (H - 8); const xpos = i * (bw + gap); return (<g key={x.d}>
          {x.n > 0 && <path d={`M${xpos},${H} V${H - bh + Math.min(4, bh)} q0,-${Math.min(4, bh)} ${Math.min(4, bw / 2)},-${Math.min(4, bh)} H${xpos + bw - Math.min(4, bw / 2)} q${Math.min(4, bw / 2)},0 ${Math.min(4, bw / 2)},${Math.min(4, bh)} V${H} Z`} fill="var(--fg)" opacity={hover == null || hover === i ? 0.85 : 0.35} />}
          <rect x={xpos - gap / 2} y={0} width={bw + gap} height={H} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
        </g>); })}
        <text x={0} y={H + 14} fontSize={10} fill="var(--muted)">{data[0] && fmt(data[0].d)}</text>
        <text x={W} y={H + 14} fontSize={10} fill="var(--muted)" textAnchor="end">{data.at(-1) && fmt(data.at(-1)!.d)}</text>
      </svg>
      {h && hover != null && <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-md border border-line bg-bg px-2 py-1 text-xs shadow-sm" style={{ left: `${((hover * (bw + gap) + bw / 2) / W) * 100}%` }}>
        <span className="text-muted">{fmt(h.d)}</span> <span className="font-medium tabular-nums">{h.n}{unit}</span></div>}
    </div>
    <details className="text-xs text-muted"><summary className="cursor-pointer"><Tr s="Show as table" /></summary>
      <table className="mt-2 w-full max-w-xs"><tbody>{data.filter((x) => x.n > 0).map((x) => <tr key={x.d}><td className="py-0.5">{fmt(x.d)}</td><td className="text-right tabular-nums">{x.n}</td></tr>)}</tbody></table></details>
  </figure>);
}

/** Horizontal part-to-whole rows: label, thin bar, value. Text stays in text ink. */
export function BarList({ rows }: { rows: { label: string; n: number }[] }) {
  const t = useT();
  const max = Math.max(1, ...rows.map((r) => r.n));
  if (!rows.some((r) => r.n > 0)) return <p className="text-sm text-muted"><Tr s="No data in this period." /></p>;
  return (<ul className="space-y-2.5">{rows.map((r) => (<li key={r.label} className="grid grid-cols-[110px_1fr_40px] items-center gap-3 text-sm">
    <span className="truncate text-muted">{t(r.label)}</span>
    <span className="h-2 rounded-full bg-surface"><span className="block h-2 rounded-full bg-fg opacity-80" style={{ width: `${(r.n / max) * 100}%`, minWidth: r.n ? 4 : 0 }} /></span>
    <span className="text-right tabular-nums">{r.n}</span></li>))}</ul>);
}
