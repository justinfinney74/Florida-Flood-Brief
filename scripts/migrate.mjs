import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.DATABASE_URL?.trim() ?? "";
if (!url) {
  console.log("No DATABASE_URL — skipping migrate (PGlite applies migrations at runtime).");
  process.exit(0);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
await client.query(`
  CREATE TABLE IF NOT EXISTS _migrations (
    id TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`);

const files = (await readdir("migrations")).filter((f) => f.endsWith(".sql")).sort();
for (const file of files) {
  const { rows } = await client.query("SELECT 1 FROM _migrations WHERE id = $1", [file]);
  if (rows.length) continue;
  const sql = await readFile(`migrations/${file}`, "utf8");
  await client.query("BEGIN");
  try {
    await client.query(sql);
    await client.query("INSERT INTO _migrations (id) VALUES ($1)", [file]);
    await client.query("COMMIT");
    console.log("Applied", file);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}
await client.end();
