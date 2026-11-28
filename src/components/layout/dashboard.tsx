import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { and, count, desc, eq, gte, sql, isNull } from "drizzle-orm";
import { Activity, BadgeCheck, Bell, ChartNoAxesColumn, ClipboardList, CreditCard, Eye, Flag, Globe2, Heart, LayoutDashboard, Layers3, LogOut, Megaphone, Package, ReceiptText, Settings2, Store, Tag, UserRound, UsersRound, Wallet } from "lucide-react";
import { db } from "@/db";
import { businesses, events, favorites, notifications, payments, products, recoveryCodes, reports, users } from "@/db/schema";
import { getMfaChallenge, getSession, listSessions } from "@/modules/auth/infrastructure/session";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { ActionForm } from "@/components/ui/action-form";
import { type MarketPage } from "@/components/shared/market-page";
import { DirectionArrow } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/feedback";
import { Wordmark } from "@/components/layout/site-chrome";
import { AuditDash } from "@/modules/settings/presentation/audit-dash";
import { BrandsDash } from "@/modules/brands/presentation/brands-dash";
import { CategoriesDash } from "@/modules/categories/presentation/categories-dash";
import { PlansDash } from "@/modules/payments/presentation/plans-dash";
import { ReportsDash } from "@/modules/reports/presentation/reports-dash";
import { SettingsDash } from "@/modules/settings/presentation/settings-dash";
import { UsersDash } from "@/modules/users/presentation/users-dash";
import { BillingDash } from "@/modules/payments/presentation/billing-dash";
import { PaymentsDash } from "@/modules/payments/presentation/payments-dash";
import { PromotionsDash } from "@/modules/promotions/presentation/promotions-dash";
import { ProductsDash } from "@/modules/products/presentation/products-dash";
import { HeroDash } from "@/modules/hero/presentation/hero-dash";
import { RequestsDash } from "@/modules/orders/presentation/requests-dash";
import { StoreDash } from "@/modules/stores/presentation/store-dash";
import { bounds, DASH_SIZE, DashHead, DashPages, dashUrl, Input, NewLink, Panel, Save, Table, type Dash } from "@/components/ui/dashboard";
import { currentPlan } from "@/modules/payments/infrastructure/plan.repository";
import { publicVisibility } from "@/modules/products/infrastructure/visibility";
import { dateText, labelOf, localized, rootPath, statesLabel, tr } from "@/lib/market";

// switch (section)
const adminNav = [
  ["users", "Users", "المستخدمون", UsersRound],
  ["businesses", "Businesses", "المتاجر", Store],
  ["products", "Products", "المنتجات", Package],
  ["categories", "Categories", "التصنيفات", Layers3],
  ["brands", "Brands", "العلامات التجارية", Tag],
  ["plans", "Plans", "الباقات", CreditCard],
  ["payments", "Payments", "المدفوعات", ReceiptText],
  ["promotions", "Promotions", "الترويج", Megaphone],
  ["reports", "Reports", "البلاغات", Flag],
  ["requests", "Purchase requests", "طلبات الشراء", ClipboardList],
  ["hero", "Hero slider", "سلايدر الرئيسية", Layers3],
  ["analytics", "Analytics", "التحليلات", ChartNoAxesColumn],
  ["settings", "Settings", "الإعدادات", Settings2],
  ["audit", "Audit log", "سجل التدقيق", ClipboardList],
] as const;
const sellerNav = [
  ["store", "My storefront", "متجري", Store],
  ["products", "Products", "المنتجات", Package],
  ["promotions", "Promotions", "الترويج", Megaphone],
  ["billing", "Subscription", "الاشتراك", Wallet],
  ["payments", "Payments", "المدفوعات", ReceiptText],
  ["requests", "Purchase requests", "طلبات الشراء", ClipboardList],
  ["analytics", "Analytics", "التحليلات", ChartNoAxesColumn],
] as const;
const common = [
  ["requests", "Purchase requests", "طلبات الشراء", ClipboardList],
  ["notifications", "Notifications", "الإشعارات", Bell],
  ["account", "My account", "حسابي", UserRound],
] as const;
type Shop = typeof businesses.$inferSelect;

