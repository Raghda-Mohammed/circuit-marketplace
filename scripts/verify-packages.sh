#!/usr/bin/env bash
# Independent verification of the release archives in dist/ (Phase 3).
# Usage: scripts/verify-packages.sh <audit|source-build|source-smoke|source-security|managed|isolation|restore>
#
# Safety: the preview database is never used or modified. Scratch databases are named pkgv_* and are
# dropped on exit. Secrets are generated per run into 0600 env files and are never printed.
# Servers are fully detached (setsid, redirected stdio) and tracked by pid; ports are checked before use.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
REPO=$PWD
WORK=${PKG_VERIFY_WORK:-/tmp/circuit-pkgverify}
mkdir -p "$WORK/logs"; chmod 700 "$WORK"
PARENT_DB=$(node --env-file=.env -p 'process.env.DATABASE_URL') # admin connection: CREATE/DROP scratch DBs only
export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$(find ~/.npm/_npx -path '*/playwright/package.json' -print -quit 2>/dev/null | xargs -r dirname)}"
{ [ -n "$PLAYWRIGHT_MODULE" ] || [ -d node_modules/playwright ]; } || { echo 'FAIL: playwright missing (npx playwright install --with-deps chromium)'; exit 2; }
SRC="$WORK/source/circuit-marketplace-1.3.0-source"
MAN="$WORK/managed/circuit-marketplace-1.3.0-managed"
PIDS=(); DBS=()
cleanup() {
  for port in 3111 3112; do local lp; lp=$(ss -ltnp 2>/dev/null | grep ":$port " | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1); if [ -n "$lp" ] && [ "$(readlink /proc/$lp/cwd 2>/dev/null)" != "${REPO}" ]; then case "$(readlink /proc/$lp/cwd 2>/dev/null)" in "$WORK"/*) kill "$lp" 2>/dev/null || true;; esac; fi; done
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill "$p" 2>/dev/null || true; done
  for d in "${DBS[@]:-}"; do if [ -n "$d" ]; then psql "$PARENT_DB" -qc "DROP DATABASE IF EXISTS \"$d\" WITH (FORCE)" >/dev/null 2>&1 || echo "cleanup: could not drop $d"; fi; done
}
trap cleanup EXIT
dburl() { N="$1" P="$PARENT_DB" node -p 'const u=new URL(process.env.P);u.pathname="/"+process.env.N;u.href'; }
fresh() { local n="$1"; DBS+=("$n"); psql "$PARENT_DB" -v ON_ERROR_STOP=1 -qc "DROP DATABASE IF EXISTS \"$n\" WITH (FORCE)" -c "CREATE DATABASE \"$n\"" >/dev/null; echo "CMD: created scratch database $n"; }
rand() { node -p 'require("node:crypto").randomBytes(32).toString("hex")'; }
envfile() { # file db [KEY=VALUE ...]
  local f=$1 db=$2; shift 2
  { echo "DATABASE_URL=$(dburl "$db")"; echo "APP_SECRET_KEY=$(rand)"; echo "SETUP_TOKEN=$(rand)"; echo "ALLOW_INSECURE_LOCAL_HTTP=1"; for kv in "$@"; do echo "$kv"; done; } > "$f"
  chmod 600 "$f"
}
token() { sed -n 's/^SETUP_TOKEN=//p' "$1"; }
start() { # name dir port envfile
  local name=$1 dir=$2 port=$3 envf=$4
  if ss -ltn 2>/dev/null | grep -q ":$port "; then echo "FAIL: port $port already in use"; exit 3; fi
  ( cd "$dir" && set -a && . "$envf" && set +a && setsid node node_modules/next/dist/bin/next start -p "$port" </dev/null >"$WORK/logs/$name.log" 2>&1 & echo $! > "$WORK/$name.pid" )
  PIDS+=("$(cat "$WORK/$name.pid")")
  echo "CMD: start $name from $dir on :$port (env file $envf, secrets not printed)"
  for _ in $(seq 1 45); do curl -fsS --max-time 2 "http://localhost:$port/api/health" >/dev/null 2>&1 && { echo "PASS: $name health"; return 0; }; sleep 1; done
  echo "FAIL: $name did not become healthy"; tail -30 "$WORK/logs/$name.log"; exit 4
}
listener_pid() { ss -ltnp 2>/dev/null | grep ":$1 " | sed -n 's/.*pid=\([0-9]*\).*/\1/p' | head -1; }
stop() { local name=$1 port=$2 pid; pid=$(listener_pid "$port"); [ -z "$pid" ] && pid=$(cat "$WORK/$name.pid" 2>/dev/null || true); [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 20); do ss -ltn 2>/dev/null | grep -q ":$port " || break; sleep 1; done
  if ss -ltn 2>/dev/null | grep -q ":$port "; then pid=$(listener_pid "$port"); [ -n "$pid" ] && kill -9 "$pid" 2>/dev/null || true; sleep 2; fi
  echo "CMD: stop $name (port $port released)"; }
migrate_src() { local db=$1; (cd "$SRC" && DATABASE_URL="$(dburl "$db")" npx drizzle-kit migrate >/dev/null 2>&1); echo "CMD: drizzle-kit migrate (source package) -> $db"; }
migrate_man() { # managed bundle ships SQL + journal but no dev tooling: apply with the operator's drizzle-kit against the bundle's migrations
  local db=$1 cfg="$REPO/drizzle.managed-verify.config.ts"
  printf 'import { defineConfig } from "drizzle-kit";\nexport default defineConfig({ dialect: "postgresql", out: "%s/drizzle", dbCredentials: { url: process.env.DATABASE_URL! } });\n' "$MAN" > "$cfg"
  DATABASE_URL="$(dburl "$db")" npx drizzle-kit migrate --config="$cfg" >"$WORK/logs/migrate-managed.log" 2>&1 || { tail -6 "$WORK/logs/migrate-managed.log"; rm -f "$cfg"; exit 1; }
  rm -f "$cfg"
  echo "CMD: drizzle-kit migrate (managed bundle migrations) -> $db"
}
count_pass() { grep -c '^✓' "$1" || true; }

extract() {
  rm -rf "$WORK/source" "$WORK/managed"; mkdir -p "$WORK/source" "$WORK/managed"
  tar -xzf dist/circuit-marketplace-1.3.0-source.tar.gz -C "$WORK/source"
  tar -xzf dist/circuit-marketplace-1.3.0-managed.tar.gz -C "$WORK/managed"
}

audit() {
  echo 'CMD: sha256sum -c dist/SHA256SUMS'; sha256sum -c dist/SHA256SUMS
  extract
  node - "$SRC" "$MAN" <<'NODE'
const fs = require("fs"), path = require("path");
const [src, man] = process.argv.slice(2);
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isSymbolicLink()) continue; e.isDirectory() ? walk(f, out) : out.push(f); } return out; };
const links = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isSymbolicLink()) out.push(f); else if (e.isDirectory()) links(f, out); } return out; };
const rel = (root, f) => path.relative(root, f).split(path.sep).join("/");
const text = f => { const b = fs.readFileSync(f); if (b.subarray(0, 4096).includes(0)) return null; return b.toString("utf8"); };
const demoMarkers = ["+1202555010", "The Hi-Fi Room", "Pixel House", "Byte & Co", "Orbit Electronics"];
const cred = /(SETUP_TOKEN|APP_SECRET_KEY|OTP_WEBHOOK_SECRET|TWILIO_AUTH_TOKEN)[ \t]*=[ \t]*["']?[A-Za-z0-9+/_-]{16,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(ql)?:\/\/[^:\s/@]+:[^@\s]+@(?!127\.0\.0\.1|localhost|user:password@)/g;
let fail = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"}: ${label}`); if (!ok) fail++; };
for (const [root, name] of [[src, "source"], [man, "managed"]]) {
  const files = walk(root).map(f => rel(root, f));
  check(!files.includes(".env"), `${name}: no .env file`);
  check(files.includes(".env.example"), `${name}: .env.example template present`);
  check(!files.some(f => f.endsWith(".map")), `${name}: no source-map files`);
  check(!files.some(f => f.startsWith("node_modules/") || f === ".next" || f.startsWith(".next/") && name === "source"), `${name}: no node_modules${name === "source" ? " or build output" : ""}`);
  check(!files.some(f => /(^|\/)(demo\.ts|package-release\.ts|verify-packages\.sh)$/.test(f)), `${name}: no demo/packaging tooling`);
  check(!files.some(f => /(^|\/)(audit-2026|remediation-phase|release-report)/.test(f)), `${name}: no internal audit/remediation documents`);
  check(!files.some(f => /headphones\.webp|television\.webp|speaker\.webp|laptop\.webp|receiver\.webp|keyboard\.webp|ssd\.webp|monitors\.webp/.test(f)), `${name}: no demo photographs`);
  let markers = 0, creds = 0, sourcesContent = 0;
  for (const f of walk(root)) {
    const t = text(f); if (t === null) continue;
    for (const m of demoMarkers) if (t.includes(m)) { markers++; console.log(`  demo marker in ${rel(root, f)}: ${m}`); }
    if (/"sourcesContent"\s*:\s*\[\s*"/.test(t)) { sourcesContent++; console.log(`  embedded sourcesContent in ${rel(root, f)}`); }
    for (const m of t.matchAll(cred)) { const v = m[0]; if (!/replace-this|changeme|your-|example|build-placeholder|user:password@/.test(v)) { creds++; console.log(`  credential-looking value in ${rel(root, f)}: ${v.slice(0, 24)}`); } }
  }
  check(markers === 0, `${name}: no demo records/markers in any text file`);
  check(creds === 0, `${name}: no embedded credentials or private keys`);
  check(sourcesContent === 0, `${name}: no embedded original source (sourcesContent)`);
  const ls = links(root);
  const installed = fs.existsSync(path.join(root, "node_modules"));
  const badLinks = ls.filter(f => { const t = fs.readlinkSync(f); return path.isAbsolute(t) || (installed && !fs.existsSync(path.resolve(path.dirname(f), t))); });
  check(badLinks.length === 0, `${name}: all ${ls.length} symlinks relative${installed ? " and resolvable" : " (resolvability checked post-install)"}`);
  for (const f of badLinks) console.log(`  bad symlink ${rel(root, f)} -> ${fs.readlinkSync(f)}`);
  if (name === "managed") {
    check(!files.some(f => f.startsWith("src/") || f.startsWith("scripts/") || f.startsWith("docs/")), "managed: no application source, scripts or internal docs");
    for (const need of ["package.json", "package-lock.json", "README.managed.md", "LICENSE", ".next/BUILD_ID", "drizzle/0003_installation_identity.sql", "public/images/hero-audio.svg"]) check(files.includes(need), `managed: contains ${need}`);
  } else {
    for (const need of ["package.json", "package-lock.json", "LICENSE", "README.md", "src/proxy.ts", "src/db/schema.ts", "src/modules/auth/infrastructure/otp.ts", "drizzle/0003_installation_identity.sql", "docs/installation.md", "docs/commercial-license.md", "docs/deployment.md", "docs/backups.md", "scripts/recover-owner.ts", "scripts/backup.sh", "tests/unit/product-code.test.ts", "vitest.config.ts", "public/images/hero-audio.svg"]) check(files.includes(need), `source: contains ${need}`);
  }
  console.log(`INFO: ${name} files=${files.length}`);
}
process.exit(fail ? 1 : 0);
NODE
  echo 'CMD: grep license/subscription separation in packaged license documents'
  grep -q 'seller subscriptions' "$SRC/docs/commercial-license.md" && echo 'PASS: source license separates software license from seller subscriptions'
  grep -qi 'subscription' "$SRC/LICENSE" && echo 'PASS: source LICENSE mentions seller subscriptions'
  grep -q 'installation identity' "$SRC/docs/installation.md" && echo 'PASS: source install guide records installation identity'
  grep -q 'never delivered to the buyer' "$MAN/README.managed.md" && echo 'PASS: managed README states bundle is never delivered to the buyer'
  grep -q 'owner account' "$MAN/README.managed.md" && echo 'PASS: managed README describes buyer-owned owner handover'
}

source_build() {
  [ -d "$SRC" ] || extract
  echo 'CMD: (source package) npm ci'; (cd "$SRC" && npm ci >/dev/null 2>&1)
  echo 'CMD: (source package) env -u DATABASE_URL npm run build'; (cd "$SRC" && env -u DATABASE_URL npm run build >"$WORK/logs/source-build.log" 2>&1) && echo 'PASS: source clean build without DATABASE_URL' || { tail -20 "$WORK/logs/source-build.log"; exit 1; }
  echo 'CMD: (source package) npm run lint'; (cd "$SRC" && npm run lint >"$WORK/logs/source-lint.log" 2>&1) && echo 'PASS: source lint' || { tail -20 "$WORK/logs/source-lint.log"; exit 1; }
  echo 'CMD: (source package) npm run typecheck'; (cd "$SRC" && npm run typecheck >"$WORK/logs/source-tsc.log" 2>&1) && echo 'PASS: source typecheck' || { tail -20 "$WORK/logs/source-tsc.log"; exit 1; }
  echo 'CMD: (source package) DATABASE_URL=<placeholder> npx drizzle-kit check  (offline snapshot consistency; no connection)'; (cd "$SRC" && DATABASE_URL="postgresql://127.0.0.1:1/offline_check" npx drizzle-kit check >"$WORK/logs/source-drizzle.log" 2>&1) && echo 'PASS: source migration check' || { tail -10 "$WORK/logs/source-drizzle.log"; exit 1; }
  echo 'CMD: (source package) npm audit --omit=dev'; (cd "$SRC" && npm audit --omit=dev >"$WORK/logs/source-audit.log" 2>&1); tail -1 "$WORK/logs/source-audit.log"
}

source_smoke() {
  [ -d "$SRC/node_modules" ] || { echo 'run source-build first'; exit 2; }
  fresh pkgv_unit; migrate_src pkgv_unit
  cp "$REPO/scripts/unit-security.ts" "$SRC/scripts/unit-security.ts"; mkdir -p "$SRC/public/images"; cp "$REPO/public/images/headphones.webp" "$SRC/public/images/headphones.webp"
  echo 'CMD: (source package) npx tsx scripts/unit-security.ts [scratch DB]'
  (cd "$SRC" && DATABASE_URL="$(dburl pkgv_unit)" timeout 180 npx tsx scripts/unit-security.ts >"$WORK/logs/unit.log" 2>&1 </dev/null) && echo "PASS: unit-security ($(count_pass "$WORK/logs/unit.log") checks)" || { tail -20 "$WORK/logs/unit.log"; exit 1; }
  rm -f "$SRC/scripts/unit-security.ts" "$SRC/public/images/headphones.webp"
  for cur in AED JOD; do
    local db="pkgv_src_${cur,,}" envf="$WORK/src-${cur}.env"
    fresh "$db"; envfile "$envf" "$db"; migrate_src "$db"
    start "src-$cur" "$SRC" 3111 "$envf"
    echo "CMD: node scripts/smoke.mjs (SMOKE_CURRENCY=$cur) against source package :3111"
    TEST_BASE_URL=http://localhost:3111 SETUP_TOKEN="$(token "$envf")" ALLOW_DESTRUCTIVE_SMOKE=1 SMOKE_CURRENCY="$cur" node "$REPO/scripts/smoke.mjs" >"$WORK/logs/smoke-$cur.log" 2>&1 && echo "PASS: smoke $cur ($(count_pass "$WORK/logs/smoke-$cur.log") stages)" || { tail -25 "$WORK/logs/smoke-$cur.log"; stop "src-$cur" 3111; exit 1; }
    stop "src-$cur" 3111
  done
}

source_security() {
  local db=pkv_sec envf="$WORK/src-sec.env" hook; hook=$(rand)
  db=pkgv_sec; fresh "$db"; envfile "$envf" "$db" "OTP_PROVIDER=webhook" "OTP_WEBHOOK_URL=http://127.0.0.1:3199/otp" "OTP_WEBHOOK_SECRET=$hook" "TRUST_PROXY_IP_HEADER=x-test-client-ip" "MUTATION_RATE_LIMIT_SCALE=0.1"
  migrate_src "$db"; start src-sec "$SRC" 3111 "$envf"
  echo 'CMD: node scripts/security.mjs against source package :3111 (local signed-webhook receiver)'
  TEST_BASE_URL=http://localhost:3111 SETUP_TOKEN="$(token "$envf")" TEST_DATABASE_URL="$(dburl "$db")" OTP_WEBHOOK_SECRET="$hook" OTP_HOOK_PORT=3199 ALLOW_DESTRUCTIVE_SMOKE=1 node "$REPO/scripts/security.mjs" >"$WORK/logs/security-src.log" 2>&1 && echo "PASS: security suite source ($(count_pass "$WORK/logs/security-src.log") stages)" || { tail -25 "$WORK/logs/security-src.log"; stop src-sec 3111; exit 1; }
  stop src-sec 3111
  # installation guards
  local gdb=pkgv_guard genv="$WORK/guard.env"
  fresh "$gdb"; envfile "$genv" "$gdb"; migrate_src "$gdb"
  grep -v '^SETUP_TOKEN=' "$genv" > "$WORK/guard-locked.env"; chmod 600 "$WORK/guard-locked.env"
  start guard-locked "$SRC" 3111 "$WORK/guard-locked.env"
  echo 'CMD: node scripts/verify-install.mjs MODE=locked'; TEST_BASE_URL=http://localhost:3111 MODE=locked node "$REPO/scripts/verify-install.mjs" >>"$WORK/logs/guards.log" 2>&1 && echo 'PASS: setup locked without token' || { tail -10 "$WORK/logs/guards.log"; exit 1; }
  stop guard-locked 3111
  psql "$(dburl "$gdb")" -qc "insert into users (name, phone, password_hash, role) values ('Pre-existing', '+12025550177', 'disabled:x', 'customer')" >/dev/null
  start guard-token "$SRC" 3111 "$genv"
  echo 'CMD: node scripts/verify-install.mjs MODE=occupied'; TEST_BASE_URL=http://localhost:3111 SETUP_TOKEN="$(token "$genv")" MODE=occupied node "$REPO/scripts/verify-install.mjs" >>"$WORK/logs/guards.log" 2>&1 && echo 'PASS: setup refuses occupied database' || { tail -10 "$WORK/logs/guards.log"; exit 1; }
  echo 'CMD: node scripts/verify-install.mjs MODE=bad-token'; TEST_BASE_URL=http://localhost:3111 SETUP_TOKEN="$(token "$genv")" MODE=bad-token node "$REPO/scripts/verify-install.mjs" >>"$WORK/logs/guards.log" 2>&1 && echo 'PASS: setup refuses wrong token' || { tail -10 "$WORK/logs/guards.log"; exit 1; }
  stop guard-token 3111
  psql "$(dburl "$gdb")" -Atc "select case when count(*)=0 then 'PASS: database still uninstalled after refused attempts' else 'FAIL: installed' end from settings where installed_at is not null"
}

managed() {
  [ -d "$MAN" ] || extract
  echo 'CMD: (managed package) npm ci --omit=dev'; (cd "$MAN" && npm ci --omit=dev >/dev/null 2>&1)
  node - "$MAN" <<'NODE'
const fs = require("fs"), path = require("path");
const root = process.argv[2]; let bad = 0, n = 0;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isSymbolicLink()) { n++; const t = fs.readlinkSync(f); if (path.isAbsolute(t) || !fs.existsSync(path.resolve(path.dirname(f), t))) { bad++; console.log("FAIL: dangling symlink", f, "->", t); } } else if (e.isDirectory()) walk(f); } };
walk(path.join(root, ".next"));
console.log(bad ? `FAIL: ${bad}/${n} symlinks dangling after install` : `PASS: all ${n} managed symlinks resolve against installed node_modules`);
process.exit(bad ? 1 : 0);
NODE
  local db=pkgv_man envf="$WORK/man.env"
  fresh "$db"; migrate_man "$db"; envfile "$envf" "$db"
  start managed "$MAN" 3112 "$envf"
  echo 'CMD: node scripts/smoke.mjs (SMOKE_CURRENCY=AED) against managed package :3112'
  TEST_BASE_URL=http://localhost:3112 SETUP_TOKEN="$(token "$envf")" ALLOW_DESTRUCTIVE_SMOKE=1 SMOKE_CURRENCY=AED node "$REPO/scripts/smoke.mjs" >"$WORK/logs/smoke-managed.log" 2>&1 && echo "PASS: smoke managed ($(count_pass "$WORK/logs/smoke-managed.log") stages)" || { tail -25 "$WORK/logs/smoke-managed.log"; stop managed 3112; exit 1; }
  # installation identity + standalone checks
  psql "$(dburl "$db")" -Atc "select 'PASS: installation identity present ('||installation_id||')' from settings where id=1" | sed -E 's/\(([0-9a-f-]{36})\)/(\1)/'
  curl -fsS http://localhost:3112/en/setup | grep -q 'already been installed' && echo 'PASS: managed setup permanently closed after install'
  local chunk; chunk=$(find "$MAN/.next/static" -name '*.js' | head -1 | sed "s|$MAN/.next|/_next|")
  curl -s "http://localhost:3112${chunk}.map" > "$WORK/map-body.txt"
  node - "$WORK/map-body.txt" "$chunk" <<'NODE'
