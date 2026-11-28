import { describe, expect, it } from "vitest";
import { stockLabel, cleanSlug, money } from "@/lib/market";
import { planDefaults } from "@/modules/payments/domain/plan-defaults";
import { RESET_LINK_MINUTES, safeNext } from "@/modules/auth/domain/auth-rules";
import { slideLink } from "@/modules/hero/validation/hero-intents";
import { favoriteInput } from "@/modules/products/validation/favorite";
import { PURCHASE_STATUSES } from "@/modules/orders/validation/purchase-intents";

describe("catalog wording (unit)", () => {
  it("uses the spec out-of-stock label", () => {
    expect(stockLabel.out_of_stock[1]).toBe("تم نفاذ الكمية");
  });
  it("keeps every stock state bilingual", () => {
    for (const pair of Object.values(stockLabel)) {
      expect(pair[0].length).toBeGreaterThan(0);
      expect(pair[1].length).toBeGreaterThan(0);
    }
  });
});

describe("plan defaults (unit)", () => {
  it("gives the free plan 1 image and paid plans 3", () => {
    const free = planDefaults.find((p) => p.key === "free")!;
    expect(free.imageLimit).toBe(1);
    for (const p of planDefaults.filter((p) => p.key !== "free"))
      expect(p.imageLimit).toBe(3);
  });
  it("matches the spec tiers 3/30/100/150 products", () => {
    expect(planDefaults.map((p) => p.productLimit)).toEqual([3, 30, 100, 150]);
  });
});

describe("auth rules (unit)", () => {
  it("accepts only locale-rooted next paths", () => {
    expect(safeNext("/ar/dashboard")).toBe("/ar/dashboard");
    expect(safeNext("/en/products")).toBe("/en/products");
    expect(safeNext("https://evil.example")).toBe("");
    expect(safeNext("/ar/auth/sign-in")).toBe("");
    expect(safeNext("//ar")).toBe("");
  });
  it("keeps the reset-link window stable", () => {
    expect(RESET_LINK_MINUTES).toBe(60);
  });
});

describe("hero slide links (unit)", () => {
  it("allows internal links only", () => {
    expect(slideLink.test("/products")).toBe(true);
    expect(slideLink.test("/products?category=tvs")).toBe(true);
    expect(slideLink.test("https://evil.example")).toBe(false);
    expect(slideLink.test("javascript:alert(1)")).toBe(false);
    expect(slideLink.test("")).toBe(false);
  });
});

describe("boundary schemas (unit)", () => {
  it("validates favorite toggles", () => {
    expect(
      favoriteInput.safeParse({
        id: "11111111-1111-4111-8111-111111111111",
        saved: true,
      }).success,
    ).toBe(true);
    expect(favoriteInput.safeParse({ id: "nope", saved: true }).success).toBe(false);
  });
  it("keeps purchase request statuses ordered", () => {
    expect(PURCHASE_STATUSES).toEqual(["new", "contacted", "closed"]);
  });
});

describe("slugs and money (unit)", () => {
  it("builds url-safe slugs", () => {
    expect(cleanSlug("Sony WH-1000XM5")).toBe("sony-wh-1000xm5");
  });
  it("formats zero-decimal currencies", () => {
    expect(money(109900, "AED", "en")).toContain("1,099");
  });
});
