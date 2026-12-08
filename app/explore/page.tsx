import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { CsvButton } from "@/components/v2/CsvButton";
import { getSiteDb } from "@/lib/db/site";
import { getSparklines } from "@/lib/trends/home";
import { displayName } from "@/lib/trends/names";
import { DEVICE_LABELS } from "@/lib/trends/labels";
import { STAGES } from "@/lib/trends/stage";
import {
  ageDays,
  COUNTRIES,
  DEVICES,
  filtersToQuery,
  parseFilters,
  PAGE_SIZE,
  type Launched,
  type ScreenerFilters,
  type ScreenerResult,
  type SortKey,
} from "@/lib/trends/screener";
import { getCachedScreen } from "@/lib/trends/cached";
import { COUNTRY_NAMES } from "@/lib/snapshot/aggregate";
import { ProOnly, Usd } from "@/components/pro/Pro";
import { paywallOn } from "@/lib/paywall";
import { getGameIcons } from "@/lib/roblox/thumbnails";
import { fmtDay, fmtInt, fmtPct } from "@/lib/format";
import { ApplyButton, AutoSubmitForm } from "@/components/v2/AutoSubmitForm";
import { GameIcon } from "@/components/v2/GameIcon";
import { GenreChip } from "@/components/v2/GenreChip";
import { Sparkline } from "@/components/v2/Sparkline";
import { StageBadge, stageLabel } from "@/components/v2/StageBadge";

export const maxDuration = 30;

const META: Metadata = {
  title: "Explore: Roblox Pulse",
  description: "Filter every Roblox game tracked this week by launch date, players, genre, lifecycle stage, country and device.",
};

// Each filter combination is its own URL; only the plain page should be indexed,
// or crawlers walk thousands of variations (see robots.ts).
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const filtered = Object.keys(await searchParams).length > 0;
  return filtered ? { ...META, robots: { index: false, follow: false } } : META;
}

const FORM_ID = "screener";
const DAY_MS = 86_400_000;

const LAUNCHED_LABELS: Record<Launched, string> = {
  "30": "Last 30 days",
  "60": "Last 60 days",
  "90": "Last 90 days",
  "365": "Last year",
  any: "Any time",
};
const MIN_LABELS: [number, string][] = [
  [0, "Any"],
  [100, "100+"],
  [1_000, "1,000+"],
  [10_000, "10,000+"],
  [100_000, "100,000+"],
];
const SORT_LABELS: Record<SortKey, string> = {
  players: "7-day average players",
  wow: "Week on week",
  session: "Estimated session",
  favs: "Favourites per 1k visits",
  earnings: "Est. revenue (Top Earning rank)",
  newest: "Launch date",
};

