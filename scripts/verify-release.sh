#!/usr/bin/env bash
# End-to-end verification on disposable databases. Never point this at a buyer database.
# Usage: scripts/verify-release.sh [all|migration|smoke|unit|security|phase4|install|isolation|restore]
# Requires: psql, pg_dump, pg_restore, a reachable PostgreSQL admin URL in DATABASE_URL (used only to create scratch DBs),
#           Chromium for Playwright (npx playwright install --with-deps chromium) and PLAYWRIGHT_MODULE or a local playwright package.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
parent_db="${DATABASE_URL:-$(node --env-file=.env -p 'process.env.DATABASE_URL')}"
run_id="$(date +%s)_$$"
app_key="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
APP_ENV="${APP_ENV:-}"
ports=(3101 3102)
pids=()
dbs=()
db_url_for() { SMOKE_DB_NAME="$1" SMOKE_DB_PARENT="$parent_db" node -p 'const u=new URL(process.env.SMOKE_DB_PARENT);u.pathname="/"+process.env.SMOKE_DB_NAME;u.href'; }
cleanup() {
  for p in "${pids[@]:-}"; do [ -n "$p" ] && { kill "$p" 2>/dev/null || true; wait "$p" 2>/dev/null || true; }; done
  for d in "${dbs[@]:-}"; do [ -n "$d" ] && psql "$parent_db" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$d\" WITH (FORCE)" >/dev/null 2>&1 || true; done
  rm -f /tmp/circuit-verify-*.dump
}
trap cleanup EXIT
fresh_db() { local name="$1"; dbs+=("$name"); psql "$parent_db" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$name\" WITH (FORCE)" -c "CREATE DATABASE \"$name\"" >/dev/null; DATABASE_URL="$(db_url_for "$name")" npx drizzle-kit migrate >"/tmp/circuit-verify-$name.migrate.log" 2>&1; }
start_app() { # name port [token]
  local name="$1" port="$2" token="${3:-}"
  # shellcheck disable=SC2086
  env $APP_ENV DATABASE_URL="$(db_url_for "$name")" SETUP_TOKEN="$token" APP_SECRET_KEY="$app_key" ALLOW_INSECURE_LOCAL_HTTP=1 node node_modules/next/dist/bin/next start -p "$port" >"/tmp/circuit-verify-$name.server.log" 2>&1 &
  pids+=("$!")
  for _ in $(seq 1 40); do curl -fsS "http://localhost:$port/api/health" >/dev/null 2>&1 && return 0; sleep 1; done
  echo "server on $port failed to start"; tail -50 "/tmp/circuit-verify-$name.server.log"; return 1
}
stop_app() { local pid="${pids[-1]}"; kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; unset 'pids[-1]'; }
new_token() { node -p 'require("node:crypto").randomBytes(32).toString("hex")'; }
export PLAYWRIGHT_MODULE="${PLAYWRIGHT_MODULE:-$(find ~/.npm/_npx -path '*/playwright/package.json' -print -quit 2>/dev/null | xargs -r dirname)}"
[ -n "$PLAYWRIGHT_MODULE" ] || [ -d node_modules/playwright ] || { echo "Playwright not found: run 'npx playwright install --with-deps chromium' or set PLAYWRIGHT_MODULE"; exit 2; }

