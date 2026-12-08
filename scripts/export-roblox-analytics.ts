// Exports Roblox Creator analytics for your own games through the Open Cloud
// Analytics Query API, read-only. The key comes from ROBLOX_ANALYTICS_KEY in
// .env.local and is never printed or written out.
//
//   pnpm tsx --env-file-if-exists=.env.local scripts/export-roblox-analytics.ts --out <folder outside the repo> <universeId> ...
//
// Writes one long CSV per game (date, metric, breakdown, value, status) plus a
// summary of which metrics returned data. Output can hold private studio data,
// so keep it outside any repository.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argValue } from "./_db";

const API = "https://apis.roblox.com/analytics-query-api/v1";
const DAY = 86_400_000;
const MAX_DAYS = 1460; // the API keeps standard metrics about 4 years
const CHUNK_DAYS = 360; // daily granularity is limited to ranges under 2 years

// [metric, breakdown dimension or null]
const METRICS: [string, string | null][] = [
  ["DailyActiveUsers", null],
  ["DailyActiveUsers", "IsNewUser"],
  ["DailyActiveUsers", "Platform"],
  ["Visits", null],
  ["AverageSessionLengthMinutes", null],
  ["AveragePlayTimeMinutesPerDAU", null],
  ["TotalPlayTimeHours", null],
  ["ForwardD1Retention", null],
  ["ForwardD7Retention", null],
  ["ForwardD30Retention", null],
  ["DailyRevenue", null],
  ["PayingUsers", null],
  ["PayingUsersCVR", null],
  ["AverageRevenuePerPayingUser", null],
  ["AverageRevenuePerUser", null],
  ["UniqueUsersWithImpressions", null],
  ["UniqueUsersWithPlaySessions", null],
  ["ImpressionCVR", null],
  ["ClickCVR", null],
  ["QualifiedEndToEndCVR", null],
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const key = process.env.ROBLOX_ANALYTICS_KEY;

interface Point { time: string; value?: number; stringValue?: string; status?: string }
interface Series { breakdowns?: { dimension: string; value: string }[]; dataPoints?: Point[] }
interface ApiReply { done?: boolean; path?: string; response?: { values?: Series[] }; message?: string; code?: string | number }

async function call(url: string, init?: RequestInit): Promise<{ status: number; json: ApiReply | null }> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { ...init, headers: { "x-api-key": key!, "Content-Type": "application/json" } });
    if (res.status === 429 && attempt < 5) {
      await sleep(5_000 * 2 ** attempt);
      continue;
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  }
}

async function query(universeId: number, metric: string, breakdown: string | null, start: Date, end: Date): Promise<Series[]> {
  const body = { metric, granularity: "OneDay", startTime: start.toISOString(), endTime: end.toISOString(), ...(breakdown ? { breakdown: [breakdown] } : {}) };
  let { status, json } = await call(`${API}/universes/${universeId}/metrics`, { method: "POST", body: JSON.stringify(body) });
  // Long queries come back as an operation to poll.
  for (let i = 0; (status === 200 || status === 202) && json && json.done === false && i < 30; i++) {
    await sleep(2_000);
    ({ status, json } = await call(`${API}/${json.path}`));
  }
  if (status !== 200 || json?.done === false) throw new Error(`${status} ${JSON.stringify(json?.message ?? json?.code ?? json)?.slice(0, 160)}`);
  return json?.response?.values ?? [];
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main() {
  if (!key) throw new Error("ROBLOX_ANALYTICS_KEY is not set in .env.local");
  const out = argValue("--out");
  if (!out) throw new Error("pass --out <folder>, outside any repository");
  const ids = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
  if (!ids.length) throw new Error("pass one or more universe IDs");

  const meta = await (await fetch(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`)).json();
  const end = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
  mkdirSync(out, { recursive: true });
  const summary: string[] = ["universe_id,game,metric,breakdown,rows,first_day,last_day,error"];

  for (const id of ids) {
    const game = meta.data?.find((g: { id: number }) => g.id === id);
    const name: string = game?.name ?? String(id);
    const created = game ? new Date(game.created) : new Date(end.getTime() - MAX_DAYS * DAY);
    const from = new Date(Math.max(created.getTime(), end.getTime() - MAX_DAYS * DAY));
    const rows: string[] = ["date,metric,breakdown,value,status"];
    console.log(`[export] ${name} (${id}) from ${from.toISOString().slice(0, 10)}`);

    for (const [metric, breakdown] of METRICS) {
      let n = 0, first = "", last = "", error = "";
      for (let s = from.getTime(); s < end.getTime(); s += CHUNK_DAYS * DAY) {
        const e = Math.min(s + CHUNK_DAYS * DAY, end.getTime());
        try {
          // A 404 can mean one range has no data while others do, so retry once and move on rather than stop.
          const values = await query(id, metric, breakdown, new Date(s), new Date(e)).catch(async (err) => {
            if (!String(err?.message).startsWith("404")) throw err;
            await sleep(1_500);
            return query(id, metric, breakdown, new Date(s), new Date(e)).catch((again) => {
              if (String(again?.message).startsWith("404")) return [] as Series[];
              throw again;
            });
          });
          for (const series of values) {
            const label = (series.breakdowns ?? []).map((b) => `${b.dimension}=${b.value}`).join(";");
            for (const p of series.dataPoints ?? []) {
              const day = p.time.slice(0, 10);
              rows.push([day, metric, label, p.value ?? p.stringValue ?? "", p.status ?? ""].map(csvCell).join(","));
              n++;
              if (!first || day < first) first = day;
              if (day > last) last = day;
            }
          }
        } catch (err) {
          error = err instanceof Error ? err.message : String(err);
          break;
        }
        await sleep(400);
      }
      summary.push([id, name, metric, breakdown ?? "", n, first, last, error].map(csvCell).join(","));
      console.log(`  ${metric}${breakdown ? ` by ${breakdown}` : ""}: ${n} rows${error ? ` (error: ${error})` : ""}`);
    }
    const file = `${id}-${name.replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase()}.csv`;
    writeFileSync(join(out, file), rows.join("\n") + "\n");
  }
  writeFileSync(join(out, "summary.csv"), summary.join("\n") + "\n");
  console.log(`[export] wrote ${ids.length} games to ${out}`);
}

main().catch((err) => {
  console.error("[export] failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
