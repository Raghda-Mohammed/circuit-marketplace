import { sql } from "drizzle-orm";
import { boolean, check, customType, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const stamp = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });
const bytes = customType<{ data: Buffer }>({ dataType: () => "bytea" });
export const roles = pgEnum("role", ["admin", "seller", "customer"]);
export const storeStates = pgEnum("store_state", [
  "active",
  "suspended",
  "pending",
]);
export const listingStates = pgEnum("listing_state", [
  "draft",
  "active",
  "hidden",
]);
export const conditions = pgEnum("item_condition", [
  "new",
  "like_new",
  "used",
  "refurbished",
]);
export const stockStates = pgEnum("stock_state", [
  "in_stock",
  "limited",
  "out_of_stock",
]);
export const paymentStates = pgEnum("payment_state", [
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "refunded",
]);
export const promoKinds = pgEnum("promo_kind", [
  "sponsored",
  "banner",
  "offer",
]);
export const promoStates = pgEnum("promo_state", [
  "pending",
  "approved",
  "rejected",
  "cancelled",
]);
export const eventKinds = pgEnum("event_kind", ["view", "phone", "whatsapp"]);
export const reportReasons = pgEnum("report_reason", [
  "counterfeit",
  "fraud",
  "misleading",
  "image_mismatch",
  "not_owned",
  "other",
]);
export const reportReviewStates = pgEnum("report_review_state", [
  "new",
  "under_review",
  "resolved",
  "rejected",
]);
export const shippingAvailability = pgEnum("shipping_availability", [
  "available",
  "not_available",
]);

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  phone: text().notNull().unique(),
  whatsapp: text().notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: roles().notNull().default("customer"),
  enabled: boolean().notNull().default(true),
  createdAt: stamp("created_at").notNull().defaultNow(),
  phoneVerifiedAt: stamp("phone_verified_at"),
  termsAcceptedAt: stamp("terms_accepted_at"),
  passwordChangedAt: stamp("password_changed_at"),
  // TOTP secrets are AES-256-GCM encrypted with APP_SECRET_KEY; never stored in plain text.
  totpSecret: text("totp_secret"),
  totpPending: text("totp_pending"),
  totpLastStep: integer("totp_last_step"),
  mfaEnabledAt: stamp("mfa_enabled_at"),
});

export const sessions = pgTable(
  "sessions",
  {
    digest: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: stamp("expires_at").notNull(),
    createdAt: stamp("created_at").notNull().defaultNow(),
    lastSeenAt: stamp("last_seen_at").notNull().defaultNow(),
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    userAgent: text("user_agent").notNull().default(""),
    ip: text().notNull().default(""),
  },
  (t) => [
    index("sessions_user_idx").on(t.userId),
    index("sessions_expiry_idx").on(t.expiresAt),
  ],
);

export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: stamp("used_at"),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("recovery_codes_user_idx").on(t.userId),
    uniqueIndex("recovery_codes_hash_unique").on(t.userId, t.codeHash),
  ],
);

export const knownDevices = pgTable(
  "known_devices",
  {
    digest: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: stamp("created_at").notNull().defaultNow(),
    lastUsedAt: stamp("last_used_at").notNull().defaultNow(),
  },
  (t) => [index("known_devices_user_idx").on(t.userId)],
);

export const verificationCodes = pgTable(
  "verification_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    purpose: text().notNull(),
    phone: text().notNull(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    provider: text().notNull(),
    codeHash: text("code_hash"),
    attempts: integer().notNull().default(0),
    expiresAt: stamp("expires_at").notNull(),
    consumedAt: stamp("consumed_at"),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "verification_purpose_valid",
      sql`${t.purpose} in ('phone_verify', 'password_reset')`,
    ),
    index("verification_lookup_idx").on(t.phone, t.purpose, t.createdAt),
  ],
);

export const passwordResets = pgTable(
  "password_resets",
  {
    digest: text().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: stamp("expires_at").notNull(),
    usedAt: stamp("used_at"),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId)],
);

export const media = pgTable("media", {
  id: uuid().primaryKey().defaultRandom(),
  data: bytes().notNull(),
  byteSize: integer("byte_size").notNull(),
  createdAt: stamp("created_at").notNull().defaultNow(),
});

