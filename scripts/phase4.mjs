import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHmac, randomBytes } from "node:crypto";

const base = process.env.TEST_BASE_URL;
const token = process.env.SETUP_TOKEN;
const dbUrl = process.env.TEST_DATABASE_URL;
if (!base || !token || !dbUrl || process.env.ALLOW_DESTRUCTIVE_SMOKE !== "1") {
  throw new Error("Point TEST_BASE_URL at an unclaimed test database, provide SETUP_TOKEN and TEST_DATABASE_URL, and set ALLOW_DESTRUCTIVE_SMOKE=1.");
}
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const pg = require("pg");
const sql = new pg.Client({ connectionString: dbUrl });
await sql.connect();
const q = async (text, params = []) => (await sql.query(text, params)).rows;

const browser = await chromium.launch({ headless: true });
const photo = fileURLToPath(new URL("../public/images/headphones.webp", import.meta.url));
const password = randomBytes(15).toString("hex");
const P = { admin: "+12025550401", seller: "+12025550402", seller2: "+12025550403", seller3: "+12025550404", buyer: "+12025550405", contact: "+12025550406" };
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(secret, step) {
  let bits = 0, value = 0; const bytes = [];
  for (const ch of secret) { value = (value << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", Buffer.from(bytes)).update(msg).digest(), o = mac[19] & 15;
  return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, "0");
}
let step = "initialization";
async function stage(label, fn) { step = label; await fn(); console.log(`✓ ${label}`); }
const goto = (page, path) => page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
const heading = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.locator(`:is(input,select,textarea)[name="${name}"]:not([type=hidden])`).first();
const alertWith = (page, text) => page.getByRole("alert").filter({ hasText: text }).first().waitFor();
const statusWith = (page, text) => page.getByRole("status").filter({ hasText: text }).first().waitFor();
async function goAfter(page, path, action) { await Promise.all([page.waitForURL(url => url.pathname === path), action()]); }
async function openRow(page, rowText, link, pattern) { await Promise.all([page.waitForURL(pattern), page.getByRole("row").filter({ hasText: rowText }).first().getByRole("link", { name: link }).click()]); }
async function enrollMfa(page) {
  await button(page, "Generate setup key").click();
  const secret = (await page.locator(".mfa-secret").textContent()).replace(/\s/g, "");
  await field(page, "code").fill(totp(secret, Math.floor(Date.now() / 30000)));
  await button(page, "Confirm and continue").click();
}
async function register(page, name, phone, business) {
  await goto(page, business ? "/en/auth/sell" : "/en/auth/register");
  await field(page, "name").fill(name); await field(page, "phone").fill(phone); await field(page, "password").fill(password);
  if (business) await field(page, "businessName").fill(business);
  await button(page, business ? "Create storefront" : "Create account").click();
}
async function approveStore(admin, name) {
  await goto(admin, "/en/dashboard/businesses");
  await openRow(admin, name, "Edit", /\/dashboard\/businesses\/[0-9a-f-]{36}$/);
  await field(admin, "status").selectOption("active");
  await goAfter(admin, "/en/dashboard/businesses", () => button(admin, "Save changes").click());
}
async function setContact(seller, phone, whatsapp) {
  await goto(seller, "/en/dashboard/store");
  await field(seller, "phone").fill(phone); await field(seller, "whatsapp").fill(whatsapp);
  await button(seller, "Save changes").click(); await statusWith(seller, "Changes saved.");
}
async function createProduct(seller, { title, price, condition, shipping, status = "active" }) {
  await goto(seller, "/en/dashboard/products/new");
  await field(seller, "title").fill(title);
  await field(seller, "categoryId").selectOption({ label: "Speakers & Subwoofers" });
  await field(seller, "price").fill(price);
  await field(seller, "description").fill(`Phase 4 test listing for ${title}.`);
  await field(seller, "condition").selectOption(condition);
  await field(seller, "shipping").selectOption(shipping);
  await field(seller, "photos").setInputFiles(photo);
  await field(seller, "status").selectOption(status);
  await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
  const [row] = await q("select id, slug from products where title = $1", [title]);
  return row;
}

let admin, seller, seller2, seller3, buyer, guest;
let newSlug, usedSlug, newId;
try {
  [admin, seller, seller2, seller3, buyer, guest] = await Promise.all(Array.from({ length: 6 }, async () => {
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(11000); page.on("dialog", d => d.accept()); return page;
  }));
  await stage("setup: owner install with mandatory MFA", async () => {
    await goto(admin, "/en/setup");
    await field(admin, "token").fill(token); await field(admin, "brand").fill("Phase Four Market");
    await field(admin, "name").fill("Owner Four"); await field(admin, "phone").fill(P.admin); await field(admin, "password").fill(password);
    await goAfter(admin, "/en/auth/mfa", () => button(admin, "Install marketplace").click());
    await enrollMfa(admin); await admin.waitForURL(url => url.pathname === "/en/dashboard");
    await heading(admin, "Marketplace overview");
  });
  await stage("setup: seller stores approved with public contacts", async () => {
    await register(seller, "P4 Seller", P.seller, "P4 Electronics");
    await register(seller2, "P4 Seller Two", P.seller2, "P4 Phone Only");
    await register(seller3, "P4 Seller Three", P.seller3, "P4 Silent Store");
    await register(buyer, "P4 Buyer", P.buyer);
    await approveStore(admin, "P4 Electronics");
    await approveStore(admin, "P4 Phone Only");
    await approveStore(admin, "P4 Silent Store");
    await setContact(seller, P.contact, P.contact);
    await setContact(seller2, P.contact, "");
    await setContact(seller3, "", "");
  });
  await stage("product creation with NEW condition", async () => {
    const row = await createProduct(seller, { title: "P4 New Gadget", price: "199", condition: "new", shipping: "available" });
    newSlug = row.slug; newId = row.id;
    const [db] = await q("select price, condition, shipping from products where id = $1", [newId]);
    assert.deepEqual(db, { price: 19900, condition: "new", shipping: "available" });
  });
  await stage("correct price and currency display", async () => {
    await goto(guest, `/en/products/${newSlug}`);
    await guest.getByText("AED 199", { exact: true }).waitFor();
    await guest.getByText("New", { exact: true }).first().waitFor();
    await guest.getByText("Shipping available", { exact: true }).waitFor();
    await goto(guest, `/ar/products/${newSlug}`);
    await guest.getByText("جديد", { exact: true }).first().waitFor();
    await guest.getByText("الشحن متوفر", { exact: true }).waitFor();
    assert.match(await guest.content(), /AED|د\.إ|199/);
  });
  await stage("product creation with USED condition", async () => {
    const row = await createProduct(seller, { title: "P4 Used Gadget", price: "79", condition: "used", shipping: "not_available" });
    usedSlug = row.slug;
    await goto(guest, `/en/products/${usedSlug}`);
    await guest.getByText("Used", { exact: true }).first().waitFor();
    await guest.getByText("Shipping not available", { exact: true }).waitFor();
    await heading(guest, "P4 Used Gadget");
    await guest.goto(new URL("/en/products", base).href, { waitUntil: "networkidle" });
    const grid = guest.locator(".product-card").filter({ hasText: "P4 Used Gadget" }).first();
    await grid.getByText("Used", { exact: true }).waitFor();
    await grid.getByText("Shipping not available", { exact: true }).waitFor();
  });
  await stage("product update and validation", async () => {
    await goto(seller, "/en/dashboard/products");
    await openRow(seller, "P4 New Gadget", "Edit", /\/dashboard\/products\/[0-9a-f-]{36}$/);
    await field(seller, "condition").selectOption("used");
    await field(seller, "shipping").selectOption("not_available");
    // Native number-input validation would block this client-side; strip it to prove the server rejects bad money.
    await seller.evaluate(() => { const i = document.querySelector('input[name="price"]'); i.removeAttribute("min"); i.value = "-5"; });
    await button(seller, "Save changes").click();
    await alertWith(seller, "Enter a valid non-negative price.");
    await seller.evaluate(() => {
      const s = document.querySelector('select[name="condition"]');
      const o = document.createElement("option"); o.value = "bogus"; o.textContent = "bogus"; s.appendChild(o); s.value = "bogus";
    });
    await field(seller, "price").fill("189");
    await button(seller, "Save changes").click();
    await alertWith(seller, "Choose an available option.");
    await field(seller, "condition").selectOption("used");
    await field(seller, "price").fill("189");
    await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
    const [db] = await q("select price, condition, shipping from products where id = $1", [newId]);
    assert.deepEqual(db, { price: 18900, condition: "used", shipping: "not_available" });
    // restore fixture state for later filter tests
    await goto(seller, "/en/dashboard/products");
    await openRow(seller, "P4 New Gadget", "Edit", /\/dashboard\/products\/[0-9a-f-]{36}$/);
    await field(seller, "condition").selectOption("new");
    await field(seller, "shipping").selectOption("available");
    await field(seller, "price").fill("199");
    await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
  });
  await stage("condition and shipping filters", async () => {
    await goto(guest, "/en/products?condition=used");
    assert.equal(await guest.locator(".product-card").count(), 1);
    await guest.locator(".product-card").filter({ hasText: "P4 Used Gadget" }).waitFor();
    await goto(guest, "/en/products?condition=new");
    await guest.locator(".product-card").filter({ hasText: "P4 New Gadget" }).waitFor();
    await goto(guest, "/en/products?shipping=available");
    assert.equal(await guest.locator(".product-card").count(), 1);
    await goto(guest, "/en/products?shipping=not_available");
    await guest.locator(".product-card").filter({ hasText: "P4 Used Gadget" }).waitFor();
    await goto(guest, "/en/products?condition=new&shipping=available");
    assert.equal(await guest.locator(".product-card").count(), 1);
    await goto(guest, "/en/products?condition=new&shipping=not_available");
    assert.equal(await guest.locator(".product-card").count(), 0);
  });
  await stage("Buy Now with WhatsApp contact", async () => {
    await goto(buyer, `/en/products/${newSlug}`);
    const link = buyer.getByRole("link", { name: /Buy Now/ });
    const href = await link.getAttribute("href");
    assert.match(href, /^https:\/\/wa\.me\/12025550406\?text=/);
    const text = decodeURIComponent(href.split("text=")[1]);
    assert.ok(text.includes("P4 New Gadget") && text.includes("AED 199") && text.includes("New") && text.includes(`/en/products/${newSlug}`));
    await link.click();
    await buyer.waitForTimeout(800);
    const [event] = await q("select kind from listing_events where product_id = $1 and kind = 'whatsapp'", [newId]);
    assert.equal(event?.kind, "whatsapp");
  });
  let phoneHref, silentHref;
  await stage("Buy Now fallback to phone contact", async () => {
    const row = await createProduct(seller2, { title: "P4 Phone Gadget", price: "59", condition: "new", shipping: "not_available" });
    phoneHref = `/en/products/${row.slug}`;
    await goto(buyer, phoneHref);
    const link = buyer.getByRole("link", { name: /Buy Now/ });
    assert.equal(await link.getAttribute("href"), `tel:${P.contact}`);
  });
  await stage("Buy Now when no contact method exists", async () => {
    const row = await createProduct(seller3, { title: "P4 Silent Gadget", price: "29", condition: "used", shipping: "not_available" });
    silentHref = `/en/products/${row.slug}`;
    await goto(buyer, silentHref);
    assert.equal(await buyer.getByRole("link", { name: /Buy Now/ }).count(), 0);
    await buyer.getByText("has not published a contact method", { exact: false }).waitFor();
  });
  await stage("seller cannot buy own product", async () => {
    await goto(seller, `/en/products/${newSlug}`);
    assert.equal(await seller.getByRole("link", { name: /Buy Now/ }).count(), 0);
    await seller.getByText("your own listing", { exact: false }).waitFor();
  });
  let reportId;
  await stage("authenticated user can submit a valid report", async () => {
    await goto(buyer, `/en/products/${newSlug}`);
    await buyer.getByText("Report Product", { exact: true }).click();
    await field(buyer, "reason").selectOption("fraud");
    await field(buyer, "details").fill("Phase 4 test report: price looks inconsistent.");
    await button(buyer, "Send report").click();
    await statusWith(buyer, "Report received.");
    const [row] = await q("select id, reason, details, status, user_id, product_id from reports where product_id = $1", [newId]);
    assert.equal(row.reason, "fraud"); assert.equal(row.status, "new");
    reportId = row.id;
    const [audit] = await q("select action from audit_log where action = 'report.submitted' and target like $1", [`${reportId}%`]);
    assert.equal(audit?.action, "report.submitted");
  });
  await stage("duplicate active reports are rejected", async () => {
    await goto(buyer, `/en/products/${newSlug}`);
    await buyer.getByText("Report Product", { exact: true }).click();
    await field(buyer, "reason").selectOption("misleading");
    await button(buyer, "Send report").click();
    await alertWith(buyer, "already have an open report");
    const [n] = await q("select count(*)::int as n from reports where product_id = $1 and status in ('new','under_review')", [newId]);
    assert.equal(n.n, 1);
  });
  await stage("anonymous reports are rejected", async () => {
    await goto(guest, `/en/products/${newSlug}`);
    await guest.getByText("Report Product", { exact: true }).click();
    await guest.getByText("Sign in to report this listing.", { exact: false }).waitFor();
    assert.equal(await guest.locator('select[name="reason"]').count(), 0);
  });
  await stage("users cannot report their own products", async () => {
    await goto(seller, `/en/products/${newSlug}`);
    await seller.getByText("Report Product", { exact: true }).click();
    await field(seller, "reason").selectOption("other");
    await button(seller, "Send report").click();
    await alertWith(seller, "cannot report your own listing");
  });
  await stage("invalid report reasons are rejected", async () => {
    await goto(buyer, phoneHref);
    await buyer.getByText("Report Product", { exact: true }).click();
    await buyer.evaluate(() => {
      const s = document.querySelector('select[name="reason"]');
      const o = document.createElement("option"); o.value = "bogus"; o.textContent = "bogus"; s.appendChild(o); s.value = "bogus";
    });
    await button(buyer, "Send report").click();
    await alertWith(buyer, "Choose an available option.");
  });
  await stage("report moderation permissions", async () => {
    await goto(seller, "/en/dashboard/reports");
    await heading(seller, "We couldn’t find that page");
    await goto(buyer, "/en/dashboard/reports");
    await heading(buyer, "We couldn’t find that page");
  });
  await stage("sellers cannot access Super Admin reports", async () => {
    // Dashboard routes render the not-found UI (HTTP 200 soft-404 under the catch-all shell, as documented in Phase 1).
    // What matters: no report data, notes or reviewer info may leak to a non-admin.
    const probe = await seller.context().request.get(new URL("/en/dashboard/reports", base).href);
    const body = await probe.text();
    assert.match(body, /couldn’t find that page/);
    assert.ok(!body.includes("P4 New Gadget") && !body.includes("admin_notes") && !body.includes("Internal moderation notes"));
  });
  await stage("moderation workflow is audited and never auto-suspends", async () => {
    await goto(admin, "/en/dashboard/reports?status=new");
    console.log("DIAG url:", admin.url());
    console.log("DIAG db reports:", JSON.stringify(await q("select reason, status, left(product_title,20) as t from reports")));
    console.log("DIAG filter value:", await admin.locator('.table-filters select[name="status"]').inputValue());
    await admin.getByText("Phase 4 test report", { exact: false }).waitFor();
    const row = admin.getByRole("row").filter({ hasText: "P4 New Gadget" }).first();
    await row.locator('select[name="status"]').selectOption("under_review");
    await row.locator('[name="adminNotes"]').fill("Phase 4: checking with the seller.");
    await row.getByRole("button", { name: "Update" }).click();
    await admin.waitForTimeout(2500);
    console.log("DIAG rows matching:", await admin.getByRole("row").filter({ hasText: "P4 New Gadget" }).count());
    console.log("DIAG all rows:", await admin.getByRole("row").count(), "empty:", await admin.getByText("No reports to review").count());
    console.log("DIAG main text:", JSON.stringify((await admin.locator(".dash-body").textContent()).slice(0, 600)));
    console.log("DIAG buttons in row:", JSON.stringify(await row.getByRole("button").allTextContents()));
    console.log("DIAG button types:", JSON.stringify(await row.getByRole("button").evaluateAll(els => els.map(e => e.getAttribute("type")))));
    console.log("DIAG after under_review submit:", JSON.stringify(await admin.locator(".form-message").allTextContents()));
    await statusWith(admin, "Changes saved.");
    let [r] = await q("select status, admin_notes, reviewed_by from reports where id = $1", [reportId]);
    assert.equal(r.status, "under_review");
    const [before] = await q("select status from products where id = $1", [newId]);
    assert.equal(before.status, "active", "single report must not auto-suspend");
    await goto(admin, "/en/dashboard/reports");
    const row2 = admin.getByRole("row").filter({ hasText: "P4 New Gadget" }).first();
    await row2.locator('select[name="status"]').selectOption("resolved");
    await row2.getByRole("button", { name: "Update" }).click();
    await statusWith(admin, "Changes saved.");
    [r] = await q("select status, reviewed_at is not null as reviewed from reports where id = $1", [reportId]);
    assert.equal(r.status, "resolved"); assert.equal(r.reviewed, true);
    const acts = await q("select action from audit_log where target like $1 order by created_at", [`${reportId}%`]);
    assert.deepEqual(acts.map(a => a.action), ["report.submitted", "report.under_review", "report.resolved"]);
    const [note] = await q("select message from notifications where user_id = (select id from users where phone = $1) order by created_at desc limit 1", [P.buyer]);
    assert.match(note.message, /was resolved/);
  });
  await stage("admin can hide a reported product through existing moderation", async () => {
    await goto(admin, "/en/dashboard/products");
    await openRow(admin, "P4 New Gadget", "Edit", /\/dashboard\/products\/[0-9a-f-]{36}$/);
    await field(admin, "status").selectOption("hidden");
    await goAfter(admin, "/en/dashboard/products", () => button(admin, "Save changes").click());
    assert.equal((await guest.request.get(new URL(`/en/products/${newSlug}`, base).href)).status(), 404);
  });
  await stage("existing product data remains intact after migration", async () => {
    const rows = await q("select title, price, condition, shipping, status from products order by title");
    const byTitle = Object.fromEntries(rows.map(r => [r.title, r]));
    assert.equal(byTitle["P4 New Gadget"].price, 19900);
    assert.equal(byTitle["P4 Used Gadget"].price, 7900);
    assert.equal(byTitle["P4 Used Gadget"].condition, "used");
    assert.equal(byTitle["P4 Phone Gadget"].shipping, "not_available");
    assert.equal(rows.length, 4);
  });
} catch (error) {
  console.error(`Phase 4 suite failed during: ${step}`);
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close(); await sql.end();
}