export async function Dashboard({
  locale,
  brand,
  actor,
  rest,
  params,
  current,
}: MarketPage & { rest: string[]; params: URLSearchParams; current: string }) {
  if (!brand.installedAt) redirect(rootPath(locale, "/auth/sign-in"));
  if (!actor)
    redirect(
      `${rootPath(locale, (await getMfaChallenge()) ? "/auth/mfa" : "/auth/sign-in")}?next=${encodeURIComponent(rootPath(locale, current))}`,
    );
  const [section = "", id] = rest,
    admin = actor.role === "admin";
  const nav = [
    ["", "Overview", "نظرة عامة", LayoutDashboard] as const,
    ...(admin ? adminNav : actor.role === "seller" ? sellerNav : []),
    ...common,
  ];
  const canContainRecord = [
    "users",
    "businesses",
    "products",
    "categories",
    "brands",
    "plans",
    "promotions",
    "payments",
  ].includes(section);
  if (
    rest.length > 2 ||
    !nav.some((x) => x[0] === section) ||
    (id && !canContainRecord)
  )
    notFound();
  const dash = { locale, brand, actor, params },
    t = (a: string, b: string) => tr(locale, a, b);
  const [[unread], shops] = await Promise.all([
    db
      .select({ n: count() })
      .from(notifications)
      .where(
        and(eq(notifications.userId, actor.id), eq(notifications.read, false)),
      ),
    actor.role === "seller"
      ? db
          .select()
          .from(businesses)
          .where(eq(businesses.ownerId, actor.id))
          .limit(1)
      : [],
  ]);
  const store = shops[0] ?? null;
  if (actor.role === "seller" && !store) notFound();
  let main: ReactNode;
  switch (section) {
    case "":
      main = <Overview dash={dash} store={store} />;
      break;
    case "products":
      main = <ProductsDash dash={dash} store={store} id={id} />;
      break;
    case "store":
    case "businesses":
      main = <StoreDash dash={dash} store={store} id={id} />;
      break;
    case "payments":
      main = <PaymentsDash dash={dash} store={store} id={id} />;
      break;
    case "promotions":
      main = <PromotionsDash dash={dash} store={store} id={id} />;
      break;
    case "billing":
      main = <BillingDash dash={dash} store={store!} />;
      break;
    case "analytics":
      main = <Analytics dash={dash} store={store} />;
      break;
    case "users":
      main = <UsersDash dash={dash} id={id} />;
      break;
    case "categories":
      main = <CategoriesDash dash={dash} id={id} />;
      break;
    case "brands":
      main = <BrandsDash dash={dash} id={id} />;
      break;
    case "plans":
      main = <PlansDash dash={dash} id={id} />;
      break;
    case "reports":
      main = <ReportsDash dash={dash} />;
      break;
    case "requests":
      main = <RequestsDash dash={dash} />;
      break;
    case "hero":
      main = <HeroDash dash={dash} />;
      break;
    case "audit":
      main = <AuditDash dash={dash} />;
      break;
    case "settings":
      main = <SettingsDash dash={dash} />;
      break;
    case "notifications":
      main = <Inbox dash={dash} unread={unread.n} />;
      break;
    case "account":
      main = <Account dash={dash} />;
      break;
    default:
      notFound();
  }
  const alt = locale === "ar" ? "en" : "ar";
  return (
    <div className="dash-shell">
      <aside className="dash-side">
        <Wordmark locale={locale} brand={brand} footer />
        <p className="workspace-label">
          <i />
          {admin
            ? t("MARKETPLACE ADMIN", "إدارة السوق")
            : store
              ? t("SELLER WORKSPACE", "مساحة البائع")
              : t("YOUR WORKSPACE", "مساحتك")}
        </p>
        <nav
          className="dash-nav"
          aria-label={t("Dashboard navigation", "التنقّل في لوحة التحكم")}
        >
          {nav.map(([key, en, ar, Icon]) => (
            <Link
              key={key}
              href={dashUrl(locale, key)}
              className={section === key ? "active" : ""}
              aria-current={section === key ? "page" : undefined}
            >
              <Icon size={16} strokeWidth={1.7} />
              {t(en, ar)}
              {key === "notifications" && unread.n > 0 && <i />}
            </Link>
          ))}
          {actor.role === "customer" && (
            <Link href={rootPath(locale, "/favorites")}>
              <Heart size={16} />
              {t("Favorites", "المفضلة")}
            </Link>
          )}
        </nav>
        <div className="dash-side-foot">
          <div>
            <span className="dash-user-dot">
              {actor.name.trim().slice(0, 1).toUpperCase()}
            </span>
            <span>
              <strong>{actor.name}</strong>
              <small>{labelOf(locale, statesLabel, actor.role)}</small>
            </span>
          </div>
          <ActionForm
            locale={locale}
            intent="signout"
            className="inline-action"
          >
            <button type="submit" className="side-signout">
              <LogOut size={15} />
              {t("Sign out", "تسجيل الخروج")}
            </button>
          </ActionForm>
        </div>
      </aside>
      <div className="dash-main">
        <header className="dash-top">
          <span>
            <LayoutDashboard size={16} />
            {admin
              ? t("Administration", "الإدارة")
              : store
                ? localized(locale, store.name, store.nameAr)
                : t("My workspace", "مساحتي")}
          </span>
          <div className="dash-top-tools">
            <Link
              href={rootPath(locale)}
              aria-label={t("View marketplace", "عرض السوق")}
            >
              <span className="visit-label">
                {t("View marketplace", "عرض السوق")}
              </span>
              <DirectionArrow locale={locale} diagonal size={14} />
            </Link>
            <Link
              href={dashUrl(locale, "notifications")}
              className="inbox-link"
              aria-label={t("Notifications", "الإشعارات")}
            >
              <Bell size={16} />
              {unread.n > 0 && <i />}
            </Link>
            <a
              href={`${rootPath(alt, current)}${params.size ? `?${params}` : ""}`}
              lang={alt}
            >
              <Globe2 size={15} />
              {alt === "ar" ? "العربية" : "English"}
            </a>
          </div>
        </header>
        <main className="dash-body" id="main-content">
          {main}
        </main>
      </div>
    </div>
  );
}

