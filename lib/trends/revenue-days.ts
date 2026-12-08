import { estMonthlyDevEx } from "./revenue";
import type { EarningDay } from "./earnings";

export interface RevenueDay {
  dayMs: number;
  // list: smoothed from the lists; off: not on that day's list; players: before lists were recorded
  source: "list" | "off" | "players";
  rank: number | null;
  rankMid: number | null; // the payout the day's rank alone implies
  low: number;
  mid: number;
  high: number;
}

const DAY_MS = 86_400_000;
// Days either side whose ranks set a day's payout per player.
export const RATE_WINDOW_DAYS = 3;
export const EASE_DAYS = 14;

// A rank maps to one fixed payout, so a game holding its place draws a flat line.
// Here the ranks set the level and 7-day players set the shape: each listed day
// is its 7-day players times the payout per player the ranks imply over the
// surrounding week of lists (the 7 the headline averages). Over any such window it sums to what the ranks say.
// Before lists were recorded, the rate over all listed days is used, eased into
// the first week's rate over the last EASE_DAYS so the two meet.
export function revenueDays(
  players: { dayMs: number; r7: number }[],
  lists: EarningDay[],
): RevenueDay[] {
  if (!lists.length) return [];
  const r7 = new Map(players.map((p) => [p.dayMs, p.r7]));
  // An unlisted day counts as the rank just below the list, as the headline does.
  const pairs = lists.flatMap((d) => {
    const p = r7.get(d.dayMs);
    const e = estMonthlyDevEx(d.rank ?? d.below)!;
    return p && p > 0 ? [{ dayMs: d.dayMs, p, e }] : [];
  });
  const rate = (from: number, to: number) => {
    let p = 0,
      low = 0,
      mid = 0,
      high = 0;
    for (const x of pairs) {
      if (x.dayMs < from || x.dayMs > to) continue;
      p += x.p;
      low += x.e.low;
      mid += x.e.mid;
      high += x.e.high;
    }
    return p > 0 ? { low: low / p, mid: mid / p, high: high / p } : null;
  };
  const all = rate(-Infinity, Infinity);
  const first = lists[0].dayMs;
  // The first listed day's own rate, so the line meets the lists without a jump.
  const start = rate(first - RATE_WINDOW_DAYS * DAY_MS, first + RATE_WINDOW_DAYS * DAY_MS) ?? all;
  const before: RevenueDay[] =
    all && start
      ? players
          .filter((d) => d.dayMs < first)
          .map((d) => {
            // Eases from the first week's rate at the lists to the all-lists rate EASE_DAYS earlier.
            const w = Math.max(0, 1 - (first - d.dayMs) / (EASE_DAYS * DAY_MS));
            const k = (key: "low" | "mid" | "high") => d.r7 * (w * start[key] + (1 - w) * all[key]);
            return { dayMs: d.dayMs, source: "players", rank: null, rankMid: null, low: k("low"), mid: k("mid"), high: k("high") };
          })
      : [];
  return [
    ...before,
    ...lists.map((d): RevenueDay => {
      if (d.rank === null) {
        const under = estMonthlyDevEx(d.below)!.mid;
        return {
          dayMs: d.dayMs,
          source: "off",
          rank: null,
          rankMid: null,
          low: 0,
          mid: under,
          high: under,
        };
      }
      const byRank = estMonthlyDevEx(d.rank)!;
      const p = r7.get(d.dayMs);
      const k = rate(
        d.dayMs - RATE_WINDOW_DAYS * DAY_MS,
        d.dayMs + RATE_WINDOW_DAYS * DAY_MS,
      );
      const est =
        p && k ? { low: p * k.low, mid: p * k.mid, high: p * k.high } : byRank;
      return {
        dayMs: d.dayMs,
        source: "list",
        rank: d.rank,
        rankMid: byRank.mid,
        ...est,
      };
    }),
  ];
}
