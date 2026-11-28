import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHmac, randomBytes } from "node:crypto";

const base = process.env.TEST_BASE_URL;
const token = process.env.SETUP_TOKEN;
const currency = process.env.SMOKE_CURRENCY || "AED";
if (!base || !token || process.env.ALLOW_DESTRUCTIVE_SMOKE !== "1") {
  throw new Error("Point TEST_BASE_URL at an unclaimed test database, provide SETUP_TOKEN, and explicitly set ALLOW_DESTRUCTIVE_SMOKE=1.");
}
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true });
const photo = fileURLToPath(new URL("../public/images/headphones.webp", import.meta.url));
const password = randomBytes(15).toString("hex");
const samples = {
  admin: "+12025550191", seller: "+12025550192", other: "+12025550193", buyer: "+12025550194",
  contact: "+12025550195", offerPrice: "79", title: "Workshop Reference Headphones",
};
const cspViolations = [];
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(secret, step) {
  let bits = 0, value = 0; const bytes = [];
  for (const ch of secret) { value = (value << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const mac = createHmac("sha1", Buffer.from(bytes)).update(msg).digest(), o = mac[19] & 15;
  return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, "0");
}
async function enrollMfa(page) {
  await button(page, "Generate setup key").click();
  const secret = (await page.locator(".mfa-secret").textContent()).replace(/\s/g, "");
  await field(page, "code").fill(totp(secret, Math.floor(Date.now() / 30000)));
  await button(page, "Confirm and continue").click();
  return secret;
}
async function approveStore(page, name) {
  await goto(page, "/en/dashboard/businesses");
  await openRow(page, name, "Edit", /\/dashboard\/businesses\/[0-9a-f-]{36}$/);
  await field(page, "status").selectOption("active");
  await goAfter(page, "/en/dashboard/businesses", () => button(page, "Save changes").click());
}
let step = "initialization";
async function stage(label, fn) { step = label; const result = await fn(); console.log(`✓ ${label}`); return result; }
const goto = (page, path) => page.goto(new URL(path, base).href, { waitUntil: "networkidle" });
const heading = (page, name) => page.getByRole("heading", { name, exact: true }).waitFor();
const button = (page, name) => page.getByRole("button", { name, exact: true });
const field = (page, name) => page.locator(`:is(input,select,textarea)[name="${name}"]:not([type=hidden])`).first();
const alertWith = (page, text) => page.getByRole("alert").filter({ hasText: text }).waitFor();
const saved = (page) => page.getByRole("status").filter({ hasText: "Changes saved." }).waitFor();
async function goAfter(page, expectedPath, action) {
  await Promise.all([page.waitForURL(url => url.pathname === expectedPath), action()]);
}
/** Click a row link and wait for the resulting navigation so later actions never race the route change. */
async function openRow(page, rowText, linkName, pattern) {
  await Promise.all([page.waitForURL(pattern), page.getByRole("row").filter({ hasText: rowText }).getByRole("link", { name: linkName }).click()]);
}
async function newPage() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  page.setDefaultTimeout(11000);
  page.on("dialog", d => d.accept());
  page.on("console", message => { const text = message.text(); if (/Content Security Policy|Refused to/i.test(text)) cspViolations.push(`${page.url()} → ${text}`); });
  return page;
}
async function register(page, name, phone, business) {
  await goto(page, business ? "/en/auth/sell" : "/en/auth/register");
  await field(page, "name").fill(name);
  await field(page, "phone").fill(phone);
  await field(page, "password").fill(password);
  if (business) await field(page, "businessName").fill(business);
  await goAfter(page, business ? "/en/dashboard" : "/en", () => button(page, business ? "Create storefront" : "Create account").click());
}
async function productForm(page, title) {
  await goto(page, "/en/dashboard/products/new");
  await field(page, "title").fill(title);
  await field(page, "titleAr").fill("سماعات اختبار");
  await field(page, "categoryId").selectOption({ label: "Speakers & Subwoofers" });
  await field(page, "price").fill("129");
  await field(page, "description").fill("A detailed description of this pair of headphones and its accessories.");
  await field(page, "specs").fill("USB-C charging\nGraphite black trim");
  await field(page, "photos").setInputFiles(photo);
  await field(page, "status").selectOption("active");
}
async function editHref(page, title) {
  await goto(page, "/en/dashboard/products");
  return page.getByRole("row").filter({ hasText: title }).getByRole("link", { name: "Edit" }).getAttribute("href");
}
async function editListing(page, path, status) {
  await goto(page, path);
  await field(page, "status").selectOption(status);
  await goAfter(page, "/en/dashboard/products", () => button(page, "Save changes").click());
}
async function approveTransfer(page, label) {
  await goto(page, "/en/dashboard/payments?status=pending");
  await openRow(page, label, "Review", /\/dashboard\/payments\/[0-9a-f-]{36}$/);
  await button(page, "Confirm approval").click();
  await page.locator(".dash-heading .status-pill").getByText("Approved", { exact: true }).waitFor();
}
async function openPlacement(page, label) {
  await goto(page, "/en/dashboard/promotions");
  await openRow(page, label, "Manage", /\/dashboard\/promotions\/[0-9a-f-]{36}$/);
}
async function setPlacement(page, label, status) {
  await openPlacement(page, label);
  await field(page, "status").selectOption(status);
  await button(page, "Set status").click();
}
async function approvePlacement(page, label) {
  await setPlacement(page, label, "approved");
  await saved(page);
}
async function bannerRequest(page, title, reference) {
  await goto(page, "/en/dashboard/promotions/new");
  await field(page, "title").fill(title);
  await field(page, "kind").selectOption("banner");
  await field(page, "photo").setInputFiles(photo);
  await field(page, "reference").fill(reference);
  await button(page, "Submit promotion").click();
}
async function setBannerSlots(page, slots) {
  await goto(page, "/en/dashboard/settings");
  await field(page, "bannerSlots").fill(String(slots));
  await button(page, "Save changes").click();
  await saved(page);
}
try {
  const [admin, seller, other, buyer, guest] = await Promise.all(Array.from({ length: 5 }, newPage));
  await stage("Health, pre-install gating, and security headers", async () => {
    const response = await guest.request.get(new URL("/api/health", base).href);
    assert.equal((await response.json()).ok, true);
    const home = await goto(guest, "/en");
    const headers = home.headers();
    assert.match(headers["content-security-policy"] ?? "", /script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/, "nonce-based CSP missing");
    assert.match(headers["content-security-policy"] ?? "", /frame-ancestors 'none'/);
    assert.equal(headers["x-frame-options"], "DENY");
    assert.equal(headers["x-content-type-options"], "nosniff");
    await guest.getByRole("button", { name: "Next slide" }).click();
    await guest.getByRole("heading", { name: /Bigger picture/ }).waitFor();
    await goto(guest, "/en/auth/register");
    await heading(guest, "This marketplace is not installed yet");
    await goto(guest, "/en/dashboard");
    await guest.waitForURL(/auth\/sign-in/);
    await heading(guest, "This marketplace is not installed yet");
  });
  await stage(`One-time owner setup in ${currency} with currency-correct defaults`, async () => {
    await goto(admin, "/en/setup");
    await field(admin, "token").fill(token);
    await field(admin, "brand").fill("Bench Circuit");
    await field(admin, "brandAr").fill("سوق الاختبار");
    await field(admin, "currency").selectOption(currency);
    await field(admin, "name").fill("Market Owner");
    await field(admin, "phone").fill(samples.admin);
    await field(admin, "password").fill(password);
    await goAfter(admin, "/en/auth/mfa", () => button(admin, "Install marketplace").click());
    await goto(admin, "/en/dashboard");
    await admin.waitForURL(/\/en\/auth\/mfa/);
    await Promise.all([admin.waitForURL(url => url.pathname === "/en/dashboard"), enrollMfa(admin)]);
    await heading(admin, "Marketplace overview");
    if (process.env.SMOKE_SCREENSHOT_DIR) await admin.screenshot({ path: `${process.env.SMOKE_SCREENSHOT_DIR}/admin-overview.png` });
    await goto(guest, "/en/setup");
    await guest.getByText("The marketplace has already been installed.", { exact: false }).waitFor();
    await goto(guest, "/en/auth/reset");
    await guest.getByText("Self-service password reset is not available", { exact: false }).waitFor();
    await goto(guest, "/en/plans");
    const starter = guest.locator(".plan-card").filter({ has: guest.getByRole("heading", { name: "Starter", exact: true }) });
    await starter.getByText(`${currency} 49`, { exact: true }).waitFor();
    const professional = guest.locator(".plan-card").filter({ has: guest.getByRole("heading", { name: "Professional", exact: true }) });
    await professional.getByText(`${currency} 199`, { exact: true }).waitFor();
    await goto(admin, "/en/dashboard/settings");
    assert.equal(await field(admin, "sponsoredFee").inputValue(), "79");
    assert.equal(await field(admin, "bannerFee").inputValue(), "149");
    await field(admin, "paymentInstructions").fill("Isolated test instructions. Do not actually send funds.");
    await field(admin, "paymentInstructionsAr").fill("تعليمات للاختبار فقط. لا ترسل أموالاً.");
    await button(admin, "Save changes").click();
    await saved(admin);
  });
  let listingPath, editPath, media;
  await stage("Seller registration, storefront contact, listing upload and publication", async () => {
    await register(seller, "Taylor Shopkeeper", samples.seller, "Test Signal Electronics");
    await heading(seller, "Storefront overview");
    await seller.getByText("Your storefront is under review", { exact: false }).waitFor();
    await approveStore(admin, "Test Signal Electronics");
    await goto(seller, "/en/dashboard");
    assert.equal(await seller.getByText("Your storefront is under review", { exact: false }).count(), 0);
    if (process.env.SMOKE_SCREENSHOT_DIR) await seller.screenshot({ path: `${process.env.SMOKE_SCREENSHOT_DIR}/seller-overview.png` });
    await goto(seller, "/en/dashboard/store");
    await field(seller, "phone").fill(samples.contact);
    await field(seller, "whatsapp").fill(samples.contact);
    await field(seller, "city").fill("Dubai");
    await button(seller, "Save changes").click();
    await saved(seller);
    await productForm(seller, samples.title);
    await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
    const row = seller.getByRole("row").filter({ hasText: samples.title });
    listingPath = await row.getByRole("link", { name: "View" }).getAttribute("href");
    editPath = await row.getByRole("link", { name: "Edit" }).getAttribute("href");
    await goto(guest, listingPath);
    await heading(guest, samples.title);
    media = await guest.locator(".gallery-main img").getAttribute("src");
    const imageResponse = await guest.request.get(new URL(media, base).href);
    assert.equal(imageResponse.status(), 200);
    assert.equal(imageResponse.headers()["content-type"], "image/webp");
    assert.equal(await guest.getByRole("link", { name: "Call seller" }).getAttribute("href"), `tel:${samples.contact}`);
    await guest.getByRole("link", { name: "WhatsApp seller" }).waitFor();
  });
  await stage("Seller isolation and private draft image enforcement", async () => {
    await register(other, "Second Test Seller", samples.other, "Other Independent Store");
    await goto(other, editPath);
    await heading(other, "We couldn’t find that page");
    await goto(other, "/en/dashboard/settings");
    await heading(other, "We couldn’t find that page");
    await editListing(seller, editPath, "draft");
    await goto(guest, listingPath);
    await heading(guest, "We couldn’t find that page");
    assert.equal((await guest.request.get(new URL(media, base).href)).status(), 404);
    assert.equal((await other.request.get(new URL(media, base).href)).status(), 404);
    assert.equal((await seller.request.get(new URL(media, base).href)).status(), 200);
    await editListing(seller, editPath, "active");
  });
  await stage("Bilingual filtered browsing, durable favorites and report review", async () => {
    await goto(guest, "/en/products?q=Workshop&category=speakers-subwoofers");
    await heading(guest, "Speakers & Subwoofers");
    assert.equal(await guest.locator(".product-card").count(), 1);
    await guest.getByRole("link", { name: "العربية" }).click();
    assert.equal(await guest.locator("html").getAttribute("dir"), "rtl");
    await heading(guest, "السماعات ومضخّمات الصوت");
    await register(buyer, "First Test Buyer", samples.buyer);
    await goto(buyer, listingPath);
    await button(buyer, "Save to favorites").click();
    await button(buyer, "Remove from favorites").waitFor();
    await goto(buyer, "/en/favorites");
    await buyer.locator(".product-card").getByRole("heading", { name: samples.title }).waitFor();
    await goto(buyer, listingPath);
    await buyer.getByText("Report Product", { exact: true }).click();
    await field(buyer, "reason").selectOption("misleading");
    await field(buyer, "details").fill("Please review the specification text in this test listing.");
    await button(buyer, "Send report").click();
    await buyer.getByText("Report received.", { exact: false }).waitFor();
    await goto(admin, "/en/dashboard/reports");
    await admin.getByText("Please review the specification text in this test listing.").waitFor();
    await admin.getByText("Misleading price or description", { exact: false }).first().waitFor();
    await admin.locator('.dash-table select[name="status"]').selectOption("resolved");
    await button(admin, "Update").click();
    await heading(admin, "No reports to review");
  });
  await stage("Free-plan publishing limit and manual upgrade approval", async () => {
    for (const title of ["Workbench Speakers", "Portable Studio Monitor"]) {
      await productForm(seller, title);
      await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
    }
    await productForm(seller, "Fourth Listing at Free Limit");
    await button(seller, "Save changes").click();
    await alertWith(seller, "Your plan allows 3 active listings");
    await goto(seller, "/en/dashboard/billing");
    const starter = seller.locator(".plan-card").filter({ has: seller.getByRole("heading", { name: "Starter", exact: true }) });
    await starter.getByText(`${currency} 49`, { exact: true }).waitFor();
    await starter.locator('input[name="reference"]').fill("SMOKE-TEST-OFFLINE-001");
    await goAfter(seller, "/en/dashboard/payments", () => starter.getByRole("button", { name: "Submit for review" }).click());
    await approveTransfer(admin, "Starter");
    await goto(seller, "/en/dashboard/billing");
    await seller.getByText("3 active listings of 30 allowed", { exact: true }).waitFor();
    await productForm(seller, "Fourth Listing on Starter");
    await goAfter(seller, "/en/dashboard/products", () => button(seller, "Save changes").click());
  });
  await stage("Offer and paid banner workflow with separate approvals", async () => {
    await goto(seller, "/en/dashboard/promotions/new");
    await field(seller, "title").fill("Workshop Offer");
    await field(seller, "productId").selectOption({ label: samples.title });
    await field(seller, "offerPrice").fill(samples.offerPrice);
    await goAfter(seller, "/en/dashboard/promotions", () => button(seller, "Submit promotion").click());
    await approvePlacement(admin, "Workshop Offer");
    await goto(guest, "/en/offers");
    await guest.locator(".product-card").filter({ hasText: samples.title }).getByText(`${currency} 79`, { exact: true }).waitFor();
    await bannerRequest(seller, "Workshop Banner Placement", "SMOKE-TEST-OFFLINE-002");
    await seller.waitForURL(url => url.pathname === "/en/dashboard/promotions");
    await approveTransfer(admin, "Workshop Banner Placement");
    await approvePlacement(admin, "Workshop Banner Placement");
    await goto(guest, "/en");
    const banner = guest.getByRole("link", { name: /Workshop Banner Placement/ });
    await banner.waitFor();
    assert.ok((await banner.getAttribute("href")).startsWith("/en/stores/"));
  });
  await stage("Paid-ad delivery: banner inventory, hidden listings, cancellation and refund records", async () => {
    await setBannerSlots(admin, 1);
    await bannerRequest(seller, "Second Banner Placement", "SMOKE-TEST-OFFLINE-003");
    await alertWith(seller, "homepage banner slot");
    await setBannerSlots(admin, 2);
    await bannerRequest(seller, "Second Banner Placement", "SMOKE-TEST-OFFLINE-003");
    await seller.waitForURL(url => url.pathname === "/en/dashboard/promotions");
    await approveTransfer(admin, "Second Banner Placement");
    await setBannerSlots(admin, 1);
    await setPlacement(admin, "Second Banner Placement", "approved");
    await alertWith(admin, "homepage banner slot");
    await setBannerSlots(admin, 2);
    await approvePlacement(admin, "Second Banner Placement");
    await goto(guest, "/en");
    assert.equal(await guest.locator(".promotion-banner").count(), 2);
    await openPlacement(seller, "Second Banner Placement");
    assert.equal(await seller.getByRole("button", { name: "Delete promotion" }).count(), 0, "paid placements must not be deletable");
    await button(seller, "Cancel promotion").click();
    await seller.locator(".dash-heading .status-pill").getByText("Cancelled", { exact: true }).waitFor();
    await seller.getByText("The approved payment remains on record", { exact: false }).waitFor();
    assert.equal(await seller.getByRole("button", { name: "Cancel promotion" }).count(), 0);
    await goto(guest, "/en");
    assert.equal(await guest.locator(".promotion-banner").count(), 1);
    await goto(admin, "/en/dashboard/payments?status=approved");
    await openRow(admin, "Second Banner Placement", "Details", /\/dashboard\/payments\/[0-9a-f-]{36}$/);
    await field(admin, "note").fill("Refunded by bank transfer REF-REFUND-01");
    await button(admin, "Mark as refunded").click();
    await admin.locator(".dash-heading .status-pill").getByText("Refunded", { exact: true }).waitFor();
    await goto(seller, "/en/dashboard/notifications");
    await seller.getByText(/A refund was recorded for Second Banner Placement/).waitFor();
    await goto(seller, "/en/dashboard/promotions/new");
    await field(seller, "title").fill("Sponsored Workbench");
    await field(seller, "kind").selectOption("sponsored");
    await field(seller, "productId").selectOption({ label: "Workbench Speakers" });
    await field(seller, "reference").fill("SMOKE-TEST-OFFLINE-004");
    await goAfter(seller, "/en/dashboard/promotions", () => button(seller, "Submit promotion").click());
    await approveTransfer(admin, "Sponsored Workbench");
    const workbenchEdit = await editHref(seller, "Workbench Speakers");
    await editListing(seller, workbenchEdit, "draft");
    await setPlacement(admin, "Sponsored Workbench", "approved");
    await alertWith(admin, "Only a published listing that buyers can currently see may be promoted");
    await editListing(seller, workbenchEdit, "active");
    await approvePlacement(admin, "Sponsored Workbench");
    await goto(guest, "/en/products");
    await guest.locator(".product-card").filter({ hasText: "Workbench Speakers" }).getByText("Sponsored", { exact: true }).waitFor();
  });
  await stage("Analytics, notification acknowledgement and password sign-in", async () => {
    await goto(seller, "/en/dashboard/analytics");
    await heading(seller, "Performance analytics");
    await seller.locator(".dash-table").getByText(samples.title).waitFor();
    await goto(seller, "/en/dashboard/notifications");
    await seller.getByText(/Your payment request for Starter was approved/).waitFor();
    await button(seller, "Mark all as read").click();
    await button(seller, "Mark all as read").waitFor({ state: "hidden" });
    await goAfter(seller, "/en", () => button(seller, "Sign out").click());
    await goto(seller, "/en/auth/sign-in");
    await field(seller, "phone").fill(samples.seller);
    await field(seller, "password").fill(password);
    await goAfter(seller, "/en/dashboard", () => button(seller, "Sign in").click());
    await heading(seller, "Storefront overview");
  });
  await stage("Admin category CRUD and return to Free after a subscription ends", async () => {
    await goto(admin, "/en/dashboard/categories/new");
    await field(admin, "name").fill("Test Measurement Tools");
    await field(admin, "nameAr").fill("أدوات قياس تجريبية");
    await goAfter(admin, "/en/dashboard/categories", () => button(admin, "Save changes").click());
    await openRow(admin, "Test Measurement Tools", "Edit", /\/dashboard\/categories\/[0-9a-f-]{36}$/);
    await field(admin, "name").fill("Updated Measurement Tools");
    await goAfter(admin, "/en/dashboard/categories", () => button(admin, "Save changes").click());
    await openRow(admin, "Updated Measurement Tools", "Edit", /\/dashboard\/categories\/[0-9a-f-]{36}$/);
    await goAfter(admin, "/en/dashboard/categories", () => button(admin, "Delete").click());
    assert.equal(await admin.getByText("Updated Measurement Tools", { exact: true }).count(), 0);
    await goto(admin, "/en/dashboard/businesses");
    await openRow(admin, "Test Signal Electronics", "Edit", /\/dashboard\/businesses\/[0-9a-f-]{36}$/);
    await button(admin, "End subscription").click();
    await button(admin, "End subscription").waitFor({ state: "hidden" });
    await goto(seller, "/en/dashboard/billing");
    await seller.getByText("4 active listings of 3 allowed", { exact: true }).waitFor();
    await goto(seller, "/en/dashboard/products");
    const oldest = seller.getByRole("row").filter({ hasText: samples.title });
    await oldest.getByText("Not public: over plan limit or store unavailable", { exact: true }).waitFor();
    assert.equal(await oldest.getByRole("link", { name: "View" }).count(), 0, "dashboard must not link to a hidden listing");
    await goto(guest, "/en/products");
    assert.equal(await guest.locator(".product-card").count(), 3);
    assert.equal((await guest.request.get(new URL(listingPath, base).href)).status(), 404, "over-limit listing must return 404 to the public");
    await goto(guest, listingPath);
    await heading(guest, "We couldn’t find that page");
    await goto(seller, "/en/dashboard/products");
    await openRow(seller, "Fourth Listing on Starter", "Edit", /\/dashboard\/products\/[0-9a-f-]{36}$/);
    await goAfter(seller, "/en/dashboard/products", () => button(seller, "Delete").click());
    const restored = await guest.request.get(new URL(listingPath, base).href);
    assert.equal(restored.status(), 200, "listing must be public again once within the Free limit");
    assert.match(await restored.text(), new RegExp(`<h1>${samples.title}</h1>`));
    await goto(guest, listingPath);
    await heading(guest, samples.title);
    await goto(seller, "/en/dashboard/products");
    await seller.getByRole("row").filter({ hasText: samples.title }).getByRole("link", { name: "View" }).waitFor();
  });
  await stage("No Content-Security-Policy violations were logged by the browser", async () => {
    assert.deepEqual(cspViolations, []);
  });
} catch (error) {
  console.error(`Smoke test failed during: ${step}`);
  console.error(error);
  if (cspViolations.length) console.error("CSP violations:", cspViolations);
  process.exitCode = 1;
} finally {
  await browser.close();
}