const PRESETS: { label: string; href: string }[] = [
  { label: "New hits: launched in 60 days, 10k+ players", href: "/explore?launched=60&min=10000" },
  { label: "Breakouts", href: "/explore?stage=breakout" },
  { label: "Rising this week", href: "/explore?launched=any&min=1000&stage=rising&sort=wow" },
  { label: "Long sessions", href: "/explore?launched=any&min=1000&sort=session" },
  { label: "Fading", href: "/explore?launched=any&min=1000&stage=fading" },
  { label: "Every game, least played first", href: "/explore?launched=any&order=asc" },
];

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ExplorePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const f = parseFilters(await searchParams);
  const db = getSiteDb();

  let result: ScreenerResult | null = null;
  if (db) {
    try {
      result = await getCachedScreen(f);
    } catch (err) {
      console.error("[explore] screen failed:", err);
    }
  }

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 pb-16 pt-9 md:px-6">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-5xl font-extrabold tracking-[-0.03em]">Explore</h1>
        <p className="max-w-2xl text-text-2">
          Filter every game we&apos;ve seen this week, or search all of them by name, studio, universe ID or a pasted Roblox link.
        </p>
      </header>

      <form action="/explore" method="get" role="search" className="flex max-w-2xl flex-wrap gap-2">
        <label htmlFor="explore-search" className="sr-only">
          Search games
        </label>
        <input
          id="explore-search"
          name="q"
          type="search"
          defaultValue={f.q}
          placeholder="e.g. Steal An Egg, Uplift Games, 10563114921"
          className="h-[52px] min-w-0 flex-[1_1_320px] rounded-[14px] border border-input bg-card px-4 text-[15px] outline-none placeholder:text-muted-foreground focus:border-ring"
        />
        <button type="submit" className="h-[52px] rounded-[14px] bg-rise px-6 font-bold text-background hover:brightness-110">
          Search
        </button>
      </form>

      {/* One swipeable row on phones, wrapping lines on wider screens. */}
      <nav
        aria-label="Quick screens"
        className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 text-sm sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0"
      >
        <span className="shrink-0 text-muted-foreground">Quick screens:</span>
        {PRESETS.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="shrink-0 whitespace-nowrap rounded-full border border-input bg-card px-3.5 py-1.5 font-medium text-foreground hover:border-ring hover:bg-secondary"
          >
            {p.label}
          </Link>
        ))}
      </nav>

      {!db || !result ? (
        <p className="text-sm text-text-2">Explore is temporarily unavailable. Please try again shortly.</p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div>
            {/* On small screens the panel hides behind a toggle; CSS only, so nothing jumps on load. */}
            <input id="show-filters" type="checkbox" className="peer sr-only" />
            <label
              htmlFor="show-filters"
              className="flex h-11 cursor-pointer items-center justify-between rounded-[12px] border border-input bg-card px-4 text-sm font-semibold peer-focus-visible:border-ring lg:hidden"
            >
              <span>Filters{activeCount(f) ? ` (${activeCount(f)} on)` : ""}</span>
              <span className="text-muted-foreground">Show or hide</span>
            </label>
            <div className="mt-3 hidden peer-checked:block lg:mt-0 lg:block">
              <Filters f={f} result={result} />
            </div>
          </div>
          <Results f={f} result={result} />
        </div>
      )}
    </main>
  );
}

function FieldSet({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-[13px] font-semibold text-text-2">{legend}</legend>
      {children}
    </fieldset>
  );
}

function Option({
  type,
  name,
  value,
  checked,
  label,
  count,
}: {
  type: "radio" | "checkbox";
  name: string;
  value: string;
  checked: boolean;
  label: ReactNode;
  count?: number;
}) {
  return (
    // Choices read like an iPhone settings list: a round button before a
    // single choice, a switch after anything that can be on or off.
    <label className="flex min-h-9 cursor-pointer items-center gap-3 text-sm">
      {type === "radio" ? <input type="radio" name={name} value={value} defaultChecked={checked} className="radio" /> : null}
      <span className="min-w-0 flex-1">{label}</span>
      {count !== undefined ? <span className="tabular-nums text-muted-foreground">{fmtInt(count)}</span> : null}
      {type === "checkbox" ? <input type="checkbox" name={name} value={value} defaultChecked={checked} className="switch" /> : null}
    </label>
  );
}

const selectClass = "select";

