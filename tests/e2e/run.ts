/* End-to-end smoke: real PostgreSQL (embedded) + migrations + demo seed + the production server, checked over HTTP.
   The deep interactive suite ( Playwright, full user journeys ) lives in scripts/smoke.mjs. */
import { spawn, type ChildProcess } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";

const BASE = "http://localhost:3102";
const DB_URL = "postgres://circuit:circuit@localhost:5547/circuit";

function run(
  cmd: string,
  args: string[],
  env: Record<string, string> = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, {
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
    c.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
  });
}

async function waitForServer(url: string, tries = 90): Promise<void> {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.status > 0) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`server did not come up: ${url}`);
}

let server: ChildProcess | null = null;
let pg: EmbeddedPostgres | null = null;

async function stopServer(): Promise<void> {
  const child = server;
  if (!child || child.exitCode !== null || child.signalCode !== null) return;

  await new Promise<void>((resolve) => {
    const timeout = setTimeout(() => {
      child.kill();
      resolve();
    }, 5000);

    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });

    child.kill("SIGTERM");
  });
}

async function main() {
  const EP =
    (EmbeddedPostgres as unknown as { default?: typeof EmbeddedPostgres })
      .default ?? EmbeddedPostgres;
  pg = new EP({
    databaseDir: "data/e2e-pg",
    user: "circuit",
    password: "circuit",
    port: 5547,
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
  });
  fs.rmSync("data/e2e-pg", { recursive: true, force: true });
  await pg.initialise();
  await pg.start();
  try {
    await pg.createDatabase("circuit");
  } catch {
    /* exists */
  }

  await run("npx", ["tsx", "tests/e2e/migrate.ts"], {
    DATABASE_URL: DB_URL,
    NODE_ENV: "test",
  });
  await run("npx", ["tsx", "scripts/demo.ts", "seed"], {
    DATABASE_URL: DB_URL,
    ALLOW_DEMO_SEED: "1",
    NODE_ENV: "test",
  });
  await run("npx", ["tsx", "tests/e2e/install.ts"], {
    DATABASE_URL: DB_URL,
    NODE_ENV: "test",
  });
  if (!process.env.SKIP_BUILD)
    await run("npx", ["next", "build"], {
      DATABASE_URL: DB_URL,
      NODE_ENV: "test",
    });

  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-p", "3102"],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        DATABASE_URL: DB_URL,
        SETUP_TOKEN: "e2e-setup-token-e2e-setup-token",
        E2E_TEST: "1",
      },
    },
  );
  await waitForServer(`${BASE}/api/health`);

  const failures: string[] = [];
  async function check(path: string, mustContain: string[]) {
    const res = await fetch(`${BASE}${path}`, { redirect: "manual" });
    const html = await res.text();
    const missing = mustContain.filter((s) => !html.includes(s));
    if (res.status !== 200 || missing.length)
      failures.push(
        `${path} status=${res.status} missing=${JSON.stringify(missing)}`,
      );
    else console.log("PASS", path);
  }

  await check("/en", ["hero"]);
  await check("/ar", ["hero"]);
  await check("/en/products", ["product"]);
  await check("/en/products/sony-wh-1000xm5", ["Product code", "P-SONYWH"]);
  await check("/ar/products/sony-wh-1000xm5", ["كود المنتج"]);
  await check("/en/auth/register", ['name="whatsapp"', 'name="terms"']);
  await check("/en/auth/sign-in", ['name="phone"']);

  if (failures.length) {
    console.error("E2E FAILURES:\n" + failures.join("\n"));
    process.exitCode = 1;
  } else console.log("E2E OK");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await stopServer();
    await pg?.stop();
  });
