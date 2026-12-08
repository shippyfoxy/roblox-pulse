import { estMonthlyDevEx } from "./revenue";
import type { RevenueDay } from "./revenue-days";

export const RESOLUTIONS = ["daily", "weekly", "monthly"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

const DAY_MS = 86_400_000;

// One day of a game's history as stored in game_daily, plus its Top Earning rank.
export interface DayRow {
  day: string;
  playing_avg: number;
  playing_min: number;
  playing_max: number;
  playing_max_at: string;
  visits: number;
  favorites: number | null;
  up_votes: number | null;
  down_votes: number | null;
  samples: number;
  top_earning_rank: number | null;
  in_range?: boolean; // false for the extra day fetched only to measure new visits
  last_ms?: number; // time of the day's last reading, to scale new visits to 24 hours
}

// What the game page's revenue chart and markers show for a day.
export interface DayExtra {
  est: RevenueDay | null;
  updates: string[];
  events: string[];
  published: boolean | null; // null outside the 180 days publishes are kept
}

const SOURCE = { list: "rank", players: "players", off: "off_list" } as const;

export interface DailyOut extends Omit<DayRow, "in_range" | "last_ms"> {
  new_visits: number | null; // per 24 hours; null when the day before has no reading
  // MODELLED, as the game page's revenue chart draws it. off_list: under est_monthly_devex_usd.
  est_source: "rank" | "players" | "off_list" | null;
  est_monthly_devex_usd: number | null;
  est_monthly_devex_low_usd: number | null;
  est_monthly_devex_high_usd: number | null;
  est_rank_alone_usd: number | null; // what the day's place alone implies
  updates: string;
  events: string;
  published: boolean | null;
}

export interface PeriodOut {
  period_start: string;
  period_end: string;
  days: number; // days with readings
  playing_avg: number; // mean of the daily averages
  playing_min: number;
  playing_max: number;
  playing_max_at: string;
  visits: number; // lifetime, at the period's last reading
  new_visits: number | null; // summed over days whose previous day has a reading
  favorites: number | null;
  up_votes: number | null;
  down_votes: number | null;
  samples: number;
  ranked_days: number; // days in Roblox's Top Earning list
  best_top_earning_rank: number | null;
  // MODELLED: mean of the daily estimates, off-list days left out
  est_days: number;
  est_monthly_devex_usd: number | null;
  est_monthly_devex_low_usd: number | null;
  est_monthly_devex_high_usd: number | null;
  updates: number;
  events: number;
  published_days: number | null;
}

const thousands = (v: number | undefined) => (v === undefined ? null : Math.round(v / 1_000) * 1_000);

// Without extras (as in tests) the estimate is the day's rank alone.
export function toDaily(rows: DayRow[], extra: (day: string) => DayExtra | undefined = () => undefined): DailyOut[] {
  return rows.flatMap(({ in_range, last_ms, ...r }, i) => {
    if (in_range === false) return [];
    const prev = rows[i - 1];
    const consecutive = prev && Date.parse(r.day) - Date.parse(prev.day) === DAY_MS;
    // The last readings of consecutive days can be 12 to 36 hours apart, so
    // the gain is scaled to a true 24 hours when both times are known.
    const gapMins = last_ms !== undefined && prev?.last_ms !== undefined ? (last_ms - prev.last_ms) / 60_000 : null;
    const gain = consecutive ? Math.max(r.visits - prev.visits, 0) : null;
    return {
      ...r,
      new_visits: gain === null ? null : gapMins === null ? gain : gapMins >= 360 ? Math.round((gain * 1_440) / gapMins) : null,
      ...estimate(r, extra(r.day)),
    };
  });
}

// Weeks run Monday to Sunday (UTC); months are calendar months.
export function periodStart(day: string, res: Exclude<Resolution, "daily">): string {
  if (res === "monthly") return `${day.slice(0, 7)}-01`;
  const ms = Date.parse(day);
  const dow = (new Date(ms).getUTCDay() + 6) % 7; // Monday = 0
  return new Date(ms - dow * DAY_MS).toISOString().slice(0, 10);
}

function estimate(r: DayRow, x: DayExtra | undefined) {
  const byRank = estMonthlyDevEx(r.top_earning_rank);
  const e = x ? x.est : byRank && { source: "list" as const, ...byRank, rankMid: byRank.mid };
  return {
    est_source: e ? SOURCE[e.source] : null,
    est_monthly_devex_usd: thousands(e?.mid),
    est_monthly_devex_low_usd: e && e.source !== "off" ? thousands(e.low) : null,
    est_monthly_devex_high_usd: e && e.source !== "off" ? thousands(e.high) : null,
    est_rank_alone_usd: thousands(byRank?.mid),
    updates: x?.updates.join("; ") ?? "",
    events: x?.events.join("; ") ?? "",
    published: x?.published ?? null,
  };
}

const mean = (xs: number[]) => (xs.length ? thousands(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const count = (s: string) => (s ? s.split("; ").length : 0);

export function rollUp(rows: DayRow[], res: Exclude<Resolution, "daily">, extra?: (day: string) => DayExtra | undefined): PeriodOut[] {
  const daily = toDaily(rows, extra);
  const groups = new Map<string, DailyOut[]>();
  for (const d of daily) {
    const key = periodStart(d.day, res);
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  return [...groups].map(([start, ds]) => {
    const last = ds[ds.length - 1];
    const high = ds.reduce((a, b) => (b.playing_max > a.playing_max ? b : a));
    const lastWith = <K extends "favorites" | "up_votes" | "down_votes">(k: K) => [...ds].reverse().find((d) => d[k] !== null)?.[k] ?? null;
    const newVisits = ds.filter((d) => d.new_visits !== null);
    const ranked = ds.filter((d) => d.top_earning_rank !== null);
    const est = ds.filter((d) => d.est_source === "rank" || d.est_source === "players");
    return {
      period_start: start,
      period_end: last.day,
      days: ds.length,
      playing_avg: Math.round(ds.reduce((a, d) => a + d.playing_avg, 0) / ds.length),
      playing_min: Math.min(...ds.map((d) => d.playing_min)),
      playing_max: high.playing_max,
      playing_max_at: high.playing_max_at,
      visits: last.visits,
      new_visits: newVisits.length ? newVisits.reduce((a, d) => a + d.new_visits!, 0) : null,
      favorites: lastWith("favorites"),
      up_votes: lastWith("up_votes"),
      down_votes: lastWith("down_votes"),
      samples: ds.reduce((a, d) => a + d.samples, 0),
      ranked_days: ranked.length,
      best_top_earning_rank: ranked.length ? Math.min(...ranked.map((d) => d.top_earning_rank!)) : null,
      est_days: est.length,
      est_monthly_devex_usd: mean(est.map((d) => d.est_monthly_devex_usd!)),
      est_monthly_devex_low_usd: mean(est.map((d) => d.est_monthly_devex_low_usd!)),
      est_monthly_devex_high_usd: mean(est.map((d) => d.est_monthly_devex_high_usd!)),
      updates: ds.reduce((a, d) => a + count(d.updates), 0),
      events: ds.reduce((a, d) => a + count(d.events), 0),
      published_days: ds.some((d) => d.published !== null) ? ds.filter((d) => d.published).length : null,
    };
  });
}

// One CSV cell. Text a spreadsheet would run as a formula (game names are
// chosen by anyone on Roblox) gets a leading apostrophe; numbers, including
// negative ones, stay numbers.
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<T extends object>(rows: T[], cols: (keyof T)[]): string {
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}
