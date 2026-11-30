import { cache } from "react";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

type DatabaseContext = {
  pool: Pool;
  db: ReturnType<typeof drizzle>;
};

// Cache the database context for the current React server request.

const getDatabaseContext = cache((): DatabaseContext => {
  let connectionString: string;

  if (process.env.NODE_ENV === "test" || process.env.E2E_TEST === "1") {
    const testDatabaseUrl = process.env.DATABASE_URL;

    if (!testDatabaseUrl) {
      throw new Error("DATABASE_URL is required for integration tests.");
    }

    connectionString = testDatabaseUrl;
  } else {
    const { env } = getCloudflareContext();
    connectionString = env.HYPERDRIVE.connectionString;
  }

  const pool = new Pool({
    connectionString,
    max: 1,
    maxUses: 1,
    application_name: "circuit_marketplace",
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });

  return {
    pool,
    db: drizzle(pool),
  };
});

export function getPool(): Pool {
  return getDatabaseContext().pool;
}

export const pool = new Proxy({} as Pool, {
  get(_, prop) {
    const real = getPool() as unknown as Record<string | symbol, unknown>;
    const value = real[prop];

    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(real)
      : value;
  },
}) as Pool;

export const db = new Proxy({} as ReturnType<typeof drizzle>, {
  get(_, prop) {
    const real = getDatabaseContext().db as unknown as Record<
      string | symbol,
      unknown
    >;
    const value = real[prop];

    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(real)
      : value;
  },
}) as ReturnType<typeof drizzle>;
