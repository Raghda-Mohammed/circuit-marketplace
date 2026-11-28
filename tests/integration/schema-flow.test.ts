import { beforeAll, describe, expect, it } from "vitest";
import { bootTestDb } from "./helpers";

beforeAll(bootTestDb);

async function schema() {
  return import("@/db/schema");
}
async function database() {
  return import("@/db");
}

async function makeUser(suffix: string) {
  const { users } = await schema();
  const { db } = await database();
  const [row] = await db
    .insert(users)
    .values({
      name: "Test User",
      phone: `+2010000${suffix}`,
      whatsapp: `+2010000${suffix}`,
      termsAcceptedAt: new Date(),
      passwordHash: "x",
      role: "customer",
    })
    .returning();
  return row;
}

async function makeStore(ownerId: string, slug: string) {
  const { businesses } = await schema();
  const { db } = await database();
  const [row] = await db
    .insert(businesses)
    .values({ ownerId, slug, name: "Test Store", whatsapp: "+201000000000" })
    .returning();
  return row;
}

async function makeCategory(slug: string) {
  const { categories } = await schema();
  const { db } = await database();
  const [row] = await db
    .insert(categories)
    .values({ slug, name: slug, nameAr: slug })
    .returning();
  return row;
}

describe("schema and migration invariants (integration)", () => {
  it("stores the buyer WhatsApp and terms acceptance on the account", async () => {
    const user = await makeUser("0001");
    expect(user.whatsapp).toBe("+20100000001");
    expect(user.termsAcceptedAt).toBeTruthy();
  });

  it("enforces unique product codes", async () => {
    const { products } = await schema();
    const { db } = await database();
    const owner = await makeUser("0002");
    const store = await makeStore(owner.id, "codes-store");
    const category = await makeCategory("codes-cat");
    const base = {
      businessId: store.id,
      categoryId: category.id,
      title: "Listing",
      description: "A valid description",
      price: 100,
      code: "P-TESTCODE",
    };
    await db.insert(products).values({ ...base, slug: "listing-one" });
    await expect(
      db.insert(products).values({ ...base, slug: "listing-two" }),
    ).rejects.toThrow();
  });

  it("rejects a discount that is not below the original price", async () => {
    const { products } = await schema();
    const { db } = await database();
    const owner = await makeUser("0003");
    const store = await makeStore(owner.id, "discount-store");
    const category = await makeCategory("discount-cat");
    await expect(
      db.insert(products).values({
        businessId: store.id,
        categoryId: category.id,
        slug: "bad-discount",
        title: "Bad discount",
        description: "A valid description",
        price: 100,
        oldPrice: 100,
        code: "P-BAD",
      }),
    ).rejects.toThrow();
    const [ok] = await db
      .insert(products)
      .values({
        businessId: store.id,
        categoryId: category.id,
        slug: "good-discount",
        title: "Good discount",
        description: "A valid description",
        price: 100,
        oldPrice: 150,
        code: "P-GOOD",
      })
      .returning();
    expect(ok.oldPrice).toBe(150);
  });

  it("keeps plan image limits at free=1 and paid=3 via the defaults", async () => {
    const { plans } = await schema();
    const { db } = await database();
    const { planRows } = await import("@/modules/payments/domain/plan-defaults");
    await db.insert(plans).values(planRows("EGP")).onConflictDoNothing();
    const rows = await db.select().from(plans);
    expect(rows.find((p) => p.key === "free")?.imageLimit).toBe(1);
    for (const p of rows.filter((p) => p.key !== "free"))
      expect(p.imageLimit).toBe(3);
    await expect(
      db.insert(plans).values({
        key: "broken",
        name: "Broken",
        nameAr: "Broken",
        productLimit: 5,
        imageLimit: 0,
      }),
    ).rejects.toThrow();
  });

  it("stores purchase requests and cascades them with the product", async () => {
    const { products, purchaseRequests } = await schema();
    const { db } = await database();
    const { eq } = await import("drizzle-orm");
    const seller = await makeUser("0004");
    const buyer = await makeUser("0005");
    const store = await makeStore(seller.id, "requests-store");
    const category = await makeCategory("requests-cat");
    const [product] = await db
      .insert(products)
      .values({
        businessId: store.id,
        categoryId: category.id,
        slug: "requested-listing",
        title: "Requested",
        description: "A valid description",
        price: 500,
        code: "P-REQ",
        status: "active",
      })
      .returning();
    const [request] = await db
      .insert(purchaseRequests)
      .values({
        productId: product.id,
        businessId: store.id,
        buyerId: buyer.id,
        sellerId: seller.id,
      })
      .returning();
    expect(request.status).toBe("new");
    await expect(
      db.insert(purchaseRequests).values({
        productId: product.id,
        businessId: store.id,
        buyerId: buyer.id,
        sellerId: seller.id,
        status: "bogus",
      }),
    ).rejects.toThrow();
    await db.delete(products).where(eq(products.id, product.id));
    const left = await db
      .select()
      .from(purchaseRequests)
      .where(eq(purchaseRequests.id, request.id));
    expect(left.length).toBe(0);
  });

  it("requires exactly one image source per hero slide", async () => {
    const { heroSlides } = await schema();
    const { db } = await database();
    await expect(
      db.insert(heroSlides).values({ title: "No image" }),
    ).rejects.toThrow();
    const [slide] = await db
      .insert(heroSlides)
      .values({ title: "Static slide", asset: "/images/hero-audio.svg" })
      .returning();
    expect(slide.enabled).toBe(true);
  });
});
