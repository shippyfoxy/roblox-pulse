"use client";

import { useEffect, useRef, useState } from "react";
import { fmtDay } from "@/lib/format";
import { niceMax } from "@/lib/stats";
import { fmtUsdEstimate } from "@/lib/trends/revenue";

// Plain data only, so the server page can pass it straight through.
import type { RevenueDay as RevenuePoint } from "@/lib/trends/revenue-days";
export type { RevenuePoint };
export interface RevenueMarker {
  dayMs: number;
  kind: "update" | "event";
  name: string;
}

const LEFT = 56;
const RIGHT = 16;
const TOP = 40;
const BOTTOM = 34;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// Rounded, so the server and the browser draw identical numbers.
const round = (n: number) => Math.round(n * 10) / 10;

const KINDS = [
  { key: "update", label: "Updates", color: "var(--link)", dash: undefined },
  { key: "event", label: "Events", color: "var(--gold)", dash: "5 4" },
] as const;

// Month starts over a long span, weeks over a short one.
function dateTicks(t0: number, t1: number): number[] {
  const out: number[] = [];
  if (t1 - t0 > 60 * DAY_MS) {
    const d = new Date(t0);
    for (let m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).getTime(); m <= t1; ) {
      out.push(m);
      const n = new Date(m);
      m = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1);
    }
  } else {
    for (let t = t0; t <= t1; t += 7 * DAY_MS) out.push(t);
  }
  return out;
}