export const settings = pgTable(
  "settings",
  {
    id: integer().primaryKey().default(1),
    installationId: uuid("installation_id").notNull().defaultRandom(),
    installedAt: stamp("installed_at"),
    brand: text().notNull().default("Circuit"),
    brandAr: text("brand_ar").notNull().default("سيركت"),
    domain: text().notNull().default(""),
    defaultLocale: text("default_locale").notNull().default("en"),
    currency: text().notNull().default("AED"),
    logoId: uuid("logo_id").references(() => media.id, {
      onDelete: "set null",
    }),
    forest: text().notNull().default("#263B32"),
    coral: text().notNull().default("#D66A43"),
    olive: text().notNull().default("#C2C75B"),
    ivory: text().notNull().default("#F8F5ED"),
    parchment: text().notNull().default("#E9E2D2"),
    graphite: text().notNull().default("#292B28"),
    email: text().notNull().default(""),
    phone: text().notNull().default(""),
    whatsapp: text().notNull().default(""),
    paymentInstructions: text("payment_instructions").notNull().default(""),
    paymentInstructionsAr: text("payment_instructions_ar")
      .notNull()
      .default(""),
    terms: text().notNull().default(""),
    termsAr: text("terms_ar").notNull().default(""),
    privacy: text().notNull().default(""),
    privacyAr: text("privacy_ar").notNull().default(""),
    sponsoredFee: integer("sponsored_fee").notNull().default(7900),
    bannerFee: integer("banner_fee").notNull().default(14900),
    offerFee: integer("offer_fee").notNull().default(0),
    bannerSlots: integer("banner_slots").notNull().default(4),
    storeApproval: boolean("store_approval").notNull().default(true),
    phoneVerification: text("phone_verification").notNull().default("off"),
    dailyStoreLimit: integer("daily_store_limit").notNull().default(50),
    storeMediaQuotaMb: integer("store_media_quota_mb").notNull().default(100),
  },
  (t) => [
    check("settings_single_installation", sql`${t.id} = 1`),
    check(
      "settings_fees_nonnegative",
      sql`${t.sponsoredFee} >= 0 AND ${t.bannerFee} >= 0 AND ${t.offerFee} >= 0`,
    ),
    check(
      "settings_banner_slots_range",
      sql`${t.bannerSlots} BETWEEN 1 AND 12`,
    ),
    check(
      "settings_phone_verification_valid",
      sql`${t.phoneVerification} in ('off', 'required')`,
    ),
    check(
      "settings_daily_store_limit_range",
      sql`${t.dailyStoreLimit} BETWEEN 1 AND 10000`,
    ),
    check(
      "settings_media_quota_range",
      sql`${t.storeMediaQuotaMb} BETWEEN 1 AND 5000`,
    ),
  ],
);

export const brands = pgTable(
  "brands",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    nameAr: text("name_ar").notNull(),
    enabled: boolean().notNull().default(true),
  },
  (t) => [index("brands_enabled_idx").on(t.enabled, t.name)],
);

export const categories = pgTable("categories", {
  id: uuid().primaryKey().defaultRandom(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  nameAr: text("name_ar").notNull(),
  icon: text().notNull().default("chip"),
  position: integer().notNull().default(0),
  enabled: boolean().notNull().default(true),
});

export const plans = pgTable(
  "plans",
  {
    id: uuid().primaryKey().defaultRandom(),
    key: text().notNull().unique(),
    name: text().notNull(),
    nameAr: text("name_ar").notNull(),
    price: integer().notNull().default(0),
    durationDays: integer("duration_days").notNull().default(30),
    productLimit: integer("product_limit").notNull(),
    imageLimit: integer("image_limit").notNull().default(1),
    enabled: boolean().notNull().default(true),
    position: integer().notNull().default(0),
  },
  (t) => [
    check(
      "plans_values_valid",
      sql`${t.price} >= 0 AND ${t.durationDays} > 0 AND ${t.productLimit} >= 0 AND ${t.imageLimit} >= 1 AND (${t.key} != 'free' OR (${t.price} = 0 AND ${t.enabled}))`,
    ),
  ],
);

export const businesses = pgTable(
  "businesses",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .unique()
      .references(() => users.id),
    slug: text().notNull().unique(),
    name: text().notNull(),
    nameAr: text("name_ar").notNull().default(""),
    description: text().notNull().default(""),
    descriptionAr: text("description_ar").notNull().default(""),
    city: text().notNull().default(""),
    cityAr: text("city_ar").notNull().default(""),
    phone: text().notNull().default(""),
    whatsapp: text().notNull().default(""),
    logoId: uuid("logo_id").references(() => media.id, {
      onDelete: "set null",
    }),
    status: storeStates().notNull().default("active"),
    verified: boolean().notNull().default(false),
    demo: boolean().notNull().default(false),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("businesses_state_idx").on(t.status, t.createdAt)],
);

