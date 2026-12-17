import postgres from "postgres";
import { readFile } from "node:fs/promises";
import path from "node:path";
import 'dotenv/config'
async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const client = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  try {
    const migration = await readFile(path.join(process.cwd(), "drizzle/0000_initial.sql"), "utf8");
    await client.begin(async tx => {
      await tx.unsafe(migration);
    });
    console.log("Initial migration applied.");
  } finally { await client.end(); }
}
main().catch(error => { console.error("Migration failed:", error instanceof Error ? error.message : "unknown"); process.exit(1); });