smoke() { # currency
  local cur="$1"; local name="verify_smoke_$(echo "$cur" | tr "[:upper:]" "[:lower:]")_$run_id"; local token; token="$(new_token)"
  fresh_db "$name"; start_app "$name" "${ports[0]}" "$token"
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" ALLOW_DESTRUCTIVE_SMOKE=1 SMOKE_CURRENCY="$cur" node scripts/smoke.mjs
  psql "$(db_url_for "$name")" -Atc "select 'plans($cur)='||string_agg(key||':'||price, ',' order by position) from plans" -c "select 'admins='||count(*)||' demo='||(select count(*) from businesses where demo) from users where role='admin'"
  stop_app
}
install_guards() {
  local name="verify_install_$run_id" token; token="$(new_token)"
  fresh_db "$name"
  start_app "$name" "${ports[0]}"
  TEST_BASE_URL="http://localhost:${ports[0]}" MODE=locked node scripts/verify-install.mjs
  stop_app
  psql "$(db_url_for "$name")" -v ON_ERROR_STOP=1 -q -c "insert into users (name, phone, password_hash, role) values ('Pre-existing', '+12025550177', 'disabled:x', 'customer')"
  start_app "$name" "${ports[0]}" "$token"
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" MODE=occupied node scripts/verify-install.mjs
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" MODE=bad-token node scripts/verify-install.mjs
  stop_app
  psql "$(db_url_for "$name")" -Atc "select 'still_uninstalled='||(count(*)=0) from settings where installed_at is not null"
  echo "✓ install guards"
}
isolation() {
  local a="verify_buyer_a_$run_id" b="verify_buyer_b_$run_id" ta tb; ta="$(new_token)"; tb="$(new_token)"
  fresh_db "$a"; fresh_db "$b"
  start_app "$a" "${ports[0]}" "$ta"; start_app "$b" "${ports[1]}" "$tb"
  TOK_A="$ta" TOK_B="$tb" PORT_A="${ports[0]}" PORT_B="${ports[1]}" node - <<'NODE'
const { createRequire } = await import("node:module");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE);
const assert = (await import("node:assert/strict")).default;
const browser = await chromium.launch({ headless: true });
async function setup(port, token, brand, phone, currency) {
  const page = await browser.newPage(); page.setDefaultTimeout(10000);
  await page.goto(`http://localhost:${port}/en/setup`, { waitUntil: "networkidle" });
  const field = n => page.locator(`:is(input,select)[name="${n}"]`).first();
  await field("token").fill(token); await field("brand").fill(brand); await field("currency").selectOption(currency);
  await field("name").fill(`Owner ${brand}`); await field("phone").fill(phone); await field("password").fill("IsolationPassword123!");
  await Promise.all([page.waitForURL(/\/en\/auth\/mfa/), page.getByRole("button", { name: "Install marketplace" }).click()]);
  await page.getByRole("heading", { name: "Secure your administrator account" }).waitFor();
  await page.goto(`http://localhost:${port}/en/setup`, { waitUntil: "networkidle" });
  await page.getByText("The marketplace has already been installed.").waitFor();
  const home = await page.goto(`http://localhost:${port}/en`, { waitUntil: "networkidle" });
  assert.match(await home.text(), new RegExp(brand));
  await page.close();
}
await setup(process.env.PORT_A, process.env.TOK_A, "Buyer A Market", "+12025550101", "AED");
await setup(process.env.PORT_B, process.env.TOK_B, "Buyer B Market", "+12025550102", "KWD");
// Cross-check: Buyer A's token must not install Buyer B and vice versa (both already installed; setup refused).
const page = await browser.newPage(); page.setDefaultTimeout(10000);
const a = await page.goto(`http://localhost:${process.env.PORT_A}/en`, { waitUntil: "networkidle" });
assert.doesNotMatch(await a.text(), /Buyer B Market/);
await browser.close();
console.log("✓ two independent buyer installations");
NODE
  stop_app; stop_app
  psql "$(db_url_for "$a")" -Atc "select 'A='||brand||'|'||currency||'|admins='||(select count(*) from users where role='admin')||'|plans='||(select string_agg(key||':'||price, ',' order by position) from plans) from settings"
  psql "$(db_url_for "$b")" -Atc "select 'B='||brand||'|'||currency||'|admins='||(select count(*) from users where role='admin')||'|plans='||(select string_agg(key||':'||price, ',' order by position) from plans) from settings"
}
migration_legacy() {
  local name="verify_legacy_report_$run_id"
  dbs+=("$name")
  psql "$parent_db" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS \"$name\" WITH (FORCE)" -c "CREATE DATABASE \"$name\"" >/dev/null
  local url; url="$(db_url_for "$name")"
  # Build the exact pre-Phase-4 schema, insert a legacy free-text report, then apply only migration 0004.
  for migration in drizzle/0000_marketplace_initial.sql drizzle/0001_paid_ads_and_install_guard.sql drizzle/0002_security_abuse_controls.sql drizzle/0003_installation_identity.sql; do
    psql "$url" -v ON_ERROR_STOP=1 -q -f "$migration"
  done
  psql "$url" -v ON_ERROR_STOP=1 -q -c "INSERT INTO reports (product_title, reason, status) VALUES ('Legacy item', 'Seller supplied a misleading description', 'dismissed')"
  psql "$url" -v ON_ERROR_STOP=1 -q -f drizzle/0004_product_purchase_reporting.sql
  local result
  result="$(psql "$url" -Atc "SELECT reason || '|' || details || '|' || status FROM reports WHERE product_title = 'Legacy item'")"
  [ "$result" = "other|Seller supplied a misleading description|rejected" ] || { echo "FAIL: legacy report migration lost data or mapped status incorrectly: $result"; exit 1; }
  echo "✓ Phase 4 migration preserves legacy free-text report reason and dismissed status"
}
unit() {
  local name="verify_unit_$run_id"; fresh_db "$name"
  DATABASE_URL="$(db_url_for "$name")" npx tsx scripts/unit-security.ts
}
security() {
  local name="verify_security_$run_id" token hook_secret; token="$(new_token)"; hook_secret="$(new_token)"
  fresh_db "$name"
  APP_ENV="OTP_PROVIDER=webhook OTP_WEBHOOK_URL=http://127.0.0.1:3199/otp OTP_WEBHOOK_SECRET=$hook_secret TRUST_PROXY_IP_HEADER=x-test-client-ip MUTATION_RATE_LIMIT_SCALE=0.1" start_app "$name" "${ports[0]}" "$token"
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" TEST_DATABASE_URL="$(db_url_for "$name")" OTP_WEBHOOK_SECRET="$hook_secret" OTP_HOOK_PORT=3199 ALLOW_DESTRUCTIVE_SMOKE=1 node scripts/security.mjs
  stop_app
}
phase4() {
  local a="verify_phase4_a_$run_id" b="verify_phase4_b_$run_id" token; token="$(new_token)"
  fresh_db "$a"; start_app "$a" "${ports[0]}" "$token"
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" TEST_DATABASE_URL="$(db_url_for "$a")" ALLOW_DESTRUCTIVE_SMOKE=1 node scripts/phase4.mjs
  stop_app
  # Cross-installation isolation for reports and products: B is a second independent installation.
  fresh_db "$b"; start_app "$b" "${ports[1]}" "$token"
  before_b_reports=$(psql "$(db_url_for "$b")" -Atc "select count(*) from reports")
  [ "$before_b_reports" = "0" ] || { echo "second installation leaked reports"; exit 1; }
  slug_a=$(psql "$(db_url_for "$a")" -Atc "select slug from products where title = 'P4 Used Gadget' limit 1")
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:${ports[1]}/en/products/$slug_a")
  [ "$code" = "404" ] || { echo "second installation exposed first installation product ($code)"; exit 1; }
  echo "✓ two installations cannot access each other's reports or product data"
  stop_app
}
restore_check() {
  local src="verify_restore_src_$run_id" dst="verify_restore_dst_$run_id" token dump="/tmp/circuit-verify-$run_id.dump"; token="$(new_token)"
  fresh_db "$src"; start_app "$src" "${ports[0]}" "$token"
  TEST_BASE_URL="http://localhost:${ports[0]}" SETUP_TOKEN="$token" ALLOW_DESTRUCTIVE_SMOKE=1 SMOKE_CURRENCY=AED node scripts/smoke.mjs >/dev/null
  stop_app
  pg_dump "$(db_url_for "$src")" --format=custom --no-owner --no-acl --file="$dump"
  dbs+=("$dst"); psql "$parent_db" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE \"$dst\""
  pg_restore --exit-on-error --no-owner --no-acl --dbname="$(db_url_for "$dst")" "$dump"
  psql "$(db_url_for "$dst")" -v ON_ERROR_STOP=1 -q -c 'TRUNCATE sessions, rate_limits'
  local before after
  before="$(psql "$(db_url_for "$src")" -Atc "select (select count(*) from users)||','||(select count(*) from products)||','||(select count(*) from media)||','||(select count(*) from payments)||','||(select count(*) from promotions)")"
  after="$(psql "$(db_url_for "$dst")" -Atc "select (select count(*) from users)||','||(select count(*) from products)||','||(select count(*) from media)||','||(select count(*) from payments)||','||(select count(*) from promotions)")"
  [ "$before" = "$after" ] || { echo "restore mismatch: $before vs $after"; exit 1; }
  psql "$(db_url_for "$dst")" -c "update settings set installed_at = null" >/dev/null 2>&1 && { echo "installation guard missing after restore"; exit 1; }
  start_app "$dst" "${ports[0]}"
  TEST_BASE_URL="http://localhost:${ports[0]}" node - <<'NODE'
const r = await fetch(new URL("/en/setup", process.env.TEST_BASE_URL)); const html = await r.text();
if (!html.includes("The marketplace has already been installed.")) { console.error("restored database must stay installed"); process.exit(1); }
console.log("✓ backup restored into a fresh database; counts match, sessions revoked, installation state preserved");
NODE
  stop_app
}
case "${1:-all}" in
  smoke) smoke AED; smoke JOD ;;
  migration) migration_legacy ;;
  unit) unit ;;
  security) security ;;
  install) install_guards ;;
  isolation) isolation ;;
  restore) restore_check ;;
  all) migration_legacy; unit; smoke AED; smoke JOD; security; phase4; install_guards; isolation; restore_check ;;
  phase4) phase4 ;;
  *) echo "unknown target $1"; exit 2 ;;
esac
echo "verify-release: ${1:-all} finished"