const utcStart = (days = 0) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
};
async function dailyViews(store?: Shop | null) {
  const start = utcStart(6),
    date = sql<string>`to_char(${events.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ date, n: count() })
    .from(events)
    .innerJoin(products, eq(events.productId, products.id))
    .where(
      and(
        eq(events.kind, "view"),
        gte(events.createdAt, start),
        store ? eq(products.businessId, store.id) : undefined,
      ),
    )
    .groupBy(date);
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(+start + i * 86_400_000),
      key = day.toISOString().slice(0, 10);
    return { day, n: rows.find((x) => x.date === key)?.n ?? 0 };
  });
}
function ActivityChart({
  dash,
  values,
}: {
  dash: Dash;
  values: Awaited<ReturnType<typeof dailyViews>>;
}) {
  const max = Math.max(1, ...values.map((d) => d.n)),
    format = new Intl.DateTimeFormat(dash.locale === "ar" ? "ar-AE" : "en", {
      weekday: "short",
      timeZone: "UTC",
    });
  return (
    <div
      className="activity-chart"
      aria-label={tr(dash.locale, "Views by day", "المشاهدات اليومية")}
    >
      {values.map(({ day, n }) => (
        <div key={+day}>
          <strong>{n}</strong>
          <span
            aria-hidden="true"
            className={`activity-bar ${n ? "" : "zero"}`}
            style={{ height: Math.max(3, (n / max) * 94) }}
          />
          <span>{format.format(day)}</span>
        </div>
      ))}
    </div>
  );
}
function Stat({
  label,
  icon,
  value,
  hint,
}: {
  label: string;
  icon: ReactNode;
  value: string | number;
  hint?: string;
}) {
  return (
    <article className="dash-stat">
      <div>
        {label}
        {icon}
      </div>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </article>
  );
}
async function Overview({ dash, store }: { dash: Dash; store: Shop | null }) {
  const { locale, actor } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const shortName = actor.name.trim().split(/\s+/)[0];
  if (actor.role === "customer") {
    const [{ n }] = await db
      .select({ n: count() })
      .from(favorites)
      .innerJoin(products, eq(favorites.productId, products.id))
      .where(and(eq(favorites.userId, actor.id), publicVisibility()));
    return (
      <>
        <DashHead
          title={t(`Hello, ${shortName}.`, `مرحباً، ${shortName}.`)}
          note={t(
            "Pick up where you left off in the marketplace.",
            "تابع من حيث توقفت في السوق.",
          )}
        />
        <div className="dash-stats">
          <Stat
            label={t("Saved listings", "الإعلانات المحفوظة")}
            icon={<Heart />}
            value={n}
          />
        </div>
        <Panel title={t("Your marketplace", "سوقك")}>
          <div className="quick-links">
            <Link href={rootPath(locale, "/favorites")}>
              {t("View saved listings", "اعرض الإعلانات المحفوظة")}{" "}
              <DirectionArrow locale={locale} />
            </Link>
            <Link href={rootPath(locale, "/products")}>
              {t("Explore electronics", "استكشف الإلكترونيات")}{" "}
              <DirectionArrow locale={locale} />
            </Link>
            <Link href={rootPath(locale, "/auth/sell")}>
              {t("Open a storefront", "افتح متجراً")}{" "}
              <DirectionArrow locale={locale} />
            </Link>
          </div>
        </Panel>
      </>
    );
  }
  const viewData = await dailyViews(store),
    weekly = viewData.reduce((a, b) => a + b.n, 0);
  if (!store) {
    const [[account], [shops], [live], [pending], [issues]] = await Promise.all(
      [
        db.select({ n: count() }).from(users).where(eq(users.enabled, true)),
        db
          .select({ n: count() })
          .from(businesses)
          .where(eq(businesses.status, "active")),
        db.select({ n: count() }).from(products).where(publicVisibility()),
        db
          .select({ n: count() })
          .from(payments)
          .where(eq(payments.status, "pending")),
        db
          .select({ n: count() })
          .from(reports)
          .where(eq(reports.status, "new")),
      ],
    );
    const [demoStore] = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.demo, true))
      .limit(1);
    const tokenLingers = !!process.env.SETUP_TOKEN;
    return (
      <>
        <DashHead
          title={t("Marketplace overview", "نظرة عامة على السوق")}
          note={t(
            `Welcome back, ${shortName}. Here’s what’s happening in your marketplace.`,
            `مرحباً ${shortName}. إليك ما يحدث في سوقك.`,
          )}
        >
          <NewLink locale={locale} to="businesses/new">
            {t("New business", "متجر جديد")}
          </NewLink>
        </DashHead>
        {tokenLingers && (
          <p className="market-note" role="alert">
            {t(
              "SETUP_TOKEN is still present in the server environment. Installation is complete, so remove it from your hosting secrets and restart the application.",
              "ما يزال SETUP_TOKEN موجوداً في بيئة الخادم. اكتملت التهيئة، لذا أزله من أسرار الاستضافة وأعد تشغيل التطبيق.",
            )}
          </p>
        )}
        {demoStore && (
          <p className="market-note" role="alert">
            {t(
              "Demo storefront records exist in this database. They must not be present in a live marketplace; run the demo removal command before accepting sellers.",
              "توجد سجلات متاجر تجريبية في قاعدة البيانات. يجب ألا تكون موجودة في سوق حيّ؛ شغّل أمر إزالة البيانات التجريبية قبل قبول البائعين.",
            )}
          </p>
        )}
        <div className="dash-stats">
          <Stat
            label={t("Enabled accounts", "حسابات مفعّلة")}
            icon={<UsersRound />}
            value={account.n}
          />
          <Stat
            label={t("Active storefronts", "متاجر نشطة")}
            icon={<Store />}
            value={shops.n}
          />
          <Stat
            label={t("Public listings", "إعلانات عامة")}
            icon={<Package />}
            value={live.n}
          />
          <Stat
            label={t("Payments to review", "مدفوعات للمراجعة")}
            icon={<ReceiptText />}
            value={pending.n}
          />
        </div>
        <div className="dash-overview">
          <Panel
            title={t("Listing views", "مشاهدات الإعلانات")}
            note={t(
              `${weekly} in the last seven UTC days`,
              `${weekly} في آخر سبعة أيام بتوقيت UTC`,
            )}
          >
            <ActivityChart dash={dash} values={viewData} />
          </Panel>
          <Panel title={t("Review queue", "قائمة المراجعة")}>
            <div className="quick-links">
              <Link href={`${dashUrl(locale, "payments")}?status=pending`}>
                {t(
                  `Pending transfers · ${pending.n}`,
                  `تحويلات معلّقة · ${pending.n}`,
                )}
                <DirectionArrow locale={locale} />
              </Link>
              <Link href={dashUrl(locale, "reports")}>
                {t(`Open reports · ${issues.n}`, `بلاغات مفتوحة · ${issues.n}`)}
                <DirectionArrow locale={locale} />
              </Link>
              <Link href={dashUrl(locale, "promotions")}>
                {t("Promotion approvals", "اعتماد الترويج")}
                <DirectionArrow locale={locale} />
              </Link>
              <Link href={dashUrl(locale, "settings")}>
                {t("Marketplace settings", "إعدادات السوق")}
                <DirectionArrow locale={locale} />
              </Link>
            </div>
          </Panel>
        </div>
      </>
    );
  }
  const base = eq(products.businessId, store.id);
  const [[n], [publicCount], [contact], tier] = await Promise.all([
    db
      .select({ n: count() })
      .from(products)
      .where(and(base, eq(products.status, "active"))),
    db
      .select({ n: count() })
      .from(products)
      .where(and(base, publicVisibility())),
    db
      .select({ n: count() })
      .from(events)
      .innerJoin(products, eq(events.productId, products.id))
      .where(
        and(
          base,
          sql`${events.kind} <> 'view'`,
          gte(events.createdAt, utcStart(6)),
        ),
      ),
    currentPlan(db, store.id),
  ]);
  return (
    <>
      <DashHead
        title={t("Storefront overview", "نظرة عامة على المتجر")}
        note={t(
          `Welcome back, ${shortName}. Manage your listings and see how buyers engage.`,
          `مرحباً ${shortName}. أدر إعلاناتك وتابع تفاعل المشترين.`,
        )}
      >
        <NewLink locale={locale} to="products/new">
          {t("New listing", "إعلان جديد")}
        </NewLink>
      </DashHead>
      <SellerGate dash={dash} store={store} />
      {store.status === "suspended" ? (
        <p className="market-note">
          {t(
            "This storefront is suspended. Contact marketplace support.",
            "هذا المتجر موقوف. تواصل مع دعم السوق.",
          )}
        </p>
      ) : store.status === "pending" ? null : (
        !store.phone &&
        !store.whatsapp && (
          <p className="market-note">
            <Store size={17} />
            {t(
              "Add a business phone or WhatsApp number so customers can contact you.",
              "أضف رقم هاتف أو واتساب للمتجر حتى يتواصل العملاء معك.",
            )}{" "}
            <Link href={dashUrl(locale, "store")}>
              {t("Edit storefront", "تعديل المتجر")}
            </Link>
          </p>
        )
      )}
      <div className="dash-stats">
        <Stat
          label={t("Public listings", "إعلانات عامة")}
          icon={<Package />}
          value={publicCount.n}
        />
        <Stat
          label={t("Active slots used", "الخانات النشطة المستخدمة")}
          icon={<Layers3 />}
          value={`${n.n}/${tier.limit}`}
        />
        <Stat
          label={t("Views", "المشاهدات")}
          icon={<Eye />}
          value={weekly}
          hint={t("Last seven days", "آخر سبعة أيام")}
        />
        <Stat
          label={t("Contact clicks", "نقرات التواصل")}
          icon={<Activity />}
          value={contact.n}
          hint={t("Last seven days", "آخر سبعة أيام")}
        />
      </div>
      <div className="dash-overview">
        <Panel
          title={t("Listing views", "مشاهدات الإعلانات")}
          note={t("Last seven UTC days", "آخر سبعة أيام بتوقيت UTC")}
        >
          <ActivityChart dash={dash} values={viewData} />
        </Panel>
        <div>
          <Panel title={t("Current plan", "الباقة الحالية")}>
            <div className="plan-usage">
              <strong>{localized(locale, tier.name, tier.nameAr)}</strong>
              <progress
                value={Math.min(n.n, tier.limit)}
                max={tier.limit || 1}
              />
              <small>
                {tier.expiresAt
                  ? `${t("Expires", "ينتهي")} ${dateText(tier.expiresAt, locale)}`
                  : t("No expiry", "دون انتهاء")}
              </small>
            </div>
            <Link className="text-link" href={dashUrl(locale, "billing")}>
              {t("Manage subscription", "إدارة الاشتراك")}
              <DirectionArrow locale={locale} />
            </Link>
          </Panel>
          <Panel title={t("Storefront", "المتجر")}>
            <div className="quick-links">
              <Link href={dashUrl(locale, "store")}>
                {t("Edit storefront", "تعديل المتجر")}
                <DirectionArrow locale={locale} />
              </Link>
              <Link href={dashUrl(locale, "promotions")}>
                {t("Manage promotions", "إدارة الترويج")}
                <DirectionArrow locale={locale} />
              </Link>
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
async function Analytics({ dash, store }: { dash: Dash; store: Shop | null }) {
  const { locale } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const from = utcStart(29),
    views =
      sql<number>`count(*) filter (where ${events.kind} = 'view')`.mapWith(
        Number,
      ),
    contacts =
      sql<number>`count(*) filter (where ${events.kind} in ('phone', 'whatsapp'))`.mapWith(
        Number,
      );
  const [daily, stats, [sum]] = await Promise.all([
    dailyViews(store),
    db
      .select({
        id: products.id,
        title: products.title,
        titleAr: products.titleAr,
        views,
        contacts,
      })
      .from(events)
      .innerJoin(products, eq(events.productId, products.id))
      .where(
        and(
          gte(events.createdAt, from),
          store ? eq(products.businessId, store.id) : undefined,
        ),
      )
      .groupBy(products.id)
      .orderBy(desc(views), desc(contacts))
      .limit(15),
    db
      .select({ views, contacts })
      .from(events)
      .innerJoin(products, eq(events.productId, products.id))
      .where(
        and(
          gte(events.createdAt, from),
          store ? eq(products.businessId, store.id) : undefined,
        ),
      ),
  ]);
  return (
    <>
      <DashHead
        title={t("Performance analytics", "تحليلات الأداء")}
        note={t(
          "Recorded listing views and clicks on seller contact links. Contact clicks are not confirmed sales.",
          "مشاهدات الإعلانات المسجّلة ونقرات روابط التواصل. لا تُعد نقرات التواصل مبيعات مؤكّدة.",
        )}
      />
      <div className="dash-stats">
        <Stat
          label={t("30-day views", "مشاهدات ٣٠ يوماً")}
          icon={<Eye />}
          value={sum.views}
        />
        <Stat
          label={t("30-day contact clicks", "نقرات تواصل ٣٠ يوماً")}
          icon={<Activity />}
          value={sum.contacts}
        />
      </div>
      <Panel
        title={t("Views by day", "المشاهدات اليومية")}
        note={t("Last seven UTC days", "آخر سبعة أيام بتوقيت UTC")}
      >
        <ActivityChart dash={dash} values={daily} />
      </Panel>
      <Panel
        title={t("Top listings", "أفضل الإعلانات")}
        note={t(
          "Up to 15 listings by views over the last 30 UTC days",
          "حتى ١٥ إعلاناً حسب المشاهدات في آخر ٣٠ يوماً بتوقيت UTC",
        )}
      >
        <Table
          locale={locale}
          head={[
            t("Listing", "الإعلان"),
            t("Views", "المشاهدات"),
            t("Contact clicks", "نقرات التواصل"),
          ]}
          rows={stats.map((r) => ({
            id: r.id,
            cells: [
              <Link
                key="cell-1001"
                className="text-link"
                href={dashUrl(locale, `products/${r.id}`)}
              >
                {localized(locale, r.title, r.titleAr)}
              </Link>,
              r.views,
              r.contacts,
            ],
          }))}
        />
      </Panel>
    </>
  );
}
async function Inbox({ dash, unread }: { dash: Dash; unread: number }) {
  const { locale, actor, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const { page, offset } = bounds(params),
    where = eq(notifications.userId, actor.id);
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(notifications)
      .where(where)
      .orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(notifications).where(where),
  ]);
  return (
    <>
      <DashHead
        title={t("Notifications", "الإشعارات")}
        note={t(
          "Updates and decisions from this marketplace.",
          "التحديثات والقرارات من هذا السوق.",
        )}
      >
        {unread > 0 && (
          <ActionForm locale={locale} intent="notification.read">
            <Save locale={locale}>
              {t("Mark all as read", "علّم الكل كمقروء")}
            </Save>
          </ActionForm>
        )}
      </DashHead>
      <Panel>
        {rows.length ? (
          <ul className="notification-list">
            {rows.map((r) => (
              <li className={r.read ? "" : "unread"} key={r.id}>
                <Bell size={17} />
                <span>{localized(locale, r.message, r.messageAr)}</span>
                {!r.read && (
                  <i
                    className="inbox-dot"
                    aria-label={t("Unread", "غير مقروء")}
                  />
                )}
                <time dateTime={r.createdAt.toISOString()}>
                  {dateText(r.createdAt, locale)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<Bell size={24} />}
            title={t("You’re all caught up", "أنت على اطّلاع")}
            text={t(
              "New notifications will show up here.",
              "ستظهر الإشعارات الجديدة هنا.",
            )}
          />
        )}
        <DashPages
          dash={dash}
          page={page}
          total={total.n}
          route="notifications"
        />
      </Panel>
    </>
  );
}
async function SellerGate({ dash, store }: { dash: Dash; store: Shop }) {
  const { locale, brand, actor } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  if (store.status !== "pending") return null;
  const [user] = await db
    .select({ verified: users.phoneVerifiedAt })
    .from(users)
    .where(eq(users.id, actor.id));
  const needsPhone = brand.phoneVerification === "required" && !user?.verified;
  return (
    <p className="market-note" role="status">
      <Store size={17} />
      {t(
        "Your storefront is under review and not yet visible to buyers. You can complete your profile and prepare draft listings meanwhile.",
        "متجرك قيد المراجعة ولا يظهر للمشترين بعد. يمكنك إكمال ملفك وتجهيز مسودات الإعلانات خلال ذلك.",
      )}{" "}
      {needsPhone && (
        <Link href={dashUrl(locale, "account")}>
          {t("Verify your phone number first.", "تحقّق من رقم هاتفك أولاً.")}
        </Link>
      )}
    </p>
  );
}
async function Account({ dash }: { dash: Dash }) {
  const { locale, actor } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const [session, sessions, [user]] = await Promise.all([
    getSession(),
    listSessions(actor.id),
    db
      .select({ verified: users.phoneVerifiedAt, mfa: users.mfaEnabledAt })
      .from(users)
      .where(eq(users.id, actor.id)),
  ]);
  const [{ n: codesLeft }] =
    actor.role === "admin"
      ? await db
          .select({ n: count() })
          .from(recoveryCodes)
          .where(
            and(
              eq(recoveryCodes.userId, actor.id),
              isNull(recoveryCodes.usedAt),
            ),
          )
      : [{ n: 0 }];
  const otp = otpAvailable();
  return (
    <>
      <DashHead
        title={t("My account", "حسابي")}
        note={t(
          "Manage your sign-in information and security. Your account phone is not shown publicly.",
          "أدر بيانات تسجيل الدخول والأمان. رقم هاتف حسابك لا يظهر للعامة.",
        )}
      />
      <Panel
        className="dash-edit"
        title={t("Personal details", "البيانات الشخصية")}
      >
        <ActionForm
          locale={locale}
          intent="profile.account"
          className="stack-form"
        >
          <input type="hidden" name="id" value={actor.id} />
          <div className="field-grid">
            <Input
              name="name"
              value={actor.name}
              label={t("Name", "الاسم")}
              minLength={2}
              maxLength={100}
              required
            />
            <Input
              name="phone"
              value={actor.phone}
              label={t("Sign-in phone", "هاتف تسجيل الدخول")}
              type="tel"
              dir="ltr"
              maxLength={30}
              required
              hint={t(
                "Changing it resets phone verification.",
                "تغييره يعيد التحقق من الهاتف.",
              )}
            />
          </div>
          <div className="field-grid">
            <Input
              name="currentPassword"
              label={t("Current password", "كلمة المرور الحالية")}
              type="password"
              dir="ltr"
              maxLength={128}
              required
            />
            <Input
              name="password"
              label={t("New password (optional)", "كلمة مرور جديدة (اختيارية)")}
              type="password"
              dir="ltr"
              minLength={10}
              maxLength={128}
              hint={t(
                "Changing your password signs out every other session.",
                "تغيير كلمة المرور يسجّل خروج كل الجلسات الأخرى.",
              )}
            />
          </div>
          <div>
            <Save locale={locale} />
          </div>
        </ActionForm>
      </Panel>
      <Panel
        className="dash-edit"
        title={t("Phone verification", "التحقق من الهاتف")}
        note={
          user?.verified
            ? t(
                `Verified on ${dateText(user.verified, locale)}.`,
                `تم التحقق في ${dateText(user.verified, locale)}.`,
              )
            : t("Not verified yet.", "لم يتم التحقق بعد.")
        }
      >
        {user?.verified ? (
          <span className="status-pill status-approved">
            <i />
            {t("Verified", "موثّق")}
          </span>
        ) : otp ? (
          <div className="decision-forms">
            <ActionForm locale={locale} intent="phone.verify.send">
              <button type="submit" className="button button-outline">
                {t("Text me a code", "أرسل لي رمزاً")}
              </button>
            </ActionForm>
            <ActionForm locale={locale} intent="phone.verify.confirm">
              <div className="form-pair">
                <Input
                  name="code"
                  label={t("6-digit code", "الرمز من ٦ أرقام")}
                  maxLength={6}
                  dir="ltr"
                />
                <Save locale={locale}>
                  {t("Verify phone", "تحقّق من الهاتف")}
                </Save>
              </div>
            </ActionForm>
          </div>
        ) : (
          <p className="market-note">
            {t(
              "Text-message verification is not configured on this marketplace. The marketplace team can verify your number after confirming it with you directly.",
              "التحقق بالرسائل النصية غير مضبوط في هذا السوق. يمكن لفريق السوق توثيق رقمك بعد تأكيده معك مباشرة.",
            )}
          </p>
        )}
      </Panel>
      {actor.role === "admin" && (
        <Panel
          className="dash-edit"
          title={t("Two-factor authentication", "المصادقة الثنائية")}
          note={
            user?.mfa
              ? t(
                  `Authenticator enrolled ${dateText(user.mfa, locale)} · ${codesLeft} unused recovery code(s).`,
                  `تم تسجيل المصادقة في ${dateText(user.mfa, locale)} · ${codesLeft} رمز استرداد غير مستخدم.`,
                )
              : ""
          }
        >
          <ActionForm locale={locale} intent="mfa.recovery">
            <div className="form-pair">
              <Input
                name="code"
                label={t("Current authenticator code", "رمز المصادقة الحالي")}
                maxLength={7}
                dir="ltr"
              />
              <Save locale={locale}>
                {t("Generate new recovery codes", "إنشاء رموز استرداد جديدة")}
              </Save>
            </div>
          </ActionForm>
          <p className="dash-legal">
            {t(
              "To move MFA to a new phone, the operator runs the local owner-recovery tool, which resets the authenticator and forces re-enrolment.",
              "لنقل المصادقة إلى هاتف جديد يشغّل المشغّل أداة استرداد المالك المحلية التي تعيد ضبط المصادقة وتفرض التسجيل من جديد.",
            )}
          </p>
        </Panel>
      )}
      <Panel
        className="dash-edit"
        title={t("Signed-in sessions", "الجلسات النشطة")}
        note={
          actor.role === "admin"
            ? t(
                "Administrator sessions end after 2 hours of inactivity and always after 12 hours.",
                "تنتهي جلسات المدير بعد ساعتين من عدم النشاط ودائماً بعد ١٢ ساعة.",
              )
            : t(
                "Sessions end after 7 days of inactivity and always after 14 days.",
                "تنتهي الجلسات بعد ٧ أيام من عدم النشاط ودائماً بعد ١٤ يوماً.",
              )
        }
      >
        <ul className="session-list">
          {sessions.map((s) => (
            <li key={s.digest}>
              <span>
                <strong>
                  {s.digest === session?.digest
                    ? t("This device", "هذا الجهاز")
                    : (
                        s.userAgent.split(/[()]/)[1] ||
                        s.userAgent ||
                        t("Unknown device", "جهاز غير معروف")
                      ).slice(0, 60)}
                </strong>
                <small>
                  {t("Started", "بدأت")} {dateText(s.createdAt, locale)} ·{" "}
                  {t("last active", "آخر نشاط")}{" "}
                  {dateText(s.lastSeenAt, locale)}
                  {s.ip ? ` · ${s.ip}` : ""}
                </small>
              </span>
              {s.digest !== session?.digest && (
                <ActionForm
                  locale={locale}
                  intent="session.revoke"
                  className="inline-action"
                >
                  <input type="hidden" name="session" value={s.digest} />
                  <button
                    type="submit"
                    className="button button-outline button-small"
                  >
                    {t("Sign out", "تسجيل الخروج")}
                  </button>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
        {sessions.length > 1 && (
          <ActionForm locale={locale} intent="session.revokeOthers">
            <button type="submit" className="button button-danger button-small">
              {t(
                "Sign out all other sessions",
                "تسجيل الخروج من كل الجلسات الأخرى",
              )}
            </button>
          </ActionForm>
        )}
      </Panel>
    </>
  );
}