function Filters({ f, result }: { f: ScreenerFilters; result: ScreenerResult }) {
  // Keep picked genres visible even when the other filters leave none of them.
  const genres = [...result.genreCounts];
  for (const g of f.genres) if (!genres.some(([name]) => name === g)) genres.push([g, 0]);
  // Without a genre picked, the 12 biggest subgenres; picked ones always stay.
  const subs = f.genres.length ? [...result.subCounts] : result.subCounts.slice(0, 12);
  for (const s of f.subs) if (!subs.some(([name]) => name === s)) subs.push([s, 0]);

  return (
    <AutoSubmitForm
      id={FORM_ID}
      action="/explore"
      method="get"
      aria-label="Filters"
      className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-heading text-lg font-bold">Filters</h2>
        {activeCount(f) ? (
          <Link href="/explore" className="btn h-9 px-3">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Clear filters
          </Link>
        ) : null}
      </div>
      {f.q ? <input type="hidden" name="q" value={f.q} /> : null}

      <FieldSet legend="Launched">
        {(Object.keys(LAUNCHED_LABELS) as Launched[]).map((l) => (
          <Option key={l} type="radio" name="launched" value={l} checked={f.launched === l} label={LAUNCHED_LABELS[l]} />
        ))}
      </FieldSet>

      <FieldSet legend="Minimum 7-day average players">
        {MIN_LABELS.map(([v, label]) => (
          <Option key={v} type="radio" name="min" value={v ? String(v) : ""} checked={f.min === v} label={label} />
        ))}
      </FieldSet>

      <FieldSet legend="Lifecycle stage (1,000+ players)">
        {STAGES.map((s) => (
          <Option
            key={s}
            type="checkbox"
            name="stage"
            value={s}
            checked={f.stages.includes(s)}
            label={stageLabel(s)}
            count={result.stageCounts[s]}
          />
        ))}
      </FieldSet>

      <FieldSet legend="Genre">
        {genres.length === 0 ? <p className="text-sm text-muted-foreground">No genres in these results.</p> : null}
        {genres.map(([g, n]) => (
          <Option key={g} type="checkbox" name="genre" value={g} checked={f.genres.includes(g)} label={<GenreChip genre={g} />} count={n} />
        ))}
      </FieldSet>

      <FieldSet legend={f.genres.length ? "Subgenre" : "Subgenre (pick a genre to narrow)"}>
        {subs.length === 0 ? <p className="text-sm text-muted-foreground">No subgenres in these results.</p> : null}
        {subs.map(([s, n]) => (
          <Option key={s} type="checkbox" name="sub" value={s} checked={f.subs.includes(s)} label={s} count={n} />
        ))}
      </FieldSet>

      <FieldSet legend="Popular in">
        <label htmlFor="f-country" className="sr-only">
          Country
        </label>
        <select id="f-country" name="country" defaultValue={f.country ?? ""} className={`${selectClass} w-full`}>
          <option value="">Any of {COUNTRIES.length} countries</option>
          {COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {COUNTRY_NAMES[c] ?? c.toUpperCase()}
            </option>
          ))}
        </select>
        <label htmlFor="f-device" className="sr-only">
          Device
        </label>
        <select id="f-device" name="device" defaultValue={f.device ?? ""} className={`${selectClass} w-full`}>
          <option value="">Any device</option>
          {DEVICES.map((d) => (
            <option key={d} value={d}>
              {DEVICE_LABELS[d] ?? d}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">In Roblox&apos;s discovery lists for that country or device in the last 7 days.</p>
      </FieldSet>

      <FieldSet legend="Revenue">
        <Option type="checkbox" name="earning" value="1" checked={f.earning} label="In Roblox's Top Earning list" />
        <p className="text-xs text-muted-foreground">
          The about 460 games Roblox lists by Robux spent in the last 7 days.{" "}
          <Link href="/methodology#revenue" className="text-link underline">
            How revenue is estimated
          </Link>
        </p>
      </FieldSet>

      <ApplyButton />
    </AutoSubmitForm>
  );
}

const activeCount = (f: ScreenerFilters) =>
  (f.launched !== "any" ? 1 : 0) + (f.min ? 1 : 0) + f.genres.length + f.subs.length + f.stages.length + (f.country ? 1 : 0) + (f.device ? 1 : 0) + (f.earning ? 1 : 0);

function describe(f: ScreenerFilters): string {
  const parts = [f.launched === "any" ? "launched any time" : `launched in the ${LAUNCHED_LABELS[f.launched].toLowerCase()}`];
  if (f.min) parts.push(`${fmtInt(f.min)}+ players`);
  if (f.subs.length) parts.push(f.subs.join(" or "));
  if (f.country) parts.push(`popular in ${COUNTRY_NAMES[f.country] ?? f.country}`);
  if (f.device) parts.push(`popular on ${(DEVICE_LABELS[f.device] ?? f.device).toLowerCase()}`);
  if (f.earning) parts.push("in Top Earning");
  if (f.q) parts.push(`matching “${f.q}”`);
  return parts.join(", ");
}

async function Results({ f, result }: { f: ScreenerFilters; result: ScreenerResult }) {
  const { matches, asOfMs, day } = result;
  const shown = matches.slice(0, f.limit);
  const ids = shown.map((g) => g.universeId);
  const db = getSiteDb()!;
  const [icons, sparks] = await Promise.all([getGameIcons(ids), getSparklines(db, ids, day)]);
  const query = filtersToQuery(f, { limit: PAGE_SIZE });
  const since = Date.parse(day) - 29 * DAY_MS;

  return (
    <section aria-labelledby="results" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="results" className="font-heading text-2xl font-bold">
            {fmtInt(matches.length)} {matches.length === 1 ? "game matches" : "games match"}
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Seen in the week to {fmtDay(Date.parse(day))}, {describe(f)}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="f-sort" className="text-[13px] text-muted-foreground">
            Sort by
          </label>
          <select id="f-sort" name="sort" form={FORM_ID} defaultValue={f.sort} className={selectClass}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((s) => (
              <option key={s} value={s}>
                {SORT_LABELS[s]}
              </option>
            ))}
          </select>
          <label htmlFor="f-order" className="sr-only">
            Order
          </label>
          <select id="f-order" name="order" form={FORM_ID} defaultValue={f.order} className={selectClass}>
            <option value="desc">{f.sort === "newest" ? "Newest first" : "High to low"}</option>
            <option value="asc">{f.sort === "newest" ? "Oldest first" : "Low to high"}</option>
          </select>
          {matches.length > 0 ? (
            <ProOnly label="Download CSV">
              <a
                href={`/api/v1/explore${query ? `${query}&` : "?"}format=csv`}
                className="btn"
              >
                Download CSV
              </a>
            </ProOnly>
          ) : null}
        </div>
      </div>

      {matches.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-text-2">
          <p>No games match these filters.</p>
          <p className="mt-2 text-sm">
            Try a wider launch window or fewer filters, or{" "}
            <Link href="/explore" className="text-link underline">
              clear them all
            </Link>
            . We only know games that have appeared in Roblox&apos;s discovery lists.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex justify-end">
            <CsvButton table="explore" file="roblox-explore" />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table id="explore" className="pin w-full min-w-[1060px] border-collapse text-sm tabular-nums">
            <thead>
              <tr className="text-right text-xs text-muted-foreground">
                <th scope="col" className="w-10 px-4 py-3 text-left font-medium">#</th>
                <th data-pin="" scope="col" className="px-2 py-3 text-left font-medium">Game</th>
                <th scope="col" className="px-2 py-3 text-left font-medium">Stage</th>
                <th scope="col" className="px-2 py-3 font-medium">Age</th>
                <th scope="col" className="px-2 py-3 font-medium">7-day avg</th>
                <th scope="col" className="px-2 py-3 font-medium">Week on week</th>
                <th scope="col" className="px-2 py-3 font-medium">Est. session</th>
                <th scope="col" className="px-2 py-3 font-medium">Favs per 1k visits</th>
                <th scope="col" className="px-2 py-3 font-medium">
                  <span title="Position in Roblox's Top Earning list (7-day Robux spend), with the modelled monthly creator payout">Earning rank</span>
                </th>
                <th scope="col" className="px-4 py-3 font-medium">Since {fmtDay(since)}</th>
              </tr>
            </thead>
            <tbody className="whitespace-nowrap text-right">
              {shown.map((g, i) => {
                const name = displayName(g.name);
                const age = ageDays(g.createdMs, asOfMs);
                return (
                  <tr key={g.universeId} className="border-t border-rule hover:bg-surface-2">
                    <td className="px-4 py-2.5 text-left text-muted-foreground">{i + 1}</td>
                    <th scope="row" className="px-2 py-2.5 text-left font-medium">
                      <Link href={`/games/${g.universeId}`} className="flex items-center gap-3 hover:text-link">
                        <GameIcon url={icons.get(g.universeId)} name={name} size={40} />
                        <span className="min-w-0">
                          <span className="block max-w-[260px] truncate">{name}</span>
                          <span className="mt-0.5 flex items-center gap-2 text-xs font-normal text-muted-foreground">
                            <GenreChip genre={g.genre} />
                            {g.subgenre ? <span className="max-w-[140px] truncate">{g.subgenre}</span> : null}
                            <span className="max-w-[140px] truncate">{g.creatorName}</span>
                          </span>
                        </span>
                      </Link>
                    </th>
                    <td className="px-2 py-2.5 text-left">
                      {g.stage ? <StageBadge stage={g.stage} /> : <span className="text-muted-foreground" title="Stages are given to games averaging 1,000+ players">—</span>}
                    </td>
                    <td className="px-2 py-2.5 text-text-2">{age === null ? "—" : age >= 365 ? `${Math.floor(age / 365)} yr` : `${age} d`}</td>
                    <td className="px-2 py-2.5">{fmtInt(g.cur7)}</td>
                    <td className="px-2 py-2.5">{g.wowPct === null ? <span className="text-muted-foreground">new</span> : fmtPct(g.wowPct)}</td>
                    <td className="px-2 py-2.5">
                      {g.session === null ? <span className="text-muted-foreground">too new</span> : `${g.session.toFixed(1)} min`}
                    </td>
                    <td className="px-2 py-2.5">{g.favsPer1k === null ? <span className="text-muted-foreground">—</span> : g.favsPer1k.toFixed(1)}</td>
                    <td className="px-2 py-2.5">
                      {g.earningRank === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <span className="flex flex-col items-end leading-tight">
                          <span>#{g.earningRank}</span>
                          <span className="text-xs text-muted-foreground" title="Modelled from the rank, not measured">
                            <Usd rank={g.earningEffRank} prefix="est. " suffix="/mo" />
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex justify-end">
                        <Sparkline
                          values={sparks.get(g.universeId) ?? []}
                          tone={(g.wowPct ?? 0) < 0 ? "fall" : "rise"}
                          label={`Daily players for ${name} over the last 30 days`}
                        />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {matches.length > shown.length ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted-foreground">
          <span>
            Showing {fmtInt(shown.length)} of {fmtInt(matches.length)}
            {f.limit >= 500 ? ". Download the CSV for the rest." : ""}
          </span>
          {f.limit < 500 ? (
            <Link
              href={`/explore${filtersToQuery(f, { limit: f.limit + PAGE_SIZE })}`}
              scroll={false}
              className="btn"
            >
              Show {fmtInt(Math.min(PAGE_SIZE, matches.length - shown.length))} more
            </Link>
          ) : null}
        </div>
      ) : null}

      <p className="text-[13px] text-muted-foreground">
        {paywallOn() ? "Pro: the" : "The"} CSV has every match, not just this page, with 1, 7, 30 and 90-day average players and the Top Earning rank with its modelled revenue
        range. For every game day by day, download{" "}
        <a href="/api/v1/daily?format=csv" className="text-link underline">
          yesterday&apos;s full daily file
        </a>{" "}
        or pick any day through{" "}
        <Link href="/api#endpoints" className="text-link underline">
          the API
        </Link>
        .
      </p>

      <aside className="mt-4 rounded-2xl border border-border bg-card p-5 text-sm text-text-2">
        <h3 className="font-heading text-base font-bold text-foreground">Note on calculation</h3>
        <p className="mt-2">
          Stage comes from each game&apos;s trend: Breakout is launched in the last 30 days with 10,000+ players; Rising is up 25% or more
          on last week; Peaking is within 10% of its best week; Cooling is down on last week but above half its peak; Fading is at half its
          peak or less.{" "}
          <Link href="/methodology" className="text-link underline">
            How we measure
          </Link>
        </p>
        <p className="mt-2">
          Est. session is players divided by new visits per minute, so it&apos;s an estimate, not measured play time. It needs two
          consecutive days of data. Launch dates are Roblox&apos;s creation dates.
        </p>
      </aside>
    </section>
  );
}

