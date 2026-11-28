import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/** Marks the throwaway e2e database as installed so account pages render (setup itself is covered by scripts/smoke.mjs). */
async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = drizzle(pool);
  await db.execute(
    sql`insert into settings (id, installed_at) values (1, now()) on conflict (id) do update set installed_at = now()`,
  );
  await pool.end();
  console.log("marked installed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