export const subscriptions = pgTable(
  "subscriptions",
  {
    businessId: uuid("business_id")
      .primaryKey()
      .references(() => businesses.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    expiresAt: stamp("expires_at").notNull(),
    productLimit: integer("product_limit").notNull(),
    startedAt: stamp("started_at").notNull().defaultNow(),
  },
  (t) => [index("subscriptions_plan_idx").on(t.planId)],
);

export const products = pgTable(
  "products",
  {
    id: uuid().primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id),
    brandId: uuid("brand_id").references(() => brands.id, {
      onDelete: "set null",
    }),
    slug: text().notNull().unique(),
    code: text().notNull(),
    title: text().notNull(),
    titleAr: text("title_ar").notNull().default(""),
    description: text().notNull(),
    descriptionAr: text("description_ar").notNull().default(""),
    specs: text().notNull().default(""),
    specsAr: text("specs_ar").notNull().default(""),
    price: integer().notNull(),
    oldPrice: integer("old_price"),
    condition: conditions().notNull().default("new"),
    stock: stockStates().notNull().default("in_stock"),
    shipping: shippingAvailability().notNull().default("not_available"),
    status: listingStates().notNull().default("draft"),
    createdAt: stamp("created_at").notNull().defaultNow(),
    updatedAt: stamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("products_price_nonnegative", sql`${t.price} >= 0`),
    check("products_discount_valid", sql`${t.oldPrice} is null OR ${t.oldPrice} > ${t.price}`),
    uniqueIndex("products_code_unique").on(t.code),
    index("products_catalog_idx").on(t.status, t.categoryId, t.createdAt),
    index("products_store_idx").on(t.businessId, t.status, t.createdAt),
    index("products_brand_idx").on(t.brandId),
  ],
);

export const images = pgTable(
  "product_images",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id").references(() => media.id, {
      onDelete: "cascade",
    }),
    asset: text(),
    position: integer().notNull().default(0),
  },
  (t) => [
    check(
      "images_one_source",
      sql`(${t.mediaId} is null) <> (${t.asset} is null)`,
    ),
    index("images_product_idx").on(t.productId, t.position),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.productId] }),
    index("favorites_product_idx").on(t.productId),
  ],
);

