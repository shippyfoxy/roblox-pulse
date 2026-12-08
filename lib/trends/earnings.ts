import type { Db } from "@/lib/db/client";
import { EARNING_WEEK } from "./revenue";

export interface EarningRanks {
  latest: { dayMs: number; rank: number; effRank: number } | null; // null when not in the most recent list
  best: { dayMs: number; rank: number } | null;
  listDayMs: number | null; // the most recent day any list was recorded
}

// A game's place in Roblox's Top Earning list: today's rank if it is in the
// latest list, and its best rank since we started recording them.
export async function getEarningRanks(db: Db, universeId: number): Promise<EarningRanks> {
  const [r] = await db.query<{ list_ms: number | null; latest_rank: number | null; eff_rank: number | null; best_rank: number | null; best_ms: number | null }>(
    `with ${EARNING_WEEK},
          mine as (select day, rank from earning_ranks where universe_id = $1::bigint),
          list as (select max(day) as day from earning_ranks)
     select extract(epoch from list.day)::float8 * 1000 as list_ms,
            (select rank from mine where day = list.day) as latest_rank,
            (select eff_rank from earning_week where universe_id = $1::bigint) as eff_rank,
            (select rank from mine order by rank, day desc limit 1) as best_rank,
            (select extract(epoch from day)::float8 * 1000 from mine order by rank, day desc limit 1) as best_ms
     from list`,
    [universeId],
  );
  if (!r?.list_ms) return { latest: null, best: null, listDayMs: null };
  return {
    latest: r.latest_rank ? { dayMs: r.list_ms, rank: r.latest_rank, effRank: r.eff_rank ?? r.latest_rank } : null,
    best: r.best_rank && r.best_ms ? { dayMs: r.best_ms, rank: r.best_rank } : null,
    listDayMs: r.list_ms,
  };
}

export interface EarningDay {
  dayMs: number;
  rank: number | null; // null on a day it was not listed
  below: number; // the rank just below that day's list: an unlisted game earned less than this
}

// One game's place on every recorded Top Earning list, for the revenue chart.
export async function getEarningDays(db: Db, universeId: number): Promise<EarningDay[]> {
  const rows = await db.query<{ day_ms: number; rank: number | null; below: number }>(
    `select extract(epoch from d.day)::float8 * 1000 as day_ms, e.rank, d.below
     from (select day, max(rank) + 1 as below from earning_ranks group by day) d
     left join earning_ranks e on e.day = d.day and e.universe_id = $1::bigint
     order by d.day`,
    [universeId],
  );
  return rows.map((r) => ({ dayMs: r.day_ms, rank: r.rank, below: r.below }));
}
