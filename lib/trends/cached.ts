import { unstable_cache } from "next/cache";
import { getSiteDb } from "@/lib/db/site";
import { loadWeekAggregates, type AggRow } from "./game";
import { getActiveGames, type ActiveGames } from "./home";
import { getGenreTrends, type GenreTrends } from "./genreTrends";
import { getRevenuePage, type RevenuePage } from "./revenuePage";
import { getUpdateImpact, type UpdateImpact } from "./updates";
import { getLaunchCurves, type LaunchCurves } from "./launches";
import { getIdeas, type Ideas } from "./ideas";
import { getWidgetGame, type WidgetGame } from "./widget";
import { EARNING_WEEK } from "./revenue";
import { getStudios, type StudioRow } from "./studios";
import { getGameTotals, type GameTotals } from "./studio";
import { getPassPricing, type PassPricing } from "./passes";
import { applyFilters, packRows, unpackRows, screenRows, sqlFilters, type ScreenerFilters, type PackedRows, type ScreenerResult, type ScreenerSqlFilters } from "./screener";
import { cadenceLives, getHitLives, type HitLife, type LifeSummary } from "./lifespan";

// Every cache below holds data derived from the snapshots; a new refresh clears them all.
export const DATA_TAG = "pulse-data";

// Shared across every game page and refreshed at most hourly, so opening a
// game for the first time doesn't recompute every game's week.
export const getCachedWeekAggregates = unstable_cache(
  async (day: string): Promise<AggRow[]> => {
    const db = getSiteDb();
    return db ? loadWeekAggregates(db, day) : [];
  },
  ["week-aggregates-v1"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Every active game with its stage, shared by the home page and the seven
// stage pages so their counts match.
export const getCachedActiveGames = unstable_cache(
  async (): Promise<ActiveGames | null> => {
    const db = getSiteDb();
    return db ? getActiveGames(db) : null;
  },
  ["active-games-v1"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Weekly genre shares and market concentration over the whole history.
export const getCachedGenreTrends = unstable_cache(
  async (): Promise<GenreTrends | null> => {
    const db = getSiteDb();
    return db ? getGenreTrends(db) : null;
  },
  ["genre-trends-v4"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Every hit's fall from its best week, for the lifespan benchmarks.
export const getCachedHitLives = unstable_cache(
  async (): Promise<HitLife[]> => {
    const db = getSiteDb();
    return db ? getHitLives(db) : [];
  },
  ["hit-lives-v2"],
  { revalidate: 3600, tags: [DATA_TAG] },
);
// Hits grouped by how often they published before their best week.
export const getCachedCadence = unstable_cache(
  async (): Promise<(LifeSummary & { lo: number; hi: number })[]> => {
    const db = getSiteDb();
    return db ? cadenceLives(db, await getHitLives(db)) : [];
  },
  ["cadence-v2"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// The latest Top Earning list as [universeId, rank, effective rank] rows, for
// pages that add a rank column to games they already have.
export const getCachedEarningRanks = unstable_cache(
  async (): Promise<[number, number, number][]> => {
    const db = getSiteDb();
    if (!db) return [];
    const rows = await db.query<{ id: number; rank: number; eff_rank: number }>(
      `with ${EARNING_WEEK}
       select universe_id::float8 as id, rank, w.eff_rank from earning_ranks join earning_week w using (universe_id)
       where day = (select max(day) from earning_ranks)`,
    );
    return rows.map((r) => [r.id, r.rank, r.eff_rank]);
  },
  ["earning-ranks-v2"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// The Top Earning list with modelled revenue, for the Revenue page.
export const getCachedRevenuePage = unstable_cache(
  async (): Promise<RevenuePage | null> => {
    const db = getSiteDb();
    return db ? getRevenuePage(db) : null;
  },
  ["revenue-page-v2"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Game pass prices by subgenre, for the Game passes page and game pages.
export const getCachedPassPricing = unstable_cache(
  async (): Promise<PassPricing | null> => {
    const db = getSiteDb();
    return db ? getPassPricing(db) : null;
  },
  ["pass-pricing-v1"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Tracked and lifetime revenue for every game in the Top Earning list.
export const getCachedListedTotals = unstable_cache(
  async (): Promise<GameTotals[]> => {
    const db = getSiteDb();
    if (!db) return [];
    const revenue = await getRevenuePage(db).catch(() => null);
    return revenue ? getGameTotals(db, revenue.games.map((g) => g.universeId), revenue.games) : [];
  },
  ["listed-totals-v1"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Every studio with a tracked game, ranked by modelled revenue.
export const getCachedStudios = unstable_cache(
  async (): Promise<StudioRow[]> => {
    const db = getSiteDb();
    if (!db) return [];
    const revenue = await getRevenuePage(db).catch(() => null);
    return getStudios(db, revenue?.games ?? []);
  },
  ["studios-v1"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Update impact across every game since May: a heavy query, refreshed hourly.
export const getCachedUpdateImpact = unstable_cache(
  async (): Promise<UpdateImpact | null> => {
    const db = getSiteDb();
    return db ? getUpdateImpact(db) : null;
  },
  ["update-impact-v3"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// Launch percentile curves, per genre: a heavy query over every launch since
// May, and the curves move slowly, so a few hours is fresh enough.
export const getCachedLaunchCurves = unstable_cache(
  async (genre: string | null): Promise<LaunchCurves | null> => {
    const db = getSiteDb();
    return db ? getLaunchCurves(db, genre) : null;
  },
  ["launch-curves-v2"],
  { revalidate: 3 * 3600, tags: [DATA_TAG] },
);

// Name patterns and genre signals for the Ideas page, per genre, hourly.
export const getCachedIdeas = unstable_cache(
  async (genre: string | null): Promise<Ideas | null> => {
    const db = getSiteDb();
    return db ? getIdeas(db, genre) : null;
  },
  ["ideas-v5"],
  { revalidate: 3600, tags: [DATA_TAG] },
);

// One game for embeds and badges, which can be viewed far more often than
// the site itself: the data changes hourly, so half an hour is fresh enough.
export const getCachedWidgetGame = unstable_cache(
  async (universeId: number): Promise<WidgetGame | null> => {
    const db = getSiteDb();
    return db ? getWidgetGame(db, universeId) : null;
  },
  ["widget-game-v1"],
  { revalidate: 1800, tags: [DATA_TAG] },
);

// Explore's rows for one set of SQL-side filters. Explore is rendered per
// request, so without this every visit (and every filter a crawler tries)
// re-ran the week's query over every game. Half an hour, as the API promises.
// Packed: Next refuses to cache entries over 2 MB (see packRows).
const getCachedScreenRows = unstable_cache(
  async (f: ScreenerSqlFilters): Promise<PackedRows | null> => {
    const db = getSiteDb();
    const r = db ? await screenRows(db, f) : null;
    return r && packRows(r);
  },
  ["screen-rows-v2"],
  { revalidate: 1800, tags: [DATA_TAG] },
);

export async function getCachedScreen(f: ScreenerFilters): Promise<ScreenerResult | null> {
  const p = await getCachedScreenRows(sqlFilters(f));
  if (!p) return null;
  const r = unpackRows(p);
  return { asOfMs: r.asOfMs, day: r.day, ...applyFilters(r.rows, f) };
}