export const promotions = pgTable(
  "promotions",
  {
    id: uuid().primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "cascade",
    }),
    kind: promoKinds().notNull(),
    title: text().notNull(),
    titleAr: text("title_ar").notNull().default(""),
    offerPrice: integer("offer_price"),
    mediaId: uuid("media_id").references(() => media.id, {
      onDelete: "set null",
    }),
    startsAt: stamp("starts_at").notNull(),
    endsAt: stamp("ends_at").notNull(),
    fee: integer().notNull().default(0),
    status: promoStates().notNull().default("pending"),
    rejectionReason: text("rejection_reason").notNull().default(""),
    rejectionReasonEn: text("rejection_reason_en").notNull().default(""),
    paid: boolean().notNull().default(false),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "promotions_values_valid",
      sql`${t.endsAt} > ${t.startsAt} AND ${t.fee} >= 0 AND (${t.offerPrice} IS NULL OR ${t.offerPrice} >= 0)`,
    ),
    index("promotions_live_idx").on(t.kind, t.status, t.startsAt, t.endsAt),
    index("promotions_product_idx").on(t.productId),
    index("promotions_business_idx").on(t.businessId),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid().primaryKey().defaultRandom(),
    businessId: uuid("business_id").references(() => businesses.id, {
      onDelete: "set null",
    }),
    businessName: text("business_name").notNull(),
    planId: uuid("plan_id").references(() => plans.id, {
      onDelete: "set null",
    }),
    promotionId: uuid("promotion_id").references(() => promotions.id, {
      onDelete: "set null",
    }),
    kind: text().notNull(),
    label: text().notNull(),
    amount: integer().notNull(),
    currency: text().notNull(),
    durationDays: integer("duration_days"),
    productLimit: integer("product_limit"),
    reference: text().notNull(),
    status: paymentStates().notNull().default("pending"),
    note: text().notNull().default(""),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: stamp("reviewed_at"),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("payments_amount_nonnegative", sql`${t.amount} >= 0`),
    index("payments_business_idx").on(t.businessId, t.createdAt),
    uniqueIndex("payments_pending_plan_once")
      .on(t.businessId)
      .where(sql`${t.status} = 'pending' AND ${t.kind} = 'subscription'`),
    uniqueIndex("payments_pending_promotion_once")
      .on(t.promotionId)
      .where(sql`${t.status} = 'pending' AND ${t.promotionId} IS NOT NULL`),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    productTitle: text("product_title").notNull(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reason: reportReasons().notNull().default("other"),
    details: text().notNull().default(""),
    status: reportReviewStates().notNull().default("new"),
    adminNotes: text("admin_notes").notNull().default(""),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: stamp("reviewed_at"),
    createdAt: stamp("created_at").notNull().defaultNow(),
    updatedAt: stamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("reports_state_idx").on(t.status, t.createdAt),
    index("reports_product_idx").on(t.productId, t.createdAt),
    uniqueIndex("reports_one_active_per_user")
      .on(t.productId, t.userId)
      .where(
        sql`${t.status} IN ('new', 'under_review') AND ${t.productId} IS NOT NULL AND ${t.userId} IS NOT NULL`,
      ),
  ],
);

export const events = pgTable(
  "listing_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    kind: eventKinds().notNull(),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("listing_events_activity_idx").on(t.productId, t.createdAt),
    index("listing_events_date_idx").on(t.createdAt),
  ],
);

export const heroSlides = pgTable(
  "hero_slides",
  {
    id: uuid().primaryKey().defaultRandom(),
    mediaId: uuid("media_id").references(() => media.id, {
      onDelete: "cascade",
    }),
    asset: text(),
    title: text().notNull().default(""),
    titleAr: text("title_ar").notNull().default(""),
    subtitle: text().notNull().default(""),
    subtitleAr: text("subtitle_ar").notNull().default(""),
    link: text().notNull().default(""),
    position: integer().notNull().default(0),
    enabled: boolean().notNull().default(true),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "hero_slides_one_source",
      sql`(${t.mediaId} is null) <> (${t.asset} is null)`,
    ),
    index("hero_slides_order_idx").on(t.enabled, t.position),
  ],
);

export const purchaseRequests = pgTable(
  "purchase_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    buyerId: uuid("buyer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    note: text().notNull().default(""),
    status: text().notNull().default("new"),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "purchase_requests_status_valid",
      sql`${t.status} in ('new', 'contacted', 'closed')`,
    ),
    index("purchase_requests_buyer_idx").on(t.buyerId, t.createdAt),
    index("purchase_requests_seller_idx").on(t.sellerId, t.createdAt),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    message: text().notNull(),
    messageAr: text("message_ar").notNull(),
    read: boolean().notNull().default(false),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)],
);

export const audit = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text().notNull(),
    target: text().notNull().default(""),
    ip: text().notNull().default(""),
    createdAt: stamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("audit_log_time_idx").on(t.createdAt),
    index("audit_log_action_idx").on(t.action, t.createdAt),
  ],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text().primaryKey(),
    hits: integer().notNull().default(1),
    resetsAt: stamp("resets_at").notNull(),
  },
  (t) => [index("rate_expiry_idx").on(t.resetsAt)],
);
