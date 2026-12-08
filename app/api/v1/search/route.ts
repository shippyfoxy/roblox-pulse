import { NextResponse, type NextRequest } from "next/server";
import { dbUnavailable, getSiteDb } from "@/lib/db/site";
import { parseSearch, searchGames } from "@/lib/trends/search";
import { displayName } from "@/lib/trends/names";

// Suggestions for the header search box: the top few games for what has been
// typed so far, biggest first. Free, like the search on the home page.
async function handle(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("q") ?? "";
  const query = parseSearch(raw);
  if (!query || (query.kind === "text" && query.text.length < 2)) return NextResponse.json({ games: [] });

  const db = getSiteDb();
  if (!db) return NextResponse.json({ error: "The database is not available." }, { status: 503 });
  const hits = await searchGames(db, query, 8);
  return NextResponse.json(
    {
      games: hits.map((h) => ({
        universe_id: h.universeId,
        name: displayName(h.name),
        creator: h.creatorName,
        genre: h.genre,
        players_7d_avg: h.cur7 === null ? null : Math.round(h.cur7),
      })),
    },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}

export const GET = (...args: Parameters<typeof handle>) => handle(...args).catch(dbUnavailable);