const fs = require("fs");
const t = fs.readFileSync(process.argv[2], "utf8");
const isMap = t.trimStart().startsWith('{"version"') || /"sourcesContent"\s*:\s*\[\s*"/.test(t);
const hasOriginal = /export async function|import \{ drizzle|const assertDeliverable/.test(t);
if (isMap || hasOriginal) { console.log(`FAIL: ${process.argv[3]}.map exposes source-map/original source`); process.exit(1); }
console.log(`PASS: ${process.argv[3]}.map serves no source map and no original source (HTML shell only)`);
NODE
  stop managed 3112
  # Phase 2 security suite against managed
  local sdb=pkgv_man_sec senv="$WORK/man-sec.env" hook; hook=$(rand)
  fresh "$sdb"; migrate_man "$sdb"; envfile "$senv" "$sdb" "OTP_PROVIDER=webhook" "OTP_WEBHOOK_URL=http://127.0.0.1:3199/otp" "OTP_WEBHOOK_SECRET=$hook" "TRUST_PROXY_IP_HEADER=x-test-client-ip" "MUTATION_RATE_LIMIT_SCALE=0.1"
  start man-sec "$MAN" 3112 "$senv"
  echo 'CMD: node scripts/security.mjs against managed package :3112'
  TEST_BASE_URL=http://localhost:3112 SETUP_TOKEN="$(token "$senv")" TEST_DATABASE_URL="$(dburl "$sdb")" OTP_WEBHOOK_SECRET="$hook" OTP_HOOK_PORT=3199 ALLOW_DESTRUCTIVE_SMOKE=1 node "$REPO/scripts/security.mjs" >"$WORK/logs/security-man.log" 2>&1 && echo "PASS: security suite managed ($(count_pass "$WORK/logs/security-man.log") stages)" || { tail -25 "$WORK/logs/security-man.log"; stop man-sec 3112; exit 1; }
  stop man-sec 3112
}

isolation() {
  local a=pkgv_iso_a b=pkgv_iso_b ea="$WORK/iso-a.env" eb="$WORK/iso-b.env"
  fresh "$a"; fresh "$b"; migrate_src "$a"; migrate_man "$b"
  envfile "$ea" "$a"; envfile "$eb" "$b"
  start iso-a "$SRC" 3111 "$ea"; start iso-b "$MAN" 3112 "$eb"
  echo 'CMD: browser setup of two independent installations (source :3111 AED, managed :3112 KWD)'
  TOK_A="$(token "$ea")" TOK_B="$(token "$eb")" node - <<'NODE'
const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const assert = (await import("node:assert/strict")).default;
const browser = await chromium.launch({ headless: true });
const contexts = {};
async function setup(port, token, brand, phone, currency, key) {
  const ctx = await browser.newContext(); const page = await ctx.newPage(); page.setDefaultTimeout(12000);
  await page.goto(`http://localhost:${port}/en/setup`, { waitUntil: "networkidle" });
  const f = n => page.locator(`:is(input,select)[name="${n}"]`).first();
  await f("token").fill(token); await f("brand").fill(brand); await f("currency").selectOption(currency);
  await f("name").fill(`Owner ${key}`); await f("phone").fill(phone); await f("password").fill("IsolationPassword123!");
  await Promise.all([page.waitForURL(/\/en\/auth\/mfa/), page.getByRole("button", { name: "Install marketplace" }).click()]);
  await page.getByRole("heading", { name: "Secure your administrator account" }).waitFor();
  const home = await page.goto(`http://localhost:${port}/en`, { waitUntil: "networkidle" });
  assert.match(await home.text(), new RegExp(brand));
  contexts[key] = ctx;
  await page.close();
}
await setup(3111, process.env.TOK_A, "Buyer A Market", "+12025550101", "AED", "a");
await setup(3112, process.env.TOK_B, "Buyer B Market", "+12025550102", "KWD", "b");
// cross-brand leakage
const pa = await contexts.a.newPage(); const ha = await pa.goto("http://localhost:3111/en", { waitUntil: "networkidle" });
assert.doesNotMatch(await ha.text(), /Buyer B Market/);
const pb = await contexts.b.newPage(); const hb = await pb.goto("http://localhost:3112/en", { waitUntil: "networkidle" });
assert.doesNotMatch(await hb.text(), /Buyer A Market/);
// session cookie from A must not authenticate on B
const cookie = (await contexts.a.cookies()).find(c => c.name.endsWith("market_session"));
const stray = await browser.newContext();
await stray.addCookies([{ name: cookie.name, value: cookie.value, domain: "localhost", path: "/" }]);
const sp = await stray.newPage(); await sp.goto("http://localhost:3112/en/dashboard", { waitUntil: "networkidle" });
assert.match(sp.url(), /auth\/(sign-in|mfa)/);
console.log("PASS: two installations isolated (brands, sessions)");
await browser.close();
NODE
  psql "$(dburl "$a")" -Atc "select 'A users='||(select count(*) from users)||' products='||(select count(*) from products)||' identity='||installation_id from settings"
  psql "$(dburl "$b")" -Atc "select 'B users='||(select count(*) from users)||' products='||(select count(*) from products)||' identity='||installation_id from settings"
  ia=$(psql "$(dburl "$a")" -Atc 'select installation_id from settings'); ib=$(psql "$(dburl "$b")" -Atc 'select installation_id from settings')
  [ "$ia" != "$ib" ] && echo 'PASS: distinct installation identities' || { echo 'FAIL: identical identities'; exit 1; }
  ua=$(psql "$(dburl "$a")" -Atc "select string_agg(id::text, ',') from users"); ub=$(psql "$(dburl "$b")" -Atc "select string_agg(id::text, ',') from users")
  [ "$ua" != "$ub" ] && echo 'PASS: disjoint user records' || { echo 'FAIL: shared users'; exit 1; }
  ka=$(sed -n 's/^APP_SECRET_KEY=//p' "$ea"); kb=$(sed -n 's/^APP_SECRET_KEY=//p' "$eb"); [ "$ka" != "$kb" ] && echo 'PASS: distinct per-installation secrets'
  stop iso-a 3111; stop iso-b 3112
  # backup / restore of installation A only
  local r=pkgv_restore dump="$WORK/iso-a.dump"
  pg_dump "$(dburl "$a")" --format=custom --no-owner --no-acl --file="$dump"
  fresh "$r"; pg_restore --exit-on-error --no-owner --no-acl --dbname="$(dburl "$r")" "$dump"
  psql "$(dburl "$r")" -qc 'TRUNCATE sessions, rate_limits' >/dev/null
  before=$(psql "$(dburl "$a")" -Atc "select (select count(*) from users)||','||(select count(*) from products)||','||(select count(*) from media)||','||(select count(*) from payments)")
  after=$(psql "$(dburl "$r")" -Atc "select (select count(*) from users)||','||(select count(*) from products)||','||(select count(*) from media)||','||(select count(*) from payments)")
  [ "$before" = "$after" ] && echo "PASS: backup/restore counts match ($after)" || { echo "FAIL: restore mismatch $before vs $after"; exit 1; }
  psql "$(dburl "$r")" -c 'update settings set installed_at = null' >/dev/null 2>&1 && { echo 'FAIL: installation guard missing after restore'; exit 1; } || echo 'PASS: restored database still protected against reset'
  local renv="$WORK/restore.env"; sed "s|^DATABASE_URL=.*|DATABASE_URL=$(dburl "$r")|" "$ea" > "$renv"; chmod 600 "$renv"
  start restored "$SRC" 3111 "$renv"
  curl -fsS http://localhost:3111/en/setup | grep -q 'already been installed' && echo 'PASS: restored installation stays installed'
  curl -fsS http://localhost:3111/api/health >/dev/null && echo 'PASS: restored installation healthy'
  stop restored 3111
}

case "${1:-}" in
  audit) audit ;;
  source-build) source_build ;;
  source-smoke) source_smoke ;;
  source-security) source_security ;;
  managed) managed ;;
  isolation) isolation ;;
  *) echo "usage: $0 <audit|source-build|source-smoke|source-security|managed|isolation>"; exit 2 ;;
esac
echo "verify-packages: $1 finished"
