import { describe, expect, it } from "vitest";
import { revenueDays } from "@/lib/trends/revenue-days";
import { estMonthlyDevEx } from "@/lib/trends/revenue";
import { toDaily, type DayRow } from "@/lib/trends/history";

const DAY = 86_400_000;
const t0 = Date.UTC(2026, 10, 3);

describe("revenueDays", () => {
  // Held at #1 for 9 lists with a spike in players: the rank alone would be flat.
  const lists = Array.from({ length: 9 }, (_, i) => ({ dayMs: t0 + i * DAY, rank: 1, below: 500 }));
  const players = [
    { dayMs: t0 - 20 * DAY, r7: 900 },
    { dayMs: t0 - 2 * DAY, r7: 900 },
    { dayMs: t0 - DAY, r7: 900 },
    ...lists.map((d, i) => ({ dayMs: d.dayMs, r7: i === 4 ? 1_500 : 1_000 })),
  ];
  const out = revenueDays(players, lists);
  const listed = out.filter((d) => d.source === "list");

  it("follows players where the rank stays put, and sums to the ranks over a week", () => {
    expect(listed[4].mid).toBeGreaterThan(listed[3].mid * 1.3);
    expect(listed[3].mid).toBeLessThan(estMonthlyDevEx(1)!.mid);
    // The 7 lists around the middle day: sum of the drawn line equals 7 times the rank estimate.
    const mid4 = listed.slice(1, 8);
    const rate = mid4.reduce((a, d) => a + d.mid, 0) / (7 * estMonthlyDevEx(1)!.mid);
    expect(rate).toBeGreaterThan(0.97);
    expect(rate).toBeLessThan(1.03);
    expect(listed[4].rankMid).toBe(estMonthlyDevEx(1)!.mid);
  });

  it("eases from the first week's rate to the all-lists rate before the lists, and the cap on an unlisted day", () => {
    const pre = out.filter((d) => d.source === "players");
    expect(pre).toHaveLength(3);
    const allRate = (9 * estMonthlyDevEx(1)!.mid) / players.slice(3).reduce((a, p) => a + p.r7, 0);
    expect(pre[0].mid).toBeCloseTo(900 * allRate); // more than 14 days back
    // The day before the lists sits close to the first listed day's rate, not the all-lists one.
    const firstRate = listed[0].mid / 1_000;
    expect(Math.abs(pre[2].mid / 900 - firstRate)).toBeLessThan(Math.abs(pre[2].mid / 900 - allRate) + 1e-9);
    const off = revenueDays(players, [...lists, { dayMs: t0 + 9 * DAY, rank: null, below: 500 }]).at(-1)!;
    expect(off).toMatchObject({ source: "off", mid: estMonthlyDevEx(500)!.mid, low: 0 });
  });

  it("feeds the CSV the same figures as the chart", () => {
    const row: DayRow = {
      day: "2026-11-07", playing_avg: 1_400, playing_min: 1_000, playing_max: 1_800, playing_max_at: "2026-11-07T12:00:00Z",
      visits: 1, favorites: null, up_votes: null, down_votes: null, samples: 1, top_earning_rank: 1,
    };
    const [d] = toDaily([row], () => ({ est: listed[4], updates: ["[UPD 2] Game"], events: [], published: true }));
    expect(d).toMatchObject({ est_source: "rank", est_monthly_devex_usd: Math.round(listed[4].mid / 1_000) * 1_000, updates: "[UPD 2] Game", published: true });
  });
});
