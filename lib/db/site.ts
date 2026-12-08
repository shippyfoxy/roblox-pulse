import { NextResponse } from "next/server";
import type { Db } from "./client";
import { connectPostgres } from "./postgres";

let db: Db | null = null;

// One shared connection for server rendering. Uses DATABASE_URL, the pooled
// endpoint, which suits serverless; null when the site has no database.
export function getSiteDb(): Db | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  db ??= connectPostgres(url, { idleTimeout: 20 });
  return db;
}

// API answer when a query fails, for example while the database is over its
// plan's quota: a 503 the caller can retry, not a 500.
export function dbUnavailable(err: unknown): NextResponse {
  console.error("[api] database query failed:", err);
  return NextResponse.json({ error: "The database is not available." }, { status: 503, headers: { "Retry-After": "3600" } });
}
