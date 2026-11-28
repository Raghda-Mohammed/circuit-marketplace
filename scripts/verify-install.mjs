import assert from "node:assert/strict";
import { createRequire } from "node:module";

/**
 * Installation-state checks against a running, NOT-yet-installed instance.
 *   MODE=occupied  → the database already contains rows; setup must refuse with the "already contains data" message.
 *   MODE=locked    → the server runs without SETUP_TOKEN; the setup page must show the locked notice and no form.
 *   MODE=bad-token → SETUP_TOKEN is set but the submitted token is wrong; setup must refuse.
 */
const base = process.env.TEST_BASE_URL, mode = process.env.MODE;
if (!base || !["occupied", "locked", "bad-token"].includes(mode)) throw new Error("Set TEST_BASE_URL and MODE=occupied|locked|bad-token.");
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(10000);
  await page.goto(new URL("/en/setup", base).href, { waitUntil: "networkidle" });
  const field = (name) => page.locator(`:is(input,select)[name="${name}"]`).first();
  if (mode === "locked") {
    await page.getByText("Owner setup is locked.", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Install marketplace" }).count(), 0);
  } else {
    await field("token").fill(mode === "bad-token" ? "definitely-not-the-configured-token-value" : process.env.SETUP_TOKEN);
    await field("brand").fill("Should Not Install");
    await field("name").fill("Intruder Owner");
    await field("phone").fill("+12025550199");
    await field("password").fill("ThisPasswordIsLongEnough1!");
    await page.getByRole("button", { name: "Install marketplace" }).click();
    await page.getByRole("alert").filter({ hasText: mode === "occupied" ? "already contains data" : "Invalid installation token" }).waitFor();
    assert.equal(page.url().endsWith("/en/setup"), true);
  }
  console.log(`✓ verify-install ${mode}`);
} finally {
  await browser.close();
}
