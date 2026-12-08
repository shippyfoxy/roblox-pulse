import { AvgPlace } from "@/components/v2/AvgPlace";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { genreHref } from "@/components/v2/GenreChip";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getSiteDb } from "@/lib/db/site";
import { getCachedHitLives, getCachedPassPricing, getCachedRevenuePage, getCachedWeekAggregates } from "@/lib/trends/cached";
import { CREATOR_USD_PER_ROBUX, getGamePasses, type GamePass } from "@/lib/trends/passes";
import { getStudio, lifetimeNote, type TrackedGame } from "@/lib/trends/studio";
import { estMonthlyDevEx, fmtUsdEstimate, type RevenueEstimate } from "@/lib/trends/revenue";

// A monthly rate held for one day, as the lifetime figures count it.
const dayShare = (p: RevenueDay) => (p.source === "off" ? 0 : (p.mid * 12) / 365);
import { fmtDays, HIT_PLAYERS, lifeFor } from "@/lib/trends/lifespan";
import { getGameHistory, type GameHistory } from "@/lib/trends/game";
import { displayName } from "@/lib/trends/names";
import { DEVICE_LABELS } from "@/lib/trends/labels";
import { genreColor } from "@/lib/trends/genres";
import { getEarningDays, getEarningRanks, type EarningDay, type EarningRanks } from "@/lib/trends/earnings";
import { RevenueChart } from "@/components/v2/RevenueChart";
import { revenueDays, type RevenueDay } from "@/lib/trends/revenue-days";
import { getGameUpdates, type GameUpdates } from "@/lib/trends/updates";
import { getGameWelcome, type GameWelcome } from "@/lib/trends/welcome";
import { getRelatedGames, type Related } from "@/lib/trends/related";
import { FollowButton } from "@/components/v2/FollowButton";
import { ProOnly, Usd } from "@/components/pro/Pro";
import { getGameIcons, getGameScreenshots } from "@/lib/roblox/thumbnails";
import { fmtCompact, fmtDay, fmtInt, fmtPct, fmtWeekdayDay } from "@/lib/format";
import { UtcTime } from "@/components/v2/UtcTime";
import { niceMax } from "@/lib/stats";
import { GameIcon } from "@/components/v2/GameIcon";
import { StageBadge } from "@/components/v2/StageBadge";
import { PlayersChart } from "@/components/v2/PlayersChart";
import { BenchmarkScale, LikeRatioChart, NewVisitsChart, WeeklyCompare } from "@/components/v2/GameCharts";

export const revalidate = 3600;
export const maxDuration = 30;

// None are pre-built: each game page is rendered on its first visit, then
// cached and regenerated at most hourly.
export function generateStaticParams() {
  return [];
}

const loadGame = cache(async (id: number): Promise<GameHistory | null> => {
  const db = getSiteDb();
  if (!db) return null;
  return getGameHistory(db, id, { loadAggregates: getCachedWeekAggregates });
});

const loadEarning = cache(async (id: number): Promise<EarningRanks | null> => {
  const db = getSiteDb();
  return db ? getEarningRanks(db, id) : null;
});

// Only for games that have been on the list: everything else would be one flat "under" line.
const loadEarningDays = cache(async (id: number): Promise<EarningDay[]> => {
  const db = getSiteDb();
  return db ? getEarningDays(db, id).catch(() => []) : [];
});

const loadUpdates = cache(async (id: number): Promise<GameUpdates | null> => {
  const db = getSiteDb();
  return db ? getGameUpdates(db, id).catch(() => null) : null;
});

const loadWelcome = cache(async (id: number, genre: string): Promise<GameWelcome | null> => {
  const db = getSiteDb();
  return db ? getGameWelcome(db, id, genre).catch(() => null) : null;
});

// Revenue is shown to everyone while the Pro paywall is off, as on studio pages.
const loadLifetime = cache(async (g: GameHistory) => {
  const db = getSiteDb();
  if (!db || !g.creator) return null;
  const revenue = await getCachedRevenuePage().catch(() => null);
  const s = await getStudio(db, g.creator.kind, g.creator.id, revenue?.games ?? [], g.universeId).catch(() => null);
  return s?.tracked[0] ?? null;
});

const loadPasses = cache(async (id: number) => {
  const db = getSiteDb();
  return db ? getGamePasses(db, id).catch(() => null) : null;
});

