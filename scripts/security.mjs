import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Phase 2 security suite. Runs against a fresh, unclaimed instance started with:
 *   OTP_PROVIDER=webhook OTP_WEBHOOK_URL=http://127.0.0.1:$OTP_HOOK_PORT/otp OTP_WEBHOOK_SECRET=…
 *   TRUST_PROXY_IP_HEADER=x-test-client-ip MUTATION_RATE_LIMIT_SCALE=0.1 APP_SECRET_KEY=…
 * The local webhook receiver below stands in for the buyer's SMS gateway: it verifies the HMAC signature and records codes.
 * It is a test harness only; no message is delivered to a phone. Use scripts/verify-release.sh security.
 */
const base = process.env.TEST_BASE_URL, token = process.env.SETUP_TOKEN, dbUrl = process.env.TEST_DATABASE_URL;
const hookSecret = process.env.OTP_WEBHOOK_SECRET, hookPort = Number(process.env.OTP_HOOK_PORT || 3199);
if (!base || !token || !dbUrl || !hookSecret || process.env.ALLOW_DESTRUCTIVE_SMOKE !== "1") throw new Error("Set TEST_BASE_URL, SETUP_TOKEN, TEST_DATABASE_URL, OTP_WEBHOOK_SECRET and ALLOW_DESTRUCTIVE_SMOKE=1 for a disposable instance.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const pg = require("pg"), sharp = require("sharp");
const photo = fileURLToPath(new URL("../public/images/headphones.webp", import.meta.url));
const password = `Pw-${randomBytes(9).toString("hex")}`, newPassword = `New-${randomBytes(9).toString("hex")}`;
const P = { admin: "+12025550300", seller: "+12025550301", second: "+12025550302", shopper: "+12025550303", ghost: "+12025550399" };

const inbox = [];
const hook = createServer((req, res) => {
  let raw = ""; req.on("data", c => raw += c);
  req.on("end", () => {
    const ts = req.headers["x-circuit-timestamp"], sig = req.headers["x-circuit-signature"];
    const signed = sig === `sha256=${createHmac("sha256", hookSecret).update(`${ts}.${raw}`).digest("hex")}`;
    inbox.push({ ...JSON.parse(raw), signed });
    res.writeHead(signed ? 200 : 401); res.end();
  });
});
await new Promise(resolve => hook.listen(hookPort, "127.0.0.1", resolve));
const sql = new pg.Client({ connectionString: dbUrl }); await sql.connect();
const q = async (text, params = []) => (await sql.query(text, params)).rows;
const rateKey = (scope, id) => createHash("sha256").update(`${scope}:${id}`).digest("hex");
const sleep = ms => new Promise(r => setTimeout(r, ms));

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(secret, step) {
  let bits = 0, value = 0; const bytes = [];
  for (const ch of secret) { value = (value << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", Buffer.from(bytes)).update(msg).digest(), o = mac[19] & 15;
  return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, "0");
}
/** Next acceptable code: never a step the server already consumed (replay protection), never beyond the ±1 window. */
async function adminCode(secret) {
  const [row] = await q("select totp_last_step from users where role = 'admin' limit 1");
  for (;;) {
    const now = Math.floor(Date.now() / 30000), step = Math.max(now, (row?.totp_last_step ?? -1) + 1);
    if (step <= now + 1) return totp(secret, step);
    await sleep(2000);
  }
}
const wrongCode = secret => totp(secret, Math.floor(Date.now() / 30000) + 7);

const browser = await chromium.launch({ headless: true });
async function client(ip) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, extraHTTPHeaders: { "x-test-client-ip": ip } });
  const page = await context.newPage(); page.setDefaultTimeout(11000); page.on("dialog", d => d.accept());
  return page;
}
let step = "initialization";
async function stage(label, fn) { step = label; await fn(); console.log(`✓ ${label}`); }
const goto = (page, path) => page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
const field = (page, name) => page.locator(`:is(input,select,textarea)[name="${name}"]:not([type=hidden])`).first();
const button = (page, name) => page.getByRole("button", { name, exact: true });
const heading = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();
async function alertWith(page, text) {
  try { await page.getByRole("alert").filter({ hasText: text }).first().waitFor(); }
  catch (error) { throw new Error(`expected alert "${text}" on ${page.url()}; visible alerts: ${JSON.stringify(await page.getByRole("alert").allTextContents())}`, { cause: error }); }
}
const statusWith = (page, text) => page.getByRole("status").filter({ hasText: text }).first().waitFor();
async function goAfter(page, path, action) { await Promise.all([page.waitForURL(url => url.pathname === path), action()]); }
async function openRow(page, rowText, link, pattern) { await Promise.all([page.waitForURL(pattern), page.getByRole("row").filter({ hasText: rowText }).first().getByRole("link", { name: link }).click()]); }
async function signIn(page, phone, pass) {
  await goto(page, "/en/auth/sign-in");
  await field(page, "phone").fill(phone); await field(page, "password").fill(pass);
  await button(page, "Sign in").click();
}
async function signOut(page) { await goto(page, "/en/dashboard"); await goAfter(page, "/en", () => button(page, "Sign out").click()); }
async function register(page, name, phone, business) {
  await goto(page, business ? "/en/auth/sell" : "/en/auth/register");
  await field(page, "name").fill(name); await field(page, "phone").fill(phone); await field(page, "password").fill(password);
  if (business) await field(page, "businessName").fill(business);
  await button(page, business ? "Create storefront" : "Create account").click();
}
async function setStoreStatus(admin, name, status) {
  await goto(admin, "/en/dashboard/businesses");
  await openRow(admin, name, "Edit", /\/dashboard\/businesses\/[0-9a-f-]{36}$/);
  await field(admin, "status").selectOption(status);
  await button(admin, "Save changes").click();
}
async function productForm(page, title) {
  await goto(page, "/en/dashboard/products/new");
  await field(page, "title").fill(title); await field(page, "categoryId").selectOption({ label: "Speakers & Subwoofers" });
  await field(page, "price").fill("99"); await field(page, "description").fill("A detailed description for the security suite listing.");
  await field(page, "photos").setInputFiles(photo); await field(page, "status").selectOption("active");
}
async function codeFor(phone, purpose, since) {
  for (let i = 0; i < 60; i++) { const hit = inbox.slice(since).find(m => m.to === phone && m.purpose === purpose); if (hit) return hit; await sleep(100); }
  throw new Error(`no ${purpose} code delivered to ${phone}`);
}

