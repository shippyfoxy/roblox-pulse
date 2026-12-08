import { NextResponse, type NextRequest } from "next/server";
import { dbUnavailable, getSiteDb } from "@/lib/db/site";
import { requirePro } from "@/lib/pro";
import { displayName } from "@/lib/trends/names";
import { RESOLUTIONS, rollUp, toCsv, toDaily, type DayExtra, type DayRow, type Resolution } from "@/lib/trends/history";
import { getEarningDays } from "@/lib/trends/earnings";
import { revenueDays } from "@/lib/trends/revenue-days";
import { getGameUpdates } from "@/lib/trends/updates";
import type { Db } from "@/lib/db/client";


const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
// Matches the format and is a real calendar day (2026-02-30 is not).
const realDay = (s: string) => DAY_RE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const METHODOLOGY = "https://pulse.shipfox.me/methodology";
// Data changes a few times a day; the API page promises at most 30 minutes stale.
const CACHE = { "Cache-Control": "private, max-age=1800" };


const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// The revenue chart's estimate and markers per day, over the whole history: a
// day's estimate depends on the lists around it and on every listed day.
async function dayExtras(db: Db, id: string): Promise<(day: string) => DayExtra | undefined> {
  const [lists, players, updates] = await Promise.all([
    getEarningDays(db, Number(id)),
    db.query<{ day_ms: number; r7: number }>(
      `select extract(epoch from day)::float8 * 1000 as day_ms, avg(playing_avg) over w7::float8 as r7
       from game_daily where universe_id = $1::bigint
       window w7 as (order by day range between interval '6 days' preceding and current row)
       order by day`,
      [id],
    ),
    getGameUpdates(db, Number(id)).catch(() => null),
  ]);
  const onList = lists.some((d) => d.rank !== null);
  const est = new Map(
    (onList ? revenueDays(players.map((p) => ({ dayMs: p.day_ms, r7: p.r7 })), lists) : []).map((d) => [dayKey(d.dayMs), d]),
  );
  const marks = new Map<string, { updates: string[]; events: string[] }>();
  for (const t of updates?.timeline ?? []) {
    const m = marks.get(dayKey(t.dayMs)) ?? { updates: [], events: [] };
    (t.kind === "event" ? m.events : m.updates).push(t.name);
    marks.set(dayKey(t.dayMs), m);
  }
  const published = new Set((updates?.publishDays ?? []).map(dayKey));
  const keptFrom = Date.now() - 180 * 86_400_000;
  return (day) => ({
    est: est.get(day) ?? null,
    updates: marks.get(day)?.updates ?? [],
    events: marks.get(day)?.events ?? [],
    published: Date.parse(day) >= keptFrom ? published.has(day) : null,
  });
}

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

async function handle(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requirePro(req);
  if (denied) return denied;
  const { id } = await params;
  if (!/^\d{1,20}$/.test(id)) return bad("Universe ID must be a number.");
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from");
  const to = sp.get("to");
  const format = sp.get("format") ?? "json";
  const resolution = (sp.get("resolution") ?? "daily") as Resolution;
  if (!(RESOLUTIONS as readonly string[]).includes(resolution)) return bad("resolution must be daily, weekly or monthly.");
  if ((from && !realDay(from)) || (to && !realDay(to))) return bad("Dates must be real days as YYYY-MM-DD.");
  if (format !== "json" && format !== "csv") return bad("format must be json or csv.");

  const db = getSiteDb();
  if (!db) return bad("The database is not available.", 503);

  const [game] = await db.query<{ universe_id: number; name: string; genre: string }>(
    `select universe_id::float8 as universe_id, name, coalesce(nullif(genre_l1, 'All'), 'Other') as genre from games where universe_id = $1::bigint`,
    [id],
  );
  if (!game) return bad("No tracked game with that universe ID.", 404);

  // Defaults to the last 30 days (daily), 26 weeks (weekly) or all history (monthly).
  const span = resolution === "daily" ? 29 : resolution === "weekly" ? 181 : 100_000;
  const rows = await db.query<DayRow>(
    `with bounds as (
       select coalesce($2::date, max(day)) as to_day from game_daily where universe_id = $1::bigint
     )
     select d.day::text as day, round(d.playing_avg)::float8 as playing_avg, d.playing_min, d.playing_max,
            to_char(d.playing_max_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as playing_max_at,
            d.visits_last::float8 as visits, d.favorites_last as favorites,
            d.up_votes_last as up_votes, d.down_votes_last as down_votes, d.samples::int as samples,
            e.rank as top_earning_rank,
            extract(epoch from d.last_ts)::float8 * 1000 as last_ms,
            d.day >= coalesce($3::date, bounds.to_day - $4::int) as in_range
     from game_daily d
     cross join bounds
     left join earning_ranks e on e.universe_id = d.universe_id and e.day = d.day
     where d.universe_id = $1::bigint
       and d.day <= bounds.to_day
       and d.day >= coalesce($3::date, bounds.to_day - $4::int) - 1
     order by d.day`,
    [id, to, from, span],
  );
  const extra = await dayExtras(db, id);
  const data = resolution === "daily" ? toDaily(rows, extra) : rollUp(rows, resolution, extra);

  if (format === "csv") {
    const cols = (data.length ? Object.keys(data[0]) : ["day"]) as (keyof (typeof data)[number])[];
    return new NextResponse(toCsv(data as object[], cols as never), {
      headers: {
        ...CACHE,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="roblox-pulse-${id}-${resolution}.csv"`,
      },
    });
  }

  return NextResponse.json(
    {
      game: { universe_id: game.universe_id, name: displayName(game.name), roblox_name: game.name, genre: game.genre },
      resolution,
      estimated: true,
      methodology: METHODOLOGY,
      data,
    },
    { headers: CACHE },
  );
}

export const GET = (...args: Parameters<typeof handle>) => handle(...args).catch(dbUnavailable);
