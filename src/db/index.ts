import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * The connection pool is created on the first database use, never at import time.
 * `next build` evaluates modules while collecting page data; a missing DATABASE_URL must surface as a
 * runtime error with a clear message, not a module-load crash.
 */
export function getPool() {
  const globalForDb = globalThis as typeof globalThis & { __circuitPostgresPool?: Pool };
  if (!globalForDb.__circuitPostgresPool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) throw new Error("DATABASE_URL is required");
    const configuredMax = Number(process.env.DB_POOL_MAX ?? 10);
    const max = Number.isInteger(configuredMax) && configuredMax >= 1 && configuredMax <= 50 ? configuredMax : 10;
    globalForDb.__circuitPostgresPool = new Pool({ connectionString: databaseUrl, max,
      application_name: "circuit_marketplace", connectionTimeoutMillis: 5000, idleTimeoutMillis: 15000, statement_timeout: 15000 });
  }
  return globalForDb.__circuitPostgresPool;
}
export const pool = new Proxy({} as Pool, { get(_, prop) { const real = getPool() as unknown as Record<string | symbol, unknown>; const value = real[prop as string]; return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value; } }) as Pool;

let drizzleCache: ReturnType<typeof drizzle> | undefined;
function getDb() {
  if (!drizzleCache) drizzleCache = drizzle(getPool());
  return drizzleCache;
}
export const db = new Proxy({} as ReturnType<typeof drizzle>, { get(_, prop) { const real = getDb() as unknown as Record<string | symbol, unknown>; const value = real[prop as string]; return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(real) : value; } }) as ReturnType<typeof drizzle>;