let admin, seller, adminSecret, recovery, adminId, listingSlug;
try {
  admin = await client("10.0.0.11");
  await stage("Installation forces administrator MFA enrollment before any administrative access", async () => {
    await goto(admin, "/en/setup");
    await field(admin, "token").fill(token); await field(admin, "brand").fill("Security Bench");
    await field(admin, "name").fill("Owner Admin"); await field(admin, "phone").fill(P.admin); await field(admin, "password").fill(password);
    await goAfter(admin, "/en/auth/mfa", () => button(admin, "Install marketplace").click());
    await heading(admin, "Secure your administrator account");
    await goto(admin, "/en/dashboard/settings");
    await admin.waitForURL(/\/en\/auth\/mfa\?next=/);
    await button(admin, "Generate setup key").click();
    adminSecret = (await admin.locator(".mfa-secret").textContent()).replace(/\s/g, "");
    recovery = await admin.locator(".recovery-codes code").allTextContents();
    assert.equal(recovery.length, 8);
    await field(admin, "code").fill(wrongCode(adminSecret)); await button(admin, "Confirm and continue").click();
    await alertWith(admin, "That code does not match");
    await field(admin, "code").fill(await adminCode(adminSecret));
    await goAfter(admin, "/en/dashboard/settings", () => button(admin, "Confirm and continue").click());
    const [u] = await q("select id, totp_secret, totp_pending from users where role = 'admin'");
    adminId = u.id;
    assert.match(u.totp_secret, /^v1\./); assert.ok(!u.totp_secret.includes(adminSecret)); assert.equal(u.totp_pending, null);
    const stored = await q("select code_hash from recovery_codes where user_id = $1", [adminId]);
    assert.equal(stored.length, 8);
    assert.ok(stored.every(row => recovery.every(code => !row.code_hash.includes(code.replace("-", "")))), "recovery codes are stored only as hashes");
  });
  await stage("Administrator sign-in needs a fresh TOTP or an unused recovery code; replays and lockout are enforced", async () => {
    await signOut(admin);
    await signIn(admin, P.admin, password); await admin.waitForURL(/\/en\/auth\/mfa/);
    await heading(admin, "Enter your security code");
    await goto(admin, "/en/dashboard"); await admin.waitForURL(/\/en\/auth\/mfa/);
    await field(admin, "code").fill(wrongCode(adminSecret)); await button(admin, "Verify").click();
    await alertWith(admin, "That code is not valid");
    const accepted = await adminCode(adminSecret);
    await field(admin, "code").fill(accepted); await goAfter(admin, "/en/dashboard", () => button(admin, "Verify").click());
    await heading(admin, "Marketplace overview");
    await signOut(admin); await signIn(admin, P.admin, password); await admin.waitForURL(/\/en\/auth\/mfa/);
    await field(admin, "code").fill(accepted); await button(admin, "Verify").click();
    await alertWith(admin, "Codes can be used only once");
    await field(admin, "code").fill(recovery[0]); await goAfter(admin, "/en/dashboard", () => button(admin, "Verify").click());
    await signOut(admin); await signIn(admin, P.admin, password); await admin.waitForURL(/\/en\/auth\/mfa/);
    await field(admin, "code").fill(recovery[0]); await button(admin, "Verify").click();
    await alertWith(admin, "Codes can be used only once");
    // A success resets the counter, so five consecutive failures (the reuse above plus four more) trigger the lockout.
    for (let i = 0; i < 4; i++) {
      await goto(admin, "/en/auth/mfa");
      await field(admin, "code").fill(wrongCode(adminSecret)); await button(admin, "Verify").click();
      await alertWith(admin, "That code is not valid");
    }
    await goto(admin, "/en/auth/mfa");
    await field(admin, "code").fill(await adminCode(adminSecret)); await button(admin, "Verify").click();
    await alertWith(admin, "Too many incorrect codes");
    await q("delete from rate_limits where key = $1", [rateKey("mfa-fail", adminId)]);
    await field(admin, "code").fill(await adminCode(adminSecret)); await goAfter(admin, "/en/dashboard", () => button(admin, "Verify").click());
  });
  await stage("Onboarding controls are configurable and recorded", async () => {
    await goto(admin, "/en/dashboard/settings");
    await field(admin, "phoneVerification").selectOption("required");
    await field(admin, "dailyStoreLimit").fill("2"); await field(admin, "storeMediaQuotaMb").fill("1");
    await field(admin, "paymentInstructions").fill("Security suite transfer instructions. Never send money.");
    await button(admin, "Save changes").click(); await statusWith(admin, "Changes saved.");
    const [s] = await q("select store_approval, phone_verification, daily_store_limit, store_media_quota_mb from settings");
    assert.deepEqual(s, { store_approval: true, phone_verification: "required", daily_store_limit: 2, store_media_quota_mb: 1 });
    const [entry] = await q("select target from audit_log where action = 'settings.save' order by created_at desc limit 1");
    assert.match(entry.target, /phoneVerification=required/); assert.match(entry.target, /dailyStoreLimit=2/);
  });
  await stage("A new storefront stays private until its phone is verified by OTP and an administrator approves it", async () => {
    seller = await client("10.0.0.21");
    await register(seller, "Verified Seller", P.seller, "Verified Electronics"); await seller.waitForURL(url => url.pathname === "/en/dashboard");
    await seller.getByText("Your storefront is under review", { exact: false }).waitFor();
    await seller.getByRole("link", { name: "Verify your phone number first." }).waitFor();
    await productForm(seller, "Gated Listing"); await button(seller, "Save changes").click();
    await alertWith(seller, "The store and category must be active to publish");
    const [store] = await q("select slug, status from businesses where name = 'Verified Electronics'");
    assert.equal(store.status, "pending");
    assert.equal((await seller.request.get(new URL(`/en/stores/${store.slug}`, base).href)).status(), 404, "pending storefronts are not public");
    await setStoreStatus(admin, "Verified Electronics", "active");
    await alertWith(admin, "Phone verification is required");
    await goto(seller, "/en/dashboard/account");
    const since = inbox.length;
    await button(seller, "Text me a code").click(); await statusWith(seller, "We sent a 6-digit code");
    const message = await codeFor(P.seller, "phone_verify", since);
    assert.equal(message.signed, true, "webhook requests carry a valid HMAC signature"); assert.match(message.code, /^\d{6}$/);
    await field(seller, "code").fill(message.code === "000000" ? "111111" : "000000"); await button(seller, "Verify phone").click();
    await alertWith(seller, "That code is invalid or has expired");
    await field(seller, "code").fill(message.code); await button(seller, "Verify phone").click();
    await seller.locator(".status-pill").getByText("Verified", { exact: true }).waitFor();
    assert.equal(await button(seller, "Text me a code").count(), 0, "verification controls disappear once verified");
    const [after] = await q("select u.phone_verified_at, b.status from users u join businesses b on b.owner_id = u.id where u.phone = $1", [P.seller]);
    assert.ok(after.phone_verified_at); assert.equal(after.status, "pending", "approval is still required");
    await setStoreStatus(admin, "Verified Electronics", "active"); await admin.waitForURL(url => url.pathname === "/en/dashboard/businesses");
    await productForm(seller, "Gated Listing"); await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
    [{ slug: listingSlug }] = await q("select slug from products where title = 'Gated Listing'");
    assert.equal((await seller.request.get(new URL(`/en/products/${listingSlug}`, base).href)).status(), 200);
  });
  let second, shopper;
  await stage("The daily storefront cap blocks mass free-store creation without blocking shoppers", async () => {
    second = await client("10.0.0.22");
    await register(second, "Second Seller", P.second, "Second Shop"); await second.waitForURL(url => url.pathname === "/en/dashboard");
    shopper = await client("10.0.0.23");
    await register(shopper, "Third Applicant", P.shopper, "Third Shop");
    await alertWith(shopper, "New storefront registrations are paused for today");
    assert.equal((await q("select count(*)::int as n from users where phone = $1", [P.shopper]))[0].n, 0, "the refused registration left no account behind");
    await register(shopper, "Third Shopper", P.shopper); await shopper.waitForURL(url => url.pathname === "/en");
  });
  await stage("Uploads: client pre-check for oversize files and the per-storefront storage quota", async () => {
    const side = 1500, raw = Buffer.alloc(side * side * 3); for (let i = 0; i < raw.length; i++) raw[i] = (Math.random() * 256) | 0;
    writeFileSync("/tmp/circuit-noise.jpg", await sharp(raw, { raw: { width: side, height: side, channels: 3 } }).jpeg({ quality: 90 }).toBuffer());
    writeFileSync("/tmp/circuit-oversize.jpg", randomBytes(5 * 1024 * 1024));
    await goto(seller, "/en/dashboard/products");
    await openRow(seller, "Gated Listing", "Edit", /\/dashboard\/products\/[0-9a-f-]{36}$/);
    await field(seller, "photos").setInputFiles("/tmp/circuit-oversize.jpg"); await button(seller, "Save changes").click();
    await alertWith(seller, "is larger than 4 MB");
    await field(seller, "photos").setInputFiles("/tmp/circuit-noise.jpg"); await button(seller, "Save changes").click();
    await alertWith(seller, "1 MB photo storage quota");
    assert.equal((await q("select count(*)::int as n from product_images pi join products p on p.id = pi.product_id where p.title = 'Gated Listing'"))[0].n, 1);
  });
  await stage("Password reset by OTP revokes every session and does not reveal which numbers are registered", async () => {
    const other = await client("10.0.0.31");
    await goto(other, "/en/auth/reset"); await field(other, "phone").fill(P.seller);
    const since = inbox.length;
    await button(other, "Send code").click(); await other.waitForURL(/step=code/);
    const message = await codeFor(P.seller, "password_reset", since);
    await goto(other, "/en/auth/reset"); await field(other, "phone").fill(P.ghost);
    await button(other, "Send code").click(); await other.waitForURL(/step=code/);
    await other.getByText("If an account exists for this number", { exact: false }).waitFor();
    await sleep(700); assert.equal(inbox.filter(m => m.to === P.ghost).length, 0, "unregistered numbers receive nothing yet see the same page");
    await goto(other, `/en/auth/reset?step=code&phone=${encodeURIComponent(P.seller)}`);
    await field(other, "code").fill(message.code === "000000" ? "111111" : "000000"); await field(other, "password").fill(newPassword);
    await button(other, "Reset password").click(); await alertWith(other, "That code is invalid or has expired");
    await field(other, "code").fill(message.code); await field(other, "password").fill(newPassword);
    await goAfter(other, "/en/auth/sign-in", () => button(other, "Reset password").click());
    await statusWith(other, "Your password was updated");
    await goto(seller, "/en/dashboard"); await seller.waitForURL(/\/en\/auth\/sign-in/);
    await signIn(seller, P.seller, password); await alertWith(seller, "Incorrect phone number or password");
    await signIn(seller, P.seller, newPassword); await seller.waitForURL(url => url.pathname === "/en/dashboard");
  });
  await stage("Administrator-issued reset links are shown once, work once, and expire", async () => {
    const issue = async () => {
      await goto(admin, "/en/dashboard/users");
      await openRow(admin, "Third Shopper", "Edit", /\/dashboard\/users\/[0-9a-f-]{36}$/);
      await button(admin, "Create one-time reset link").click();
      const text = await admin.getByRole("status").filter({ hasText: "One-time reset link" }).textContent();
      return text.match(/\/en\/auth\/reset\?token=[0-9a-f]{64}/)[0];
    };
    const link = await issue();
    assert.equal((await q("select count(*)::int as n from password_resets where digest = $1", [link.split("=")[1]]))[0].n, 0, "the token itself is never stored");
    await goto(shopper, link); await field(shopper, "password").fill(newPassword);
    await goAfter(shopper, "/en/auth/sign-in", () => button(shopper, "Save new password").click());
    await goto(shopper, link); await field(shopper, "password").fill(`${newPassword}x`); await button(shopper, "Save new password").click();
    await alertWith(shopper, "invalid, already used, or expired");
    const expired = await issue();
    await q("update password_resets set expires_at = now() - interval '1 minute' where used_at is null");
    await goto(shopper, expired); await field(shopper, "password").fill(`${newPassword}y`); await button(shopper, "Save new password").click();
    await alertWith(shopper, "invalid, already used, or expired");
    await signIn(shopper, P.shopper, newPassword); await shopper.waitForURL(url => url.pathname === "/en");
  });
  await stage("Sign-in throttling stops password guessing without locking the owner out of a known device", async () => {
    await signOut(second);
    const attackers = await Promise.all(["10.0.0.51", "10.0.0.52", "10.0.0.53", "10.0.0.54", "10.0.0.55"].map(client));
    for (let i = 0; i < 5; i++) { await signIn(attackers[0], P.second, `guess-${i}-wrong`); await alertWith(attackers[0], "Incorrect phone number or password"); }
    await signIn(attackers[0], P.second, "guess-6-wrong"); await alertWith(attackers[0], "Too many failed attempts for this account from your network");
    // 5 failures above + 4 + 4 + 4 + 3 = 20 failures across networks, the account-wide threshold (SIGNIN_LIMITS.phoneFailures).
    for (const [index, attacker] of attackers.slice(1).entries()) for (let i = 0; i < (index === 3 ? 3 : 4); i++) { await signIn(attacker, P.second, `spray-${i}`); await alertWith(attacker, "Incorrect phone number or password"); }
    const stranger = await client("10.0.0.56");
    await signIn(stranger, P.second, password); await alertWith(stranger, "temporarily protected");
    await signIn(second, P.second, password); await second.waitForURL(url => url.pathname === "/en/dashboard");
  });
  await stage("Per-account mutation budgets stop runaway seller actions", async () => {
    await goto(seller, "/en/dashboard/billing");
    const starter = seller.locator(".plan-card").filter({ has: seller.getByRole("heading", { name: "Starter", exact: true }) });
    await starter.locator('input[name="reference"]').fill("SECURITY-SUITE-REF-1");
    await goAfter(seller, "/en/dashboard/payments", () => starter.getByRole("button", { name: "Submit for review" }).click());
    for (let i = 0; i < 3; i++) { await goto(seller, "/en/dashboard/store"); await field(seller, "city").fill(`City ${i}`); await button(seller, "Save changes").click(); await statusWith(seller, "Changes saved."); }
    await goto(seller, "/en/dashboard/store"); await field(seller, "city").fill("City 4"); await button(seller, "Save changes").click();
    await alertWith(seller, "doing that too often");
  });
  await stage("Sessions can be listed and revoked; idle and absolute lifetimes are enforced; cookies are HttpOnly", async () => {
    const laptop = await client("10.0.0.24");
    await signIn(laptop, P.seller, newPassword); await laptop.waitForURL(url => url.pathname === "/en/dashboard");
    await goto(seller, "/en/dashboard/account");
    assert.equal(await seller.locator(".session-list > li").count(), 2);
    await seller.locator(".session-list > li").filter({ hasNotText: "This device" }).getByRole("button", { name: "Sign out" }).click();
    await seller.waitForFunction(() => document.querySelectorAll(".session-list > li").length === 1);
    await goto(laptop, "/en/dashboard"); await laptop.waitForURL(/\/en\/auth\/sign-in/);
    const cookie = (await seller.context().cookies()).find(c => c.name.endsWith("market_session"));
    assert.ok(cookie?.httpOnly); assert.equal(cookie.sameSite, "Lax");
    await q("update sessions set last_seen_at = now() - interval '8 days' where user_id = (select id from users where phone = $1)", [P.seller]);
    await goto(seller, "/en/dashboard"); await seller.waitForURL(/\/en\/auth\/sign-in/);
    await q("update sessions set created_at = now() - interval '13 hours' where user_id = $1", [adminId]);
    await goto(admin, "/en/dashboard"); await admin.waitForURL(/\/en\/auth\/sign-in/);
    assert.equal((await q("select count(*)::int as n from sessions where user_id = $1", [adminId]))[0].n, 0, "expired sessions are deleted");
  });
  await stage("The audit log records security, onboarding and seller financial events with the client address", async () => {
    const actions = new Set((await q("select distinct action from audit_log")).map(r => r.action));
    for (const action of ["installation.completed", "mfa.enabled", "auth.signin.password", "auth.signin.mfa", "auth.mfa.failed", "settings.save", "store.registered", "store.save",
      "account.phone.code_sent", "account.phone.verified", "seller.product.status", "seller.payment.requested", "auth.reset.code_sent", "auth.password.reset", "user.reset_link.issued", "account.session.revoked"]) {
      assert.ok(actions.has(action), `missing audit action ${action}`);
    }
    assert.equal((await q("select count(*)::int as n from audit_log where action = 'auth.signin.mfa' and target = 'recovery code'"))[0].n, 1);
    const [verified] = await q("select ip from audit_log where action = 'account.phone.verified'");
    assert.equal(verified.ip, "10.0.0.21");
    const [payment] = await q("select target from audit_log where action = 'seller.payment.requested' order by created_at desc limit 1");
    assert.match(payment.target, /subscription starter/);
  });
} catch (error) {
  console.error(`Security suite failed during: ${step}`);
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close(); await sql.end(); hook.close();
}
