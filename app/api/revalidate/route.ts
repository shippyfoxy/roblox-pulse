import { NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { getSiteDb } from "@/lib/db/site";
import { DATA_TAG, getCachedActiveGames } from "@/lib/trends/cached";

export const dynamic = "force-dynamic";

// Called by the refresh job once a snapshot is recorded. Needs no secret: it
// only clears the caches when the database holds a newer snapshot than they do,
// so calling it again does nothing until the next refresh.
export async function POST() {
  const db = getSiteDb();
  if (!db) return NextResponse.json({ revalidated: false, reason: "no database" });
  const [latest] = await db.query<{ ms: number | null }>(
    `select extract(epoch from max(ts))::float8 * 1000 as ms from snapshots`,
  );
  const cached = await getCachedActiveGames();
  const fresh = latest?.ms != null && (!cached || latest.ms > cached.asOfMs);
  if (fresh) {
    revalidateTag(DATA_TAG);
    revalidatePath("/", "layout");
  }
  return NextResponse.json({ revalidated: fresh, latestMs: latest?.ms ?? null, cachedMs: cached?.asOfMs ?? null });
}