export function RevenueChart({ points, markers, publishDays, summary }: { points: RevenuePoint[]; markers: RevenueMarker[]; publishDays: number[]; summary: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Drawn at the width it is shown, so its 12px labels stay readable on a phone.
  const [W, setW] = useState(1000);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(280, Math.round(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [show, setShow] = useState({ update: true, event: true, publish: false });
  if (points.length < 2) return null;

  const H = W < 600 ? 240 : 320;
  const t0 = points[0].dayMs;
  const t1 = points[points.length - 1].dayMs;
  const span = Math.max(t1 - t0, DAY_MS);
  const drawn = points.filter((p) => p.source !== "off");
  const { max, step } = niceMax(Math.max(...drawn.map((p) => p.high), 1));
  const x = (ms: number) => round(LEFT + ((ms - t0) / span) * (W - LEFT - RIGHT));
  const y = (v: number) => round(TOP + (1 - v / max) * (H - TOP - BOTTOM));
  const grid: number[] = [];
  for (let v = 0; v <= max + step / 2; v += step) grid.push(v);
  const monthly = span > 60 * DAY_MS;
  // Clear of the first and last date labels at either end.
  const ticks = dateTicks(t0, t1).filter((t) => x(t) > LEFT + 52 && x(t) < W - RIGHT - 52);
  const narrow = W < 600;
  const tickLabel = (t: number) => (monthly ? MONTHS[new Date(t).getUTCMonth()] : fmtDay(t));

  // Unbroken stretches of one source; a day off the list breaks the line.
  const runs: RevenuePoint[][] = [];
  for (const p of drawn) {
    const last = runs[runs.length - 1];
    const prev = last?.[last.length - 1];
    if (prev && prev.source === p.source && p.dayMs - prev.dayMs <= DAY_MS * 1.5) last.push(p);
    else runs.push([p]);
  }
  const band = (r: RevenuePoint[]) =>
    `M${r.map((p) => `${x(p.dayMs)},${y(p.high)}`).join("L")}L${[...r].reverse().map((p) => `${x(p.dayMs)},${y(p.low)}`).join("L")}Z`;
  const line = (r: RevenuePoint[]) => `M${r.map((p) => `${x(p.dayMs)},${y(p.mid)}`).join("L")}`;
  const peak = drawn.reduce<RevenuePoint | null>((a, p) => (!a || p.mid > a.mid ? p : a), null);
  const firstList = points.find((p) => p.source !== "players");
  const earlier = points[0].source === "players" && firstList;

  const inRange = (ms: number) => ms >= t0 - DAY_MS / 2 && ms <= t1 + DAY_MS / 2;
  const shown = markers.filter((m) => inRange(m.dayMs) && show[m.kind]).sort((a, b) => a.dayMs - b.dayMs);
  // Date labels over the markers, skipping one that would overlap the last.
  let lastLabelX = -Infinity;
  const labelled = new Set(
    shown.filter((m) => {
      if (x(m.dayMs) - lastLabelX < 44) return false;
      lastLabelX = x(m.dayMs);
      return true;
    }),
  );
  const pubs = show.publish ? publishDays.filter(inRange) : [];

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = ref.current!.getBoundingClientRect();
    const ms = t0 + ((((e.clientX - r.left) / r.width) * W - LEFT) / (W - LEFT - RIGHT)) * span;
    const near = points.reduce((a, p) => (Math.abs(p.dayMs - ms) < Math.abs(a.dayMs - ms) ? p : a), points[0]);
    setHover(Math.abs(near.dayMs - ms) <= Math.max(DAY_MS, span / 100) ? near.dayMs : null);
  };
  const hp = hover === null ? null : points.find((p) => p.dayMs === hover)!;
  const hm = hover === null ? [] : markers.filter((m) => Math.abs(m.dayMs - hover) < DAY_MS / 2);

  const toggle = (k: keyof typeof show) => setShow((s) => ({ ...s, [k]: !s[k] }));
  const count = (k: "update" | "event") => markers.filter((m) => m.kind === k && inRange(m.dayMs)).length;

  return (
    <figure ref={box} className="relative m-0 flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-text-2" role="group" aria-label="Show on the chart">
        {KINDS.map((k) => (
          <label key={k.key} className="inline-flex cursor-pointer items-center gap-1.5">
            <input type="checkbox" checked={show[k.key]} onChange={() => toggle(k.key)} />
            <svg width="14" height="12" aria-hidden="true">
              <line x1="7" x2="7" y1="0" y2="12" stroke={k.color} strokeWidth="2" strokeDasharray={k.dash} />
            </svg>
            {k.label} ({count(k.key)})
          </label>
        ))}
        <label className="inline-flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" checked={show.publish} onChange={() => toggle("publish")} />
          <svg width="10" height="12" aria-hidden="true">
            <rect x="3" y="2" width="4" height="10" rx="1" fill="var(--muted-foreground)" />
          </svg>
          Publish days
        </label>
        {peak ? (
          <span className="tabular-nums sm:ml-auto">
            Peak <strong className="text-foreground">{fmtUsdEstimate(peak.mid)}/mo</strong> on {fmtDay(peak.dayMs)}
            {peak.source === "players" ? " (from players)" : ""}
          </span>
        ) : null}
      </div>
      <dl className="grid gap-x-4 gap-y-0.5 text-[12px] text-muted-foreground sm:grid-cols-3">
        <div>
          <dt className="inline font-medium text-text-2">Updates:</dt> <dd className="inline">a new tag in the title, such as [UPD 11].</dd>
        </div>
        <div>
          <dt className="inline font-medium text-text-2">Events:</dt>{" "}
          <dd className="inline">a new seasonal or limited-time tag, such as [HALLOWEEN], [2X WEEKEND] or 🎃.</dd>
        </div>
        <div>
          <dt className="inline font-medium text-text-2">Publish days:</dt>{" "}
          <dd className="inline">days the game was republished on Roblox, fixes included, last 180 days.</dd>
        </div>
      </dl>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y"
        role="img"
        aria-label={summary}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => (e.pointerType === "mouse" ? setHover(null) : null)}
      >
        {grid.map((v) => (
          <g key={v}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--input)" : "var(--grid)"} />
            <text x={LEFT - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="var(--muted-foreground)">
              {fmtUsdEstimate(v)}
            </text>
          </g>
        ))}
        <text x={LEFT} y={H - 10} fontSize="12" fill="var(--muted-foreground)">
          {fmtDay(t0)}
        </text>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={y(0)} y2={y(0) + 5} stroke="var(--input)" />
            <text x={x(t)} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--muted-foreground)">
              {tickLabel(t)}
            </text>
          </g>
        ))}
        <text x={W - RIGHT} y={H - 10} textAnchor="end" fontSize="12" fill="var(--muted-foreground)">
          {fmtDay(t1)}
        </text>
        {earlier && !narrow ? (
          <g>
            <line x1={x(firstList.dayMs)} x2={x(firstList.dayMs)} y1={TOP} y2={y(0)} stroke="var(--muted-foreground)" strokeDasharray="1 3" />
            <text x={x(firstList.dayMs) - 6} y={y(0) - 6} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">
              from players
            </text>
            <text x={x(firstList.dayMs) + 6} y={y(0) - 6} fontSize="11" fill="var(--muted-foreground)">
              from rank
            </text>
          </g>
        ) : null}
        {points
          .filter((p) => p.source === "off")
          .map((p) => (
            <line key={p.dayMs} x1={x(p.dayMs)} x2={x(p.dayMs)} y1={y(0)} y2={y(p.mid)} stroke="var(--muted-foreground)" strokeWidth="3" strokeDasharray="2 3" opacity="0.6" />
          ))}
        {runs.map((r) => {
          const est = r[0].source === "players";
          return (
            <g key={r[0].dayMs}>
              {r.length > 1 ? <path d={band(r)} fill="var(--rise)" opacity={est ? 0.08 : 0.18} /> : null}
              {r.length > 1 ? (
                <path d={line(r)} fill="none" stroke="var(--rise)" strokeWidth="2" strokeLinejoin="round" strokeDasharray={est ? "6 4" : undefined} />
              ) : (
                <circle cx={x(r[0].dayMs)} cy={y(r[0].mid)} r="3" fill="var(--rise)" />
              )}
            </g>
          );
        })}
        {pubs.map((ms) => (
          <rect key={ms} x={x(ms) - 1.5} y={y(0) - 10} width="3" height="10" rx="1" fill="var(--muted-foreground)" />
        ))}
        {shown.map((m, i) => {
          const k = KINDS.find((k) => k.key === m.kind)!;
          // A game can retag twice in a day, so the day alone is not a unique key (a stale line stayed drawn).
          return (
            <g key={`${m.kind}${m.dayMs}-${i}`}>
              <line x1={x(m.dayMs)} x2={x(m.dayMs)} y1={TOP - 14} y2={y(0)} stroke={k.color} strokeWidth="2" strokeDasharray={k.dash} />
              {labelled.has(m) ? (
                <text x={x(m.dayMs)} y={TOP - 18} textAnchor="middle" fontSize="11" fontWeight="600" fill={k.color}>
                  {fmtDay(m.dayMs)}
                </text>
              ) : null}
            </g>
          );
        })}
        {hp ? (
          <>
            <line x1={x(hp.dayMs)} x2={x(hp.dayMs)} y1={TOP} y2={y(0)} stroke="var(--muted-foreground)" strokeDasharray="3 3" />
            {hp.source !== "off" ? <circle cx={x(hp.dayMs)} cy={y(hp.mid)} r="4.5" fill="var(--rise)" stroke="var(--card)" strokeWidth="2" /> : null}
          </>
        ) : null}
      </svg>
      {hp ? (
        <div
          className="pointer-events-none absolute top-16 z-10 w-max max-w-[240px] rounded-xl border border-border bg-popover px-3 py-2 text-[13px] shadow-lg"
          style={
            // On a phone it sits in the corner away from the day, so it never squeezes against the edge.
            narrow
              ? hp.dayMs > t0 + span / 2
                ? { left: 0 }
                : { right: 0 }
              : { left: `${(x(hp.dayMs) / W) * 100}%`, transform: hp.dayMs > t0 + span / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }
          }
        >
          <div className="font-semibold">{fmtDay(hp.dayMs)}</div>
          {hp.source === "list" ? (
            <>
              <div className="tabular-nums">
                <strong>est. {fmtUsdEstimate(hp.mid)}/mo</strong>
              </div>
              <div className="tabular-nums text-text-2">
                #{hp.rank} on that day&apos;s list{hp.rankMid !== null ? ` (that place alone: ${fmtUsdEstimate(hp.rankMid)})` : ""}
              </div>
            </>
          ) : hp.source === "players" ? (
            <div className="tabular-nums">
              From its players: <strong>est. {fmtUsdEstimate(hp.mid)}/mo</strong>
            </div>
          ) : (
            <div className="tabular-nums text-text-2">Not on that day&apos;s list: under {fmtUsdEstimate(hp.mid)}/mo</div>
          )}
          {hp.source !== "off" ? (
            <div className="tabular-nums text-text-2">
              {fmtUsdEstimate(hp.low)} to {fmtUsdEstimate(hp.high)}
            </div>
          ) : null}
          {hm.map((m, i) => (
            <div key={`${m.dayMs}-${i}`} className="mt-1 text-text-2">
              {m.kind === "event" ? "Event" : "Update"}: {m.name}
            </div>
          ))}
        </div>
      ) : null}
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-text-2">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-[2px] w-5 rounded bg-rise" aria-hidden="true" />
          Its 7-day players × the payout per player its week of ranks implies
        </span>
        {earlier ? (
          <span className="inline-flex items-center gap-2">
            <span className="inline-block w-5 border-t-2 border-dashed border-rise" aria-hidden="true" />
            Before lists were recorded: its players × its payout per player, eased into the first week&apos;s
          </span>
        ) : null}
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-5 rounded-sm bg-rise/20" aria-hidden="true" />
          Range
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-[3px] border-l-[3px] border-dotted border-muted-foreground" aria-hidden="true" />
          Off the list (earned less than the lowest rank)
        </span>
      </figcaption>
    </figure>
  );
}
