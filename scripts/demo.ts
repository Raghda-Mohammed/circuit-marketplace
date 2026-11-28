import "dotenv/config";
import { randomBytes } from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { db, pool } from "../src/db";
import { businesses, categories, images, plans, products, promotions, settings, users } from "../src/db/schema";
import { categoryDefaults } from "../src/modules/categories/domain/category-defaults";
import { planRows } from "../src/modules/payments/domain/plan-defaults";

const fixtures = [
  { name: "The Hi-Fi Room", nameAr: "غرفة هاي فاي", slug: "the-hi-fi-room", city: "Dubai", cityAr: "دبي", description: "A small Dubai studio for thoughtful audio gear, from travel headphones to nearfield monitors.", descriptionAr: "متجر في دبي يختار معدات صوتية بعناية، من سماعات السفر إلى مكبرات الاستوديو.", verified: true },
  { name: "Pixel House", nameAr: "بيكسل هاوس", slug: "pixel-house", city: "Abu Dhabi", cityAr: "أبو ظبي", description: "Independent screen and home cinema specialists. We focus on simple, well-matched viewing setups.", descriptionAr: "متخصصون مستقلون في الشاشات والسينما المنزلية وتجهيزات المشاهدة المتناسقة.", verified: true },
  { name: "Byte & Co.", nameAr: "بايت وشركاه", slug: "byte-and-co", city: "Dubai", cityAr: "دبي", description: "Computers, components and desktop essentials sourced for makers and independent professionals.", descriptionAr: "حواسيب ومكوّنات وإكسسوارات مكتبية للمبدعين وأصحاب الأعمال المستقلة.", verified: true },
  { name: "Orbit Electronics", nameAr: "أوربت للإلكترونيات", slug: "orbit-electronics", city: "Sharjah", cityAr: "الشارقة", description: "Satellite reception, replacement parts and the practical pieces that keep your setup going.", descriptionAr: "أجهزة استقبال وقطع غيار ومستلزمات عملية تحافظ على كفاءة أجهزتك.", verified: false },
];
const listings = [
  { slug: "sony-wh-1000xm5", title: "Sony WH-1000XM5", titleAr: "سماعات سوني WH-1000XM5", category: 1, shop: 0, price: 109900, photo: "headphones", extra: "hero-audio", desc: "Graphite wireless over-ear headphones with adaptive noise cancellation and a comfortable, lightweight headband. Includes USB-C cable and travel case.", ar: "سماعات لاسلكية بلون فحمي مع إلغاء ضجيج تكيّفي وطوق خفيف. تتضمن كابل USB-C وحافظة سفر.", specs: "Adaptive active noise cancellation\nUp to 30 hours with ANC\nBluetooth 5.2 and multipoint\nColor: Black", specsAr: "إلغاء ضجيج نشط تكيّفي\nحتى ٣٠ ساعة مع إلغاء الضجيج\nبلوتوث 5.2 متعدد الأجهزة\nاللون: أسود", promotion: "sponsored" },
  { slug: "sony-bravia-55", title: "Sony BRAVIA 55″ 4K TV", titleAr: "تلفزيون سوني برافيا ٤ كي ٥٥ بوصة", category: 2, shop: 1, price: 259900, photo: "television", extra: "hero-visual", desc: "A 55-inch BRAVIA smart television with 4K resolution, HDR and a slim frame. Suitable for a compact home cinema or a bright family room.", ar: "تلفزيون برافيا ذكي بحجم ٥٥ بوصة بدقة ٤ كي وتقنية HDR وإطار نحيف. مناسب للسينما المنزلية.", specs: "55-inch display\n3840 × 2160 UHD\nGoogle TV\nHDMI eARC", specsAr: "شاشة ٥٥ بوصة\nدقة ٣٨٤٠ × ٢١٦٠\nنظام Google TV\nتقنية HDMI eARC", promotion: "sponsored" },
  { slug: "jbl-flip-6", ships: true, title: "JBL Flip 6 Portable Speaker", titleAr: "سماعة جي بي إل فليب ٦", category: 1, shop: 0, price: 44900, priceOffer: 34900, photo: "speaker", desc: "A compact travel speaker with separate woofer and tweeter. The woven shell is dust and water resistant and easy to carry by its loop.", ar: "مكبر صوت صغير للسفر بمكبرات منفصلة للترددات المنخفضة والعالية. هيكل منسوج مقاوم للغبار والماء.", specs: "IP67 dust and water resistance\nUp to 12 hours playback\nBluetooth audio\nUSB-C charging", specsAr: "مقاومة الغبار والماء IP67\nتشغيل حتى ١٢ ساعة\nصوت بلوتوث\nشحن USB-C", promotion: "offer" },
  { slug: "macbook-air-m2", title: "Apple MacBook Air M2", titleAr: "آبل ماك بوك إير M2", category: 3, shop: 2, price: 339900, priceOffer: 299900, photo: "laptop", extra: "hero-compute", desc: "Lightweight 13-inch MacBook Air in Silver. A tidy open-box unit, fully checked with its original charger.", ar: "ماك بوك إير فضي خفيف بشاشة ١٣ بوصة. جهاز بعلبة مفتوحة تم فحصه بالكامل مع الشاحن الأصلي.", specs: "Apple M2 processor\n8 GB unified memory\n256 GB SSD\n13.6-inch Liquid Retina display", specsAr: "معالج Apple M2\nذاكرة موحّدة ٨ جيجابايت\nتخزين SSD بسعة ٢٥٦ جيجابايت\nشاشة Liquid Retina", promotion: "offer", condition: "like_new" },
  { slug: "starsat-sr-2000hd", title: "StarSat SR-2000HD Receiver", titleAr: "ريسيفر ستار سات SR-2000HD", category: 0, shop: 3, price: 22900, photo: "receiver", desc: "Compact Full HD satellite receiver with an external remote and straightforward channel setup.", ar: "جهاز استقبال فضائي صغير بدقة عالية كاملة مع جهاز تحكّم وإعداد سهل للقنوات.", specs: "DVB-S2 tuner\n1080p output\nHDMI and USB ports", specsAr: "موالف DVB-S2\nخرج 1080p\nمنافذ HDMI وUSB" },
  { slug: "compact-mechanical-keyboard", ships: true, title: "Keychron K2 Wireless Keyboard", titleAr: "لوحة مفاتيح كِيكرون K2", category: 3, shop: 2, price: 31900, photo: "keyboard", desc: "A compact 75% mechanical keyboard for a quiet desktop setup, with tactile switches and a useful row of function keys.", ar: "لوحة مفاتيح ميكانيكية مدمجة بنسبة ٧٥٪ لمكتب هادئ مع مفاتيح لمسية وصف وظائف كامل.", specs: "75% layout\nBrown tactile switches\nUSB-C and Bluetooth", specsAr: "تخطيط ٧٥٪\nمفاتيح بنية لمسية\nاتصال USB-C وبلوتوث" },
  { slug: "samsung-980-pro-ssd", title: "Samsung 980 PRO 1 TB SSD", titleAr: "قرص سامسونج 980 PRO بسعة ١ تيرابايت", category: 4, shop: 3, price: 30900, photo: "ssd", desc: "PCIe 4.0 NVMe drive for a fast desktop upgrade. Confirm your motherboard accepts M.2 2280 before purchasing.", ar: "قرص PCIe 4.0 NVMe لترقية الحاسوب. تحقّق من توافق اللوحة الأم مع M.2 2280 قبل الشراء.", specs: "1 TB capacity\nM.2 2280\nPCIe 4.0 ×4", specsAr: "سعة ١ تيرابايت\nM.2 2280\nواجهة PCIe 4.0 ×4", stock: "limited" },
  { slug: "reference-desktop-monitors", title: "Reference Desktop Monitors", titleAr: "مكبرات صوت مكتبية مرجعية", category: 1, shop: 0, price: 65900, photo: "monitors", desc: "A pair of compact active monitors for short-distance listening. One powered speaker, one passive speaker and a linking cable included.", ar: "زوج من سماعات المراقبة المدمجة للاستماع من مسافة قصيرة. تتضمن سماعة مفعّلة وأخرى سلبية وكابل ربط.", specs: "Pair of 4-inch drivers\nRCA stereo input\nMatte graphite finish", specsAr: "زوج مكبرات ٤ بوصات\nمدخل RCA استيريو\nتشطيب فحمي مطفأ" },
] as const;

