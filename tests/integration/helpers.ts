import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";

/** Boots one real PostgreSQL (embedded binaries) and applies the drizzle migrations once per suite. */
export async function bootTestDb(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    fs.rmSync("data/test-pg", { recursive: true, force: true });
    const EP =
      (EmbeddedPostgres as unknown as { default?: typeof EmbeddedPostgres })
        .default ?? EmbeddedPostgres;
    const pg = new EP({
      databaseDir: "data/test-pg",
      user: "circuit",
      password: "circuit",
      port: 5546,
      persistent: true,
      initdbFlags: ["--encoding=UTF8", "--locale=C"],
    });
    await pg.initialise();
    await pg.start();
    try {
      await pg.createDatabase("circuit");
    } catch {
      /* already exists */
    }
    process.env.DATABASE_URL =
      "postgres://circuit:circuit@localhost:5546/circuit";
  }
  const { drizzle } = await import("drizzle-orm/node-postgres");
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
  await pool.end();
}