// A game's passes beside what its subgenre (or genre) charges.
function PassList({ passes, readOn, median, basis }: { passes: GamePass[]; readOn: string; median: number | null; basis: string }) {
  const onSale = passes.filter((p) => p.price !== null && p.price > 0);
  const own = onSale.map((p) => p.price!).sort((a, b) => a - b);
  const ownMedian = own.length ? (own[Math.floor((own.length - 1) / 2)] + own[Math.ceil((own.length - 1) / 2)]) / 2 : null;
  return (
    <section aria-labelledby="passes" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="passes" className="font-heading text-[22px] font-bold">
          Game passes
        </h2>
        <Link href="/passes" className="text-[13px] text-link hover:underline">
          Prices by subgenre
        </Link>
      </div>
      <p className="text-sm text-text-2">
        {onSale.length ? `${onSale.length} on sale${ownMedian !== null ? `, median ${Math.round(ownMedian).toLocaleString("en-GB")} Robux` : ""}` : "None on sale"}
        {median !== null ? `; ${basis} games charge a median of ${Math.round(median).toLocaleString("en-GB")}.` : "."} Roblox shows prices, not how many
        sell.
      </p>
      {passes.length ? (
        <ul className="flex flex-col text-sm tabular-nums">
          {passes.slice(0, 30).map((p) => (
            <li key={p.id} className="flex items-baseline justify-between gap-3 border-t border-rule py-2 first:border-t-0">
              <span className="min-w-0 break-words">{p.name}</span>
              <span className="shrink-0 text-right">
                {p.price !== null && p.price > 0 ? (
                  <>
                    {p.price.toLocaleString("en-GB")} Robux
                    <span className="block text-xs text-muted-foreground sm:ml-2 sm:inline">
                      about ${(p.price * CREATOR_USD_PER_ROBUX).toFixed(2)} to the creator
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">not on sale</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-[13px] text-muted-foreground">
        Read {readOn}.{passes.length > 30 ? ` The 30 cheapest of ${passes.length} shown.` : ""}
      </p>
    </section>
  );
}

const loadRelated = cache(async (id: number): Promise<Related | null> => {
  const db = getSiteDb();
  return db ? getRelatedGames(db, id).catch(() => null) : null;
});

const DAY_MS = 86_400_000;
// "34 days after its peak" / "120 days before": where a namesake sits against this game's best week.
function vsPeak(ms: number, peakMs: number): string {
  const d = Math.round((ms - peakMs) / DAY_MS);
  return d === 0 ? "in its peak week" : `${fmtInt(Math.abs(d))} days ${d > 0 ? "after" : "before"} its peak`;
}

function parseId(raw: string): number | null {
  if (!/^\d{1,20}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = parseId((await params).id);
  const g = id ? await loadGame(id).catch(() => undefined) : null;
  if (g === undefined) return { title: "Game history: Roblox Pulse" };
  if (!g) return { title: "Game not found: Roblox Pulse" };
  const name = displayName(g.name);
  return {
    title: `${name}: player history on Roblox Pulse`,
    description: `Daily concurrent players, visits and genre benchmarks for ${name} on Roblox, tracked since ${fmtDay(g.daily[0].dayMs)}.`,
  };
}

const ordinal = (n: number) => {
  const r = Math.round(n);
  const s = r % 100 >= 11 && r % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[r % 10] ?? "th";
  return `${r}${s}`;
};

function Tile({ label, value, hint }: { label: string; value: string; hint: ReactNode }) {
  return (
    <div className="flex-[1_1_150px] sm:flex-[1_1_220px] rounded-2xl border border-border bg-card px-5 py-4">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="mt-1 font-heading text-[26px] sm:text-[34px] font-extrabold tracking-tight">{value}</div>
      <div className="text-[13px] text-muted-foreground">{hint}</div>
    </div>
  );
}

const yearOf = (ms: number) => `${fmtDay(ms)} ${new Date(ms).getUTCFullYear()}`;

// Three modelled figures side by side: the pace now, what we saw, and the rough whole life.
function RevenueBlock({ m, rank, studioHref }: { m: TrackedGame; rank: number | null; studioHref: string | null }) {
  const month = rank !== null ? estMonthlyDevEx(rank)! : m.months[m.months.length - 1].est;
  // Off the Top Earning list: all we know is that it earns less than the lowest-ranked game.
  const capped = rank === null && m.months[m.months.length - 1].source === "capped" && month.low === month.high;
  const range = (e: RevenueEstimate) => `${fmtUsdEstimate(e.low)} to ${fmtUsdEstimate(e.high)}`;
  const fig = (label: string, value: string, sub: string, hint: ReactNode, amber = false) => (
    <div className="flex-[1_1_220px] px-5 py-4">
      <div className="text-[13px] text-muted-foreground">{label}</div>
      <div className="mt-1 font-heading text-[26px] font-extrabold tracking-tight sm:text-[30px]">{value}</div>
      <div className="text-[13px] text-text-2">{sub}</div>
      <div className={`mt-1 text-[12.5px] ${amber ? "text-gold" : "text-muted-foreground"}`}>{hint}</div>
    </div>
  );
  // Tracked from its first days: the two totals are the same figure, so show it once.
  const fromStart = !m.lifetime || m.lifetime.trackedShare >= 0.95;
  const launched = m.createdMs ? `launched ${yearOf(m.createdMs)}` : null;
  return (
    <section aria-labelledby="revenue" className="flex flex-col gap-2">
      <h2 id="revenue" className="font-heading text-[22px] font-bold">
        Estimated revenue <span className="text-base font-normal text-muted-foreground">creator payout, modelled</span>
      </h2>
      <div className="flex flex-wrap divide-rule rounded-2xl border border-border bg-card sm:divide-x">
        {fig(
          "Earning now",
          capped ? `under ${fmtUsdEstimate(month.high)} a month` : `${fmtUsdEstimate(month.mid)} a month`,
          capped ? "off the Top Earning list" : `${range(month)} a month`,
          capped
            ? `under ${fmtUsdEstimate(month.high * 12)} a year at this pace; below the lowest-ranked game`
            : `about ${fmtUsdEstimate(month.mid * 12)} a year if this pace held; ${rank !== null ? "from its average Top Earning place over the last 7 daily lists" : "from this month so far"}`,
        )}
        {fromStart
          ? fig(
              m.lifetime ? "Since launch" : "Since we started tracking",
              fmtUsdEstimate(m.total.mid),
              range(m.total),
              m.lifetime ? `tracked from its first days, ${yearOf(m.firstSeenMs)}${launched ? `; ${launched}` : ""}` : `since ${yearOf(m.firstSeenMs)}, month by month`,
            )
          : null}
        {!fromStart && m.lifetime ? (
          <>
            {fig("Since we started tracking", fmtUsdEstimate(m.total.mid), range(m.total), `since ${yearOf(m.firstSeenMs)}, month by month`)}
            {fig(
              "Since launch, rough",
              fmtUsdEstimate(m.lifetime.est.mid),
              range(m.lifetime.est),
              `${launched ? `${launched}; ` : ""}${lifetimeNote(m.lifetime)}`,
              m.lifetime.trackedShare < 0.25,
            )}
          </>
        ) : null}
      </div>
      <p className="text-[13px] text-muted-foreground">
        The large figure is the central estimate; the range under it is where the model puts it.{" "}
        {fromStart
          ? null
          : "Since launch assumes every earlier visit earned what a visit earns now, so it reads low for a game that earned more per visit at its height and high for one that earns more now."}{" "}
        {studioHref ? (
          <Link href={studioHref} className="text-link underline">
            Month by month
          </Link>
        ) : null}
        {studioHref ? " · " : null}
        <Link href="/methodology#lifetime" className="text-link underline">
          How it is estimated
        </Link>
      </p>
    </section>
  );
}

function takeaways(g: GameHistory, genreLabel: string): string[] {
  const out: string[] = [];
  const b = g.bench;
  if (b?.players && b.players.topPct !== undefined && b.players.topPct <= 5) {
    const t = b.players.topPct < 1 ? b.players.topPct.toFixed(1) : String(Math.max(1, Math.round(b.players.topPct)));
    out.push(`Top ${t}% of ${b.players.n} ${genreLabel} games for players this week.`);
  }
  if (b?.session) {
    const diff = b.session.value / b.session.p50 - 1;
    if (Math.abs(diff) >= 0.15) {
      out.push(
        `Sessions run about ${Math.round(Math.abs(diff) * 100)}% ${diff > 0 ? "longer" : "shorter"} than the typical ${genreLabel} game (${b.session.value.toFixed(1)} vs ${b.session.p50.toFixed(1)} minutes, estimated).`,
      );
    }
  }
  const sat = g.rhythm?.find((r) => r.dow === 6);
  if (sat && Math.abs(sat.game - sat.all) >= 15) {
    out.push(
      `${sat.game > sat.all ? "More" : "Less"} weekend-driven than Roblox overall: Saturdays run at ${Math.round(sat.game)}% of its weekly average, against ${Math.round(sat.all)}%.`,
    );
  }
  if (b?.favourites && b.favourites.percentile !== undefined) {
    if (b.favourites.percentile < 25 || b.favourites.percentile > 75) {
      out.push(
        `${b.favourites.percentile < 25 ? "Fewer" : "More"} favourites per visit than most games its size (${b.favourites.value.toFixed(2)} per 1,000 visits, against a median of ${b.favourites.p50.toFixed(2)}).`,
      );
    }
  }
  if (g.cur7 !== null && g.cur7 < g.peak7 * 0.95) {
    out.push(`At ${Math.round((100 * g.cur7) / g.peak7)}% of its best 7-day average, set in the week to ${fmtDay(g.peak7DayMs)}.`);
  }
  return out.slice(0, 4);
}

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const id = parseId((await params).id);
  if (!id) notFound();
  const g = await loadGame(id).catch((err) => {
    console.error("[games] database query failed:", err);
    return undefined;
  });
  // A failed read is not a missing game: a 404 here would tell search engines the page is gone.
  if (g === undefined) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-16 md:px-6">
        <h1 className="font-heading text-4xl font-extrabold tracking-tight">Game history</h1>
        <p className="mt-4 text-text-2">Game pages are temporarily unavailable. Please try again shortly.</p>
      </main>
    );
  }
  if (!g) notFound();

  const [icons, shots, earning, updates, welcome, related, hitLives, money, passes, passPricing] = await Promise.all([
    getGameIcons([g.universeId]),
    // Roblox can list the same screenshot twice.
    getGameScreenshots(g.universeId).then((urls) => [...new Set(urls)]),
    loadEarning(g.universeId),
    loadUpdates(g.universeId),
    loadWelcome(g.universeId, g.genre),
    loadRelated(g.universeId),
    getCachedHitLives().catch(() => []),
    loadLifetime(g),
    loadPasses(g.universeId),
    getCachedPassPricing().catch(() => null),
  ]);
  const earningDays = earning?.best ? await loadEarningDays(g.universeId) : [];
  const revPoints = revenueDays(g.daily, earningDays);
  const passGroup =
    passPricing?.subgenres.find((p) => p.genre === g.genre && p.subgenre === g.genreL2) ?? null;
  const life = hitLives.find((h) => h.universeId === g.universeId) ?? null;
  const lifeBench = hitLives.length ? lifeFor(hitLives, g.genre, g.genreL2) : null;
  const welcomeLast = welcome?.days[welcome.days.length - 1];
  const name = displayName(g.name);
  const robloxHref = g.canonicalUrlPath ? `https://www.roblox.com${g.canonicalUrlPath}` : null;
  const first = g.daily[0];
  const last = g.daily[g.daily.length - 1];
  const peakPoint = g.daily.find((d) => d.dayMs === g.peak7DayMs) ?? last;
  const visits = g.daily.filter((d) => d.newVisits !== null).map((d) => ({ dayMs: d.dayMs, v: d.newVisits! }));
  const likes = g.daily
    .filter((d) => d.upVotes !== null && d.downVotes !== null && d.upVotes + d.downVotes > 0)
    .map((d) => ({ dayMs: d.dayMs, ratio: d.upVotes! / (d.upVotes! + d.downVotes!) }));
  const notes = takeaways(g, g.genre);
  const genreHue = genreColor(g.genre);
  const sat = g.rhythm?.find((r) => r.dow === 6);
  const b = g.bench;

  const playersMax = b?.players ? 10 ** Math.ceil(Math.log10(Math.max(b.players.value, b.players.p99 ?? b.players.p90) * 1.2)) : 0;
  const sessionMax = b?.session ? Math.max(30, Math.ceil(Math.max(b.session.value, b.session.p90) / 5) * 5) : 0;
  const favMax = b?.favourites ? niceMax(Math.max(b.favourites.value, b.favourites.p90) * 1.1).max : 0;

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-7 px-4 pb-16 pt-6 md:px-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap gap-2 text-[13px] text-muted-foreground">
        <Link href="/" className="text-text-2 hover:text-foreground">
          Trends
        </Link>
        <span aria-hidden="true">/</span>
        <Link href={genreHref(g.genre)} className="text-text-2 hover:text-foreground">
          {g.genre}
        </Link>
        {g.genreL2 ? (
          <>
            <span aria-hidden="true">/</span>
            <Link
              href={`/explore?launched=any&genre=${encodeURIComponent(g.genre)}&sub=${encodeURIComponent(g.genreL2)}`}
              className="text-text-2 hover:text-foreground"
            >
              {g.genreL2}
            </Link>
          </>
        ) : null}
        <span aria-hidden="true">/</span>
        <span>{name}</span>
      </nav>

      {/* Over a screenshot the hero keeps the dark theme, so its text stays readable in light mode. */}
      <section
        className={`relative flex items-end overflow-hidden rounded-3xl border border-border ${shots.length ? "dark min-h-[380px] text-foreground" : "bg-card"}`}
      >
        {shots[0] ? (
          <>
            <Image src={shots[0]} alt={`${name} screenshot`} fill unoptimized priority className="object-cover" sizes="100vw" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(11,13,16,0)_30%,rgba(11,13,16,0.92)_85%)]" />
          </>
        ) : null}
        <div className="relative flex w-full flex-wrap items-end justify-between gap-5 p-6 md:p-7">
          <div className="flex min-w-0 flex-wrap items-end gap-4">
            <GameIcon url={icons.get(g.universeId)} name={name} size={104} ring="#0b0d10" />
            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {g.stage ? <StageBadge stage={g.stage} /> : null}
                <Link
                  href={genreHref(g.genre)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[rgba(11,13,16,0.75)] px-2.5 py-0.5 text-xs font-medium hover:underline"
                  style={{ boxShadow: `inset 0 0 0 1px ${genreHue}99` }}
                >
                  <span aria-hidden="true" className="inline-block size-2 rounded-full" style={{ background: genreHue }} />
                  {g.genre}
                  {g.genreL2 ? ` › ${g.genreL2}` : ""}
                </Link>
                {g.rank !== null && g.rank <= 10 ? (
                  <span className="inline-flex items-center rounded-full bg-[rgba(11,13,16,0.75)] px-2.5 py-0.5 text-xs font-medium shadow-[inset_0_0_0_1px_var(--input)]">
                    #{g.rank} most played
                  </span>
                ) : null}
              </div>
              <h1 className="font-heading text-4xl font-extrabold leading-none tracking-[-0.03em] md:text-[56px]">{name}</h1>
              <p className="text-sm text-text-soft">
                by{" "}
                {g.studioHref ? (
                  <Link href={g.studioHref} className="underline decoration-text-soft/40 underline-offset-2 hover:text-foreground">
                    {g.creatorName}
                  </Link>
                ) : (
                  g.creatorName
                )}
                {g.createdMs ? ` · Created ${fmtDay(g.createdMs)} ${new Date(g.createdMs).getUTCFullYear()}` : ""}
                {g.ageRecommendation ? ` · ${g.ageRecommendation}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex h-11 items-center">
              <FollowButton kind="g" value={String(g.universeId)} label={name} />
            </span>
            {robloxHref ? (
              <a href={robloxHref} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center rounded-xl bg-[rgba(11,13,16,0.8)] px-4 text-sm font-medium shadow-[inset_0_0_0_1px_#3a4250] hover:bg-secondary">
                Open on Roblox<span className="sr-only"> (opens Roblox)</span>
              </a>
            ) : null}
            <ProOnly label="Download data">
            <a
                href={`/api/v1/games/${g.universeId}/history?from=2026-05-01&format=csv`}
                className="inline-flex h-11 items-center rounded-xl bg-rise px-4 text-sm font-bold text-background hover:brightness-110"
              >
                Download daily CSV
              </a>
            </ProOnly>
          </div>
        </div>
      </section>

      {shots.length > 1 ? (
        <div className="hidden flex-wrap gap-3 sm:flex">
          {shots.map((s, i) => (
            <div key={s} className="relative aspect-video min-w-0 flex-[1_1_240px] overflow-hidden rounded-2xl border border-border">
              <Image src={s} alt={`${name} screenshot ${i + 1}`} fill unoptimized className="object-cover" sizes="(min-width: 768px) 33vw, 100vw" />
            </div>
          ))}
        </div>
      ) : null}

      <section aria-label="Key figures" className="flex flex-wrap gap-3">
        <Tile label="Peak 7-day average" value={fmtCompact(g.peak7)} hint={`week to ${fmtDay(g.peak7DayMs)}`} />
        {g.cur7 !== null ? (
          <Tile
            label="Now"
            value={`${Math.round((100 * g.cur7) / g.peak7)}% of peak`}
            hint={`7-day average ${fmtCompact(g.cur7)}${g.wowPct !== null ? `, ${fmtPct(g.wowPct)} on last week` : ""}`}
          />
        ) : (
          <Tile label="Now" value="Not seen this week" hint={`last tracked ${fmtDay(last.dayMs)}`} />
        )}
        {g.daysToMillion !== null ? (
          <Tile label="Creation to 1M" value={`${g.daysToMillion} days`} hint="to a 1M 7-day average" />
        ) : g.rank !== null ? (
          <Tile label="Rank this week" value={`#${fmtInt(g.rank)}`} hint="by 7-day average players" />
        ) : (
          <Tile label="Tracked for" value={`${g.daily.length} days`} hint={`since ${fmtDay(first.dayMs)}`} />
        )}
        <Tile label="Highest single reading" value={fmtCompact(g.highest.players)} hint={<>{fmtWeekdayDay(g.highest.atMs)}, <UtcTime ms={g.highest.atMs} /></>} />
        {earning?.latest ? (
          <Tile
            label="Top Earning rank"
            value={`#${earning.latest.rank}`}
            hint={
              <>
                <Usd rank={earning.latest.effRank} kind="range" prefix="est. " suffix=" a month in payouts (modelled)" />
                <AvgPlace rank={earning.latest.rank} effRank={earning.latest.effRank} className="block" />
              </>
            }
          />
        ) : earning?.best ? (
          <Tile label="Top Earning rank" value="Not ranked now" hint={`best #${earning.best.rank}, ${fmtDay(earning.best.dayMs)}`} />
        ) : null}
      </section>
      {earning?.latest || earning?.best ? (
        <p className="-mt-3 text-[13px] text-muted-foreground">
          Top Earning is Roblox&apos;s daily list of games by Robux spent over the previous 7 days. Roblox publishes the order, not amounts, so
          the payout range is an estimate from the game&apos;s average place across the last 7 daily lists.{" "}
          <Link href="/methodology#revenue" className="text-link underline">
            How it is estimated
          </Link>
        </p>
      ) : null}

      {money && money.months.length ? <RevenueBlock m={money} rank={earning?.latest?.effRank ?? null} studioHref={g.studioHref} /> : null}

      {earningDays.filter((d) => d.rank !== null).length >= 2 ? (
        <section aria-labelledby="revenue-days" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
          <h2 id="revenue-days" className="font-heading text-[22px] font-bold">
            Revenue day by day <span className="text-base font-normal text-muted-foreground">modelled from each daily Top Earning list</span>
          </h2>
          <p className="text-[13px] text-muted-foreground">
            From {fmtDay(earningDays[0].dayMs)}, when Pulse began recording the lists: a place on the list maps to one fixed payout, so a game
            that holds its place would draw a flat line. Instead each day is its 7-day players times the payout per player its places on the
            surrounding week of lists imply. The ranks set the level, players set the shape, and over any week it adds up to what the ranks
            say. Each list covers Robux spent over the previous 7 days, so a lift from an update shows over the following week. Before the
            lists, the dashed line uses its payout per player over all listed days, easing into its first week&apos;s rate over the 14 days
            before them so the two meet; it follows players, not spending. Summed day by day,
            the line comes to about <strong className="text-foreground">{fmtUsdEstimate(revPoints.reduce((a, p) => a + dayShare(p), 0))}</strong>{" "}
            since {fmtDay(revPoints[0].dayMs)}.{" "}
            Which tags count as events is a guess from the tag.{" "}
            <Link href="/methodology#updates" className="text-link underline">
              How updates are detected
            </Link>
            . Tap or hover for the day.
          </p>
          <RevenueChart
            points={revPoints}
            markers={(updates?.timeline ?? []).map((t) => ({ dayMs: t.dayMs, kind: t.kind, name: t.name }))}
            publishDays={updates?.publishDays ?? []}
            summary={`Estimated monthly payout for ${name}: from its players and each daily Top Earning list since ${fmtDay(earningDays[0].dayMs)}, and from its players before that.`}
          />
        </section>
      ) : null}

      {passes ? (
        <PassList
          passes={passes.passes}
          readOn={passes.readOn}
          median={passGroup?.price?.median ?? passPricing?.all.price?.median ?? null}
          basis={passGroup ? (passGroup.subgenre ?? g.genre) : "all tracked"}
        />
      ) : null}

      <div className="-mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
        <ProOnly label="Pro: all history as CSV, daily, weekly or monthly">
          <span>
            All history as CSV:{" "}
        <a href={`/api/v1/games/${g.universeId}/history?from=2026-05-01&format=csv`} className="text-link underline">
          daily
        </a>
        ,{" "}
        <a href={`/api/v1/games/${g.universeId}/history?resolution=weekly&from=2026-05-01&format=csv`} className="text-link underline">
          weekly
        </a>{" "}
        or{" "}
        <a href={`/api/v1/games/${g.universeId}/history?resolution=monthly&format=csv`} className="text-link underline">
          monthly
        </a>
        , with Top Earning rank and modelled revenue.{" "}
        <Link href="/api#history-fields" className="text-link underline">
          Fields
        </Link>
          </span>
        </ProOnly>
      </div>

      <section aria-labelledby="players" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 pb-4 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="players" className="font-heading text-[22px] font-bold">
            Concurrent players, {fmtDay(first.dayMs)} to {fmtDay(last.dayMs)}
          </h2>
          <div className="flex flex-wrap gap-4 text-[13px] text-text-2">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-[3px] w-5 rounded bg-rise" />7-day average
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="inline-block h-[2px] w-5 rounded bg-mark" />Daily average
            </span>
          </div>
        </div>
        {g.daily.length >= 2 ? (
          <div className="overflow-x-auto"><div className="min-w-[620px]"><PlayersChart
            points={g.daily.map((d) => ({ dayMs: d.dayMs, avg: d.avg, r7: d.r7 }))}
            peak={{ dayMs: peakPoint.dayMs, avg: peakPoint.avg, r7: peakPoint.r7 }}
            summary={`Concurrent players for ${name} from ${fmtDay(first.dayMs)} to ${fmtDay(last.dayMs)}. 7-day average peaked at ${fmtCompact(g.peak7)} in the week to ${fmtDay(g.peak7DayMs)}${g.cur7 !== null ? ` and is ${fmtCompact(g.cur7)} now` : ""}. Use the arrow keys to step through days.`}
          /></div></div>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">Only one day of data so far.</p>
        )}
        <p className="text-[13px] text-muted-foreground">
          Daily average of each day&apos;s readings. Days are placed by date, so gaps show where the game was not in Roblox&apos;s
          discovery lists. Hover or use the arrow keys for exact numbers.
        </p>
        <details className="text-sm">
          <summary className="cursor-pointer text-link">Show the daily numbers</summary>
          <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[560px] border-collapse tabular-nums">
              <thead className="sticky top-0 bg-card">
                <tr className="text-right text-xs text-muted-foreground">
                  <th scope="col" className="px-3 py-2 text-left font-medium">Day</th>
                  <th scope="col" className="px-3 py-2 font-medium">Daily average</th>
                  <th scope="col" className="px-3 py-2 font-medium">7-day average</th>
                  <th scope="col" className="px-3 py-2 font-medium">Highest</th>
                  <th scope="col" className="px-3 py-2 font-medium">New visits</th>
                  <th scope="col" className="px-3 py-2 font-medium">Readings</th>
                </tr>
              </thead>
              <tbody className="text-right">
                {[...g.daily].reverse().map((d) => (
                  <tr key={d.dayMs} className="border-t border-rule">
                    <th scope="row" className="px-3 py-1.5 text-left font-normal">{fmtDay(d.dayMs)}</th>
                    <td className="px-3 py-1.5">{fmtInt(d.avg)}</td>
                    <td className="px-3 py-1.5">{fmtInt(d.r7)}</td>
                    <td className="px-3 py-1.5">{fmtInt(d.max)}</td>
                    <td className="px-3 py-1.5">{d.newVisits === null ? "—" : fmtInt(d.newVisits)}</td>
                    <td className="px-3 py-1.5">{d.samples}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section aria-labelledby="bench" className="flex flex-col gap-4 rounded-2xl border border-border bg-card px-6 py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="bench" className="font-heading text-[22px] font-bold">
            How it compares
          </h2>
          <span className="text-[13px] text-muted-foreground">This week, against other {g.genre} games with 1,000+ players</span>
        </div>
        {!b ? (
          <p className="text-sm text-text-2">Benchmarks need a 7-day average of at least 1,000 players this week.</p>
        ) : (
          <>
            {b.players ? (
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-rule pb-4">
                <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                  <span className="text-[13px] text-muted-foreground">Players, 7-day average</span>
                  <span className="flex flex-wrap items-baseline gap-2.5">
                    <span className="font-heading text-[28px] font-extrabold">{fmtInt(b.players.value)}</span>
                    {b.players.p99 !== undefined && b.players.value > b.players.p99 ? (
                      <span className="rounded-full bg-gold/16 px-2.5 py-0.5 text-xs font-bold">Outlier</span>
                    ) : null}
                  </span>
                  <span className="text-[13px] text-text-2">
                    Top {b.players.topPct! < 1 ? b.players.topPct!.toFixed(1) : Math.max(1, Math.round(b.players.topPct!))}% of {b.players.n} {g.genre} games
                  </span>
                </div>
                <BenchmarkScale
                  value={b.players.value}
                  valueLabel={fmtCompact(b.players.value)}
                  min={1000}
                  max={playersMax}
                  log
                  minLabel="1k · log scale"
                  maxLabel={fmtCompact(playersMax)}
                  marks={[
                    { value: b.players.p50, label: `median ${fmtCompact(b.players.p50)}`, strong: true },
                    { value: b.players.p90, label: `top 10% ${fmtCompact(b.players.p90)}` },
                    ...(b.players.p99 !== undefined ? [{ value: b.players.p99, label: `top 1% ${fmtCompact(b.players.p99)}` }] : []),
                  ]}
                  label={`Players on a log scale: the median ${g.genre} game has ${fmtInt(b.players.p50)}, the top 10% start at ${fmtInt(b.players.p90)}. ${name} has ${fmtInt(b.players.value)}.`}
                />
              </div>
            ) : (
              <p className="border-b border-rule pb-4 text-sm text-text-2">
                Too few {g.genre} games this week (under 15) for a player benchmark.
              </p>
            )}
            {b.session ? (
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-rule pb-4">
                <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                  <span className="text-[13px] text-muted-foreground">Estimated session length</span>
                  <span className="font-heading text-[28px] font-extrabold">{b.session.value.toFixed(1)} min</span>
                  <span className="text-[13px] text-text-2">
                    {ordinal(b.session.percentile!)} percentile of {b.session.n} {g.genre} games
                  </span>
                </div>
                <BenchmarkScale
                  value={b.session.value}
                  valueLabel={`${b.session.value.toFixed(1)} min`}
                  min={0}
                  max={sessionMax}
                  band={[b.session.p25!, b.session.p75!]}
                  minLabel="0 min"
                  maxLabel={`${sessionMax} min`}
                  marks={[
                    { value: b.session.p50, label: `median ${b.session.p50.toFixed(1)}`, strong: true },
                    { value: b.session.p90, label: `top 10% ${b.session.p90.toFixed(1)}` },
                  ]}
                  label={`Session length: the middle half of ${g.genre} games run ${b.session.p25!.toFixed(1)} to ${b.session.p75!.toFixed(1)} minutes, median ${b.session.p50.toFixed(1)}. ${name} is at ${b.session.value.toFixed(1)}.`}
                />
              </div>
            ) : null}
            {b.favourites ? (
              <div className="flex flex-wrap items-center gap-x-7 gap-y-3">
                <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1">
                  <span className="text-[13px] text-muted-foreground">Favourites per 1,000 visits</span>
                  <span className="font-heading text-[28px] font-extrabold">{b.favourites.value.toFixed(2)}</span>
                  <span className="text-[13px] text-text-2">
                    {b.favourites.value >= b.favourites.p50 ? "Above" : "Below"} the median of the {b.favourites.n} games with {b.favourites.cohort}
                  </span>
                </div>
                <BenchmarkScale
                  value={b.favourites.value}
                  valueLabel={b.favourites.value.toFixed(2)}
                  min={0}
                  max={favMax}
                  minLabel="0"
                  maxLabel={String(favMax)}
                  marks={[
                    { value: b.favourites.p25!, label: b.favourites.p25!.toFixed(2) },
                    { value: b.favourites.p50, label: `median ${b.favourites.p50.toFixed(2)}`, strong: true },
                    { value: b.favourites.p90, label: `top 10% ${b.favourites.p90.toFixed(2)}` },
                  ]}
                  label={`Favourites per 1,000 visits among games with ${b.favourites.cohort}: lower quarter from ${b.favourites.p25!.toFixed(2)}, median ${b.favourites.p50.toFixed(2)}, top 10% from ${b.favourites.p90.toFixed(2)}. ${name} is at ${b.favourites.value.toFixed(2)}.`}
                />
              </div>
            ) : null}
            <aside aria-label="Note on calculation" className="flex flex-col gap-1.5 rounded-xl border border-dashed border-input px-4 py-3.5 text-[13px] text-text-2">
              <strong className="text-sm text-foreground">Note on calculation</strong>
              <span>
                Estimated session length is players divided by new visits per minute over the last week, so it is an
                estimate from public counters, not measured play time. GameAnalytics&apos;{" "}
                <a href="https://www.gameanalytics.com/reports/2026-roblox-report" className="text-link underline">
                  2026 Roblox report
                </a>{" "}
                puts the median Roblox session at 9.8 minutes, measured inside games; treat the two as different measures.
              </span>
              <span>Favourites are compared with games of similar lifetime visits, because favourites per visit fall as visits pile up.</span>
            </aside>
          </>
        )}
      </section>

      {g.rhythm || g.reach ? (
        <div className="flex flex-wrap gap-4">
          {g.rhythm ? (
            <section aria-labelledby="week" className="flex min-w-0 flex-[3_1_520px] flex-col gap-3 rounded-2xl border border-border bg-card px-6 pb-4 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="week" className="font-heading text-[22px] font-bold">
                  {sat && sat.game >= 140 ? "A Saturday game" : "Weekly rhythm"}
                </h2>
                <div className="flex flex-wrap gap-4 text-[13px] text-text-2">
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="inline-block size-3 rounded-[3px] bg-rise" />
                    {name}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden="true" className="inline-block size-3 rounded-[3px] bg-mark" />
                    All tracked games
                  </span>
                </div>
              </div>
              <div className="overflow-x-auto"><div className="min-w-[460px]"><WeeklyCompare rhythm={g.rhythm} name={name} /></div></div>
              <p className="text-sm text-text-2">
                Average players for each weekday over the last 20 weeks, as % of the weekly average.
                {sat ? ` Saturdays run at ${Math.round(sat.game)}%, against ${Math.round(sat.all)}% for all tracked games.` : ""}
              </p>
            </section>
          ) : null}
          {g.reach ? (
            <section aria-labelledby="reach" className="flex min-w-0 flex-[2_1_320px] flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
              <h2 id="reach" className="font-heading text-[22px] font-bold">
                Discovery reach
              </h2>
              <p className="text-sm text-text-2">
                In {g.reach.countries.length} of the {g.reach.totalCountries} country lists and {g.reach.devices.length} of the{" "}
                {g.reach.totalDevices} device lists we sample, on {fmtDay(g.asOfMs)}.
              </p>
              <ul className="flex flex-wrap gap-1.5 font-mono text-xs" aria-label="Countries">
                {g.reach.countries.map((c) => (
                  <li key={c} className="rounded-lg bg-rise/16 px-2 py-1 uppercase">
                    {c}
                  </li>
                ))}
              </ul>
              <ul className="flex flex-wrap gap-1.5 text-xs" aria-label="Devices">
                {g.reach.devices.map((d) => (
                  <li key={d} className="rounded-full border border-input px-2.5 py-1">
                    {DEVICE_LABELS[d] ?? d}
                  </li>
                ))}
              </ul>
              <p className="text-[13px] text-muted-foreground">
                {fmtInt(g.reach.inAll)} games were in every country list that day; {fmtInt(g.reach.inOne)} were in just one.
              </p>
            </section>
          ) : null}
        </div>
      ) : null}

      {visits.length >= 2 || likes.length >= 2 ? (
        <div className="flex flex-wrap gap-4">
          {visits.length >= 2 ? (
            <section aria-labelledby="visits" className="flex min-w-0 flex-[1_1_460px] flex-col gap-3 rounded-2xl border border-border bg-card px-6 pb-4 pt-5">
              <h2 id="visits" className="font-heading text-xl font-bold">
                New visits per day
              </h2>
              <div className="overflow-x-auto"><div className="min-w-[520px]"><NewVisitsChart points={visits} label={`New visits per day for ${name}, peaking at ${fmtCompact(Math.max(...visits.map((v) => v.v)))}.`} /></div></div>
              <p className="text-[13px] text-muted-foreground">
                Change in lifetime visits between days with data. Lifetime total: {fmtInt(g.latest.visits)}.
              </p>
            </section>
          ) : null}
          {likes.length >= 2 ? (
            <section aria-labelledby="likes" className="flex min-w-0 flex-[1_1_460px] flex-col gap-3 rounded-2xl border border-border bg-card px-6 pb-4 pt-5">
              <h2 id="likes" className="font-heading text-xl font-bold">
                Like ratio
              </h2>
              <div className="overflow-x-auto"><div className="min-w-[520px]"><LikeRatioChart points={likes} label={`Share of upvotes for ${name}, now ${(likes[likes.length - 1].ratio * 100).toFixed(1)}%.`} /></div></div>
              <p className="text-[13px] text-muted-foreground">
                Upvotes as a share of all votes
                {g.latest.upVotes !== null && g.latest.downVotes !== null
                  ? `: ${fmtInt(g.latest.upVotes)} up, ${fmtInt(g.latest.downVotes)} down.`
                  : "."}
              </p>
            </section>
          ) : null}
        </div>
      ) : null}

      {notes.length > 0 ? (
        <section aria-labelledby="takeaways" className="flex flex-col gap-3 rounded-2xl border border-rise/35 bg-rise/8 px-6 py-5">
          <h2 id="takeaways" className="font-heading text-[22px] font-bold">
            Takeaways
          </h2>
          <ul className="flex list-disc flex-col gap-2 pl-5 text-text-soft">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {updates && (updates.lastPublishMs || updates.announced.length) ? (
        <section aria-labelledby="updates" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="updates" className="font-heading text-[22px] font-bold">
              Updates
            </h2>
            <Link href="/updates" className="text-sm text-link hover:underline">
              Do updates bring players back?
            </Link>
          </div>
          <p className="text-sm text-text-2">
            {updates.lastPublishMs ? `Last published ${fmtDay(updates.lastPublishMs)}` : "No publishes recorded"}
            {updates.publishes30 ? `, on ${updates.publishes30} of the last 30 days.` : "."}
          </p>
          {updates.announced.length ? (
            <ul className="flex flex-col">
              {updates.announced.map((a, i) => (
                <li key={`${a.dayMs}-${i}`}className="flex flex-wrap items-baseline justify-between gap-3 border-t border-rule py-2.5 text-sm first:border-t-0">
                  <span className="min-w-0">
                    <span className="mr-2 text-muted-foreground">{fmtDay(a.dayMs)}</span>
                    {a.name}
                  </span>
                  <span className="tabular-nums">
                    {a.lift === null ? (
                      <span className="text-muted-foreground">too few players to measure</span>
                    ) : (
                      <>
                        <span className={a.lift >= 0 ? "text-rise" : "text-fall"}>{fmtPct(a.lift * 100)}</span>
                        <span className="text-muted-foreground"> two days after, against a week earlier</span>
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">No announced updates (new title tags) spotted since tracking began.</p>
          )}
        </section>
      ) : null}

      {welcome && welcomeLast ? (
        <section aria-labelledby="newplayers" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="newplayers" className="font-heading text-[22px] font-bold">
              New and returning players
            </h2>
            <span className="text-[13px] text-muted-foreground">Estimated from its &ldquo;{welcome.badgeName}&rdquo; badge</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <span className="font-heading text-[26px] sm:text-[34px] font-extrabold">{(welcomeLast.share * 100).toFixed(welcomeLast.share < 0.1 ? 1 : 0)}%</span>
            <span className="text-sm text-text-2">
              of joins were by new players in the 24 hours to {fmtDay(welcomeLast.dayMs)}: {fmtInt(welcomeLast.newPlayers)} new players against{" "}
              {fmtInt(welcomeLast.visits)} visits. The other {(100 - welcomeLast.share * 100).toFixed(welcomeLast.share < 0.1 ? 1 : 0)}% came back.
            </span>
          </div>
          {welcome.genreMedian !== null ? (
            <p className="text-sm text-text-2">
              {welcomeLast.share > welcome.genreMedian ? "More" : "Less"} reliant on new players than the median {g.genre} game (
              {(welcome.genreMedian * 100).toFixed(1)}% across {welcome.genreGames} games with a Welcome badge this week).
            </p>
          ) : null}
          {welcome.days.length > 1 ? (
            <ul className="flex flex-col text-sm tabular-nums">
              {welcome.days
                .slice(-14)
                .reverse()
                .map((d) => (
                  <li key={d.dayMs} className="flex justify-between gap-3 border-t border-rule py-2 first:border-t-0">
                    <span className="text-muted-foreground">{fmtDay(d.dayMs)}</span>
                    <span>
                      {fmtInt(d.newPlayers)} new · {(d.share * 100).toFixed(1)}% of joins
                    </span>
                  </li>
                ))}
            </ul>
          ) : null}
          <p className="text-[13px] text-muted-foreground">
            Most games give a Welcome badge on a player&apos;s first visit, so its awards in a day count new players. Visits count every join, so
            this is a share of joins, not of people: a returning player who joins three times counts three times. Read once a day for games
            averaging 1,000+ players that have such a badge.
          </p>
        </section>
      ) : null}

      {life && lifeBench ? (
        <section aria-labelledby="lifespan" className="flex flex-col gap-2 rounded-2xl border border-border bg-card px-6 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="lifespan" className="font-heading text-[22px] font-bold">
              How long it held
            </h2>
            <Link href="/genres#lifespan" className="text-sm text-link hover:underline">
              How long hits last, by subgenre
            </Link>
          </div>
          <p className="text-text-2">
            Its best week we saw ended {fmtDay(life.peakDayMs)} {new Date(life.peakDayMs).getUTCFullYear()} at {fmtInt(life.peak7)} players.{" "}
            {life.half === null
              ? `${fmtInt(life.followed)} days on, it is still above half that.`
              : `It fell below half ${fmtDays(life.halfEarly, life.half)} days later${
                  life.tenth === null ? ", and is still above a tenth." : ` and below a tenth ${fmtDays(life.tenthEarly, life.tenth)} days later.`
                }`}
          </p>
          <p className="text-text-2">
            A typical {lifeBench.group === "Every hit" ? "" : `${lifeBench.group} `}hit ({fmtInt(lifeBench.n)} made since mid-April that reached {fmtInt(HIT_PLAYERS)}{" "}
            players){" "}
            {lifeBench.halfMedian === null
              ? "has mostly not yet fallen below half"
              : `falls below half in ${fmtDays(lifeBench.halfEarly, lifeBench.halfMedian)} days`}
            {lifeBench.tenthMedian === null ? "" : ` and below a tenth in ${fmtDays(lifeBench.tenthEarly, lifeBench.tenthMedian)}`}.
            {life.half !== null && life.halfEarly !== null && lifeBench.halfMedian !== null && lifeBench.halfEarly !== null
              ? life.half < lifeBench.halfEarly * 0.75
                ? " This one fell faster than most."
                : life.halfEarly > lifeBench.halfMedian * 1.33
                  ? " This one held on longer than most."
                  : life.half <= lifeBench.halfMedian * 1.33 && life.halfEarly >= lifeBench.halfEarly * 0.75
                    ? " This one fell at about the usual pace."
                    : ""
              : ""}
          </p>
          <p className="text-[13px] text-muted-foreground">
            Measured on the 7-day average. {life.fresh ? "" : "It was made before tracking began, so its real peak may have come earlier. "}Until 25 October a game was only
            read while in the discovery lists, so a fall while a game was out of them is given as a range between two readings.
          </p>
        </section>
      ) : null}

      {related ? (
        <section aria-labelledby="related" className="flex flex-col gap-3 rounded-2xl border border-border bg-card px-6 py-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="related" className="font-heading text-[22px] font-bold">
              Sequels and copies
            </h2>
            {g.studioHref ? (
              <Link href={g.studioHref} className="text-sm text-link hover:underline">
                Studio page: {g.creatorName ?? "this studio"}
              </Link>
            ) : null}
          </div>
          {related.games.length ? (
            <>
              <p className="text-sm text-text-2">
                {fmtInt(related.total)} other {related.total === 1 ? "game is" : "games are"} named like this one
                {related.afterPeak ? `, ${fmtInt(related.afterPeak)} of them made after its peak week` : ""}.
                {related.total > related.games.length ? ` The ${related.games.length} biggest:` : ""}
              </p>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-sm tabular-nums">
                  <thead>
                    <tr className="text-right text-xs text-muted-foreground">
                      <th scope="col" className="py-2 pr-2 text-left font-medium">Game</th>
                      <th scope="col" className="px-2 py-2 text-left font-medium">By</th>
                      <th scope="col" className="px-2 py-2 text-left font-medium">Created</th>
                      <th scope="col" className="px-2 py-2 font-medium">Best week</th>
                      <th scope="col" className="py-2 pl-2 font-medium">Now</th>
                    </tr>
                  </thead>
                  <tbody className="text-right">
                    {related.games.map((r) => (
                      <tr key={r.universeId} className="border-t border-rule">
                        <th scope="row" className="max-w-[260px] truncate py-2 pr-2 text-left font-medium">
                          <Link href={`/games/${r.universeId}`} className="hover:text-link">
                            {displayName(r.name)}
                          </Link>
                        </th>
                        <td className="max-w-[180px] truncate px-2 py-2 text-left text-text-2">
                          {r.studioHref ? (
                            <Link href={r.studioHref} className="hover:text-link">
                              {r.creatorName ?? "Unknown"}
                            </Link>
                          ) : (
                            (r.creatorName ?? "Unknown")
                          )}
                          {r.sameCreator ? <span className="ml-2 rounded-full bg-rise/15 px-2 py-0.5 text-[11px] text-rise">Same studio</span> : null}
                        </td>
                        <td className="whitespace-nowrap px-2 py-2 text-left">
                          {r.createdMs === null ? (
                            "—"
                          ) : (
                            <>
                              {fmtDay(r.createdMs)} {new Date(r.createdMs).getUTCFullYear()}
                              <span className="block text-xs text-muted-foreground">
                                {g.createdMs && r.createdMs < g.createdMs ? "older than this game" : g.peak7DayMs ? vsPeak(r.createdMs, g.peak7DayMs) : null}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="px-2 py-2">{r.peak7 === null ? "—" : fmtInt(r.peak7)}</td>
                        <td className="py-2 pl-2">{r.cur7 === null ? <span className="text-muted-foreground">—</span> : fmtInt(r.cur7)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-sm text-text-2">No other game we track is named like this one: no sequel or copy under its name.</p>
          )}
          <p className="text-[13px] text-muted-foreground">
            Matched on the words of the name, with rare words counting for more{related.words.length ? ` (${related.words.join(", ")})` : ""}, across
            every game that has reached the discovery lists. A sequel under a new name won&apos;t show here. Best week is the highest 7-day average of
            players.
          </p>
        </section>
      ) : null}

      <section aria-labelledby="facts" className="rounded-2xl border border-border bg-card px-6 py-5">
        <h2 id="facts" className="mb-3 text-base font-semibold">
          Details
        </h2>
        <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm md:grid-cols-[repeat(4,minmax(0,1fr))]">
          <dt className="text-muted-foreground">Lifetime visits</dt>
          <dd className="tabular-nums">{fmtInt(g.latest.visits)}</dd>
          <dt className="text-muted-foreground">Favourites</dt>
          <dd className="tabular-nums">{g.latest.favorites === null ? "—" : fmtInt(g.latest.favorites)}</dd>
          <dt className="text-muted-foreground">First seen in discovery</dt>
          <dd>
            {fmtDay(g.firstSeenMs)} {new Date(g.firstSeenMs).getUTCFullYear()}, <UtcTime ms={g.firstSeenMs} />
          </dd>
          <dt className="text-muted-foreground">Days tracked</dt>
          <dd className="tabular-nums">{g.daily.length}</dd>
          <dt className="text-muted-foreground">Universe ID</dt>
          <dd className="font-mono">{g.universeId}</dd>
          <dt className="text-muted-foreground">Root place ID</dt>
          <dd className="font-mono">{g.rootPlaceId}</dd>
        </dl>
      </section>
    </main>
  );
}