async function main() {
  const mode = process.argv[2];
  if (!["seed", "remove"].includes(mode)) throw new Error("Specify seed or remove explicitly.");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(6714630)`);
    if (mode === "remove") {
      const removed = await tx.delete(businesses).where(eq(businesses.demo, true)).returning({ owner: businesses.ownerId });
      if (removed.length) await tx.delete(users).where(inArray(users.id, removed.map(x => x.owner)));
      console.log(`Removed ${removed.length} demo storefront(s).`);
      return;
    }
    if (process.env.ALLOW_DEMO_SEED !== "1") throw new Error("Refusing to import demo records: set ALLOW_DEMO_SEED=1 only on a disposable preview database. Never seed a buyer installation.");
    const [installed] = await tx.select().from(settings).limit(1);
    if (installed?.installedAt) throw new Error("Demo import is only available before owner installation. Use an independent preview database.");
    const [realUser] = await tx.select({ id: users.id }).from(users).innerJoin(businesses, eq(businesses.ownerId, users.id)).where(eq(businesses.demo, false)).limit(1);
    const [anyUser] = await tx.select({ id: users.id }).from(users).limit(1);
    if (realUser || anyUser) throw new Error("This database already holds accounts. Demo records may only be imported into an empty preview database.");
    if ((await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.demo, true)).limit(1)).length) return console.log("The demo catalog is already present.");
    await tx.insert(categories).values(categoryDefaults).onConflictDoNothing();
    await tx.insert(plans).values(planRows("AED")).onConflictDoNothing();
    const groups = await tx.select().from(categories);
    const stores = [];
    for (const [i, entry] of fixtures.entries()) {
      const [owner] = await tx.insert(users).values({ name: `${entry.name} (demo)`, phone: `+1202555010${i + 1}`, passwordHash: `disabled:${randomBytes(32).toString("hex")}`, role: "seller", enabled: false }).returning({ id: users.id });
      const [store] = await tx.insert(businesses).values({ ...entry, ownerId: owner.id, demo: true }).returning({ id: businesses.id });
      stores.push(store.id);
    }
    const now = Date.now(), startsAt = new Date(now - 86_400_000), endsAt = new Date("2030-01-01T00:00:00Z");
    for (const [i, item] of listings.entries()) {
      const businessId = stores[item.shop];
      const shipping = ("ships" in item && item.ships ? "available" : "not_available") as "available" | "not_available";
      const [listing] = await tx.insert(products).values({ businessId, categoryId: groups.find(g => g.slug === categoryDefaults[item.category].slug)!.id, title: item.title, titleAr: item.titleAr, slug: item.slug,
        shipping,
        code: `P-${item.slug.replace(/[^a-z\d]/gi, "").slice(0, 8).toUpperCase()}`,
        price: item.price, description: item.desc, descriptionAr: item.ar, specs: item.specs, specsAr: item.specsAr, status: "active", condition: "condition" in item ? item.condition : "new", stock: "stock" in item ? item.stock : "in_stock", createdAt: new Date(now - i * 4 * 3_600_000) }).returning({ id: products.id });
      await tx.insert(images).values({ productId: listing.id, asset: `/images/${item.photo}.webp`, position: 0 });
      if ("extra" in item) await tx.insert(images).values({ productId: listing.id, asset: `/images/${item.extra}.svg`, position: 1 });
      if ("promotion" in item) await tx.insert(promotions).values({ businessId, productId: listing.id, kind: item.promotion, status: "approved", title: item.title, titleAr: item.titleAr,
        startsAt, endsAt, offerPrice: "priceOffer" in item ? item.priceOffer : null });
    }
    console.log(`Imported ${listings.length} demo listings, ${stores.length} storefronts; no login credentials or payments created.\nThis database can no longer be installed for a buyer until demo.ts remove is run.`);
  });
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }).finally(() => pool.end());
