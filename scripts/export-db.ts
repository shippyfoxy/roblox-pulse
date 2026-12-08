// Exports every table as gzipped CSV, plus the migrations that recreate them,
// so someone can load a full copy of the data into their own Postgres.
// Usage: npx tsx --env-file-if-exists=.env.local scripts/export-db.ts --out D:/Analytics/pulse-export
import { cp, mkdir, writeFile } from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import { createGunzip, createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import postgres from "postgres";
import { argValue } from "./_db";

const out = argValue("--out");
if (!out) throw new Error("Pass --out <folder>.");
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set.");

async function countLines(file: string): Promise<number> {
  let n = 0;
  for await (const chunk of createReadStream(file).pipe(createGunzip())) {
    for (const b of chunk as Buffer) if (b === 10) n++;
  }
  return n;
}

async function main() {
  const sql = postgres(url!, { max: 1, idle_timeout: 20 });
  try {
    await mkdir(path.join(out!, "data"), { recursive: true });
    await cp(path.resolve("db/migrations"), path.join(out!, "migrations"), { recursive: true });

    const tables = await sql<{ name: string }[]>`
      select table_name as name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by 1`;
    const manifest: { table: string; rows: number }[] = [];

    for (const { name } of tables) {
      const file = path.join(out!, "data", `${name}.csv.gz`);
      const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from ${sql(name)}`;
      // One consistent read per table: header row plus every row, as Postgres writes it.
      const stream = await sql`copy ${sql(name)} to stdout with (format csv, header true)`.readable();
      await pipeline(stream, createGzip(), createWriteStream(file));
      // Self-check: the file holds exactly the rows counted (CSV fields here never contain newlines,
      // except free text; a mismatch is flagged rather than trusted).
      const lines = (await countLines(file)) - 1;
      console.log(`${name.padEnd(28)} ${String(n).padStart(10)} rows${lines === n ? "" : `  (file has ${lines} lines: check multi-line text)`}`);
      manifest.push({ table: name, rows: n });
    }

    await writeFile(
      path.join(out!, "README.txt"),
      [
        `Roblox Pulse data export, ${new Date().toISOString()}`,
        "",
        "1. Create an empty Postgres database.",
        "2. Run the files in migrations/ in name order (psql -f each) to create the tables.",
        "3. Load each table: gunzip data/<table>.csv.gz, then",
        "   \\copy <table> from '<table>.csv' with (format csv, header true)",
        "   Load games first; schema_migrations is the list of applied migrations.",
        "",
        "Row counts at export:",
        ...manifest.map((m) => `  ${m.table}: ${m.rows}`),
        "",
      ].join("\n"),
    );
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error("[export] failed:", String(err?.message ?? err).replace(/postgres(ql)?:\/\/\S+/g, "<url>"));
  process.exit(1);
});
