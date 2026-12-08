import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
let pool: pg.Pool | undefined;
let local: Promise<PGlite> | undefined;
let remoteMigrations: Promise<void> | undefined;

async function ensureRemoteMigrations(clientPool: pg.Pool): Promise<void> {
  await clientPool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const existing = await clientPool.query("SELECT 1 FROM _migrations WHERE id = $1", [
      file,
    ]);
    if (existing.rows.length) continue;
    const body = await readFile(path.join("migrations", file), "utf8");
    await clientPool.query(body);
    await clientPool.query("INSERT INTO _migrations (id) VALUES ($1)", [file]);
  }
}

/**
 * Postgres when DATABASE_URL is set.
 * Otherwise optional local PGlite under .data/ or /tmp — callers should prefer
 * `src/lib/store.ts`, which falls back to memory + report tokens on serverless.
 */
export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    remoteMigrations ??= ensureRemoteMigrations(pool).catch((error: unknown) => {
      remoteMigrations = undefined;
      throw error;
    });
    await remoteMigrations;
    return (await pool.query(text, params)).rows as T[];
  }

  // On Vercel without Postgres, skip PGlite (WASM/fs often fails) — store.ts handles it.
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    throw new Error("PGlite disabled on serverless without DATABASE_URL");
  }

  local ??= startLocal().catch((error: unknown) => {
    local = undefined;
    throw error;
  });
  return (await (await local).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const dataDir =
    process.env.PGLITE_DATA_DIR?.trim() ||
    path.join(process.cwd(), ".data", "pglite");
  await mkdir(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;

  await db.exec(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await readdir("migrations").catch(() => []))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const existing = await db.query("SELECT 1 FROM _migrations WHERE id = $1", [file]);
    if (existing.rows.length) continue;
    await db.exec(await readFile(path.join("migrations", file), "utf8"));
    await db.query("INSERT INTO _migrations (id) VALUES ($1)", [file]);
  }
  return db;
}
