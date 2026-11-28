 
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, count, desc, eq, gte, ilike, inArray, lt, or } from "drizzle-orm";
import { Globe2, Palette, Search } from "lucide-react";
import { db } from "@/db";
import { audit, brands, businesses, categories, plans, products, reports, users } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { CategoryIcon } from "@/components/ui/icons";
import { validId } from "@/components/shared/dash-utils";
import { Area, Back, bounds, CheckField, DASH_SIZE, DashHead, DashPages, dashUrl, DeleteForm, EditLink, FileField, Input, NewLink, Panel, Save, Select, Status, Table, type Dash } from "@/components/ui/dashboard";
import { amountValue, dateText, imagePath, labelOf, localized, MONEY, money, statesLabel, tr } from "@/lib/market";
import { icons } from "@/modules/categories/domain/category-defaults";
import { reportReasonLabel, reportReasons, reportStatusLabel, reportStatuses } from "@/modules/reports/domain/report-labels";
import { otpAvailable } from "@/modules/auth/infrastructure/otp";
import { PRODUCT_VERSION, PRODUCT_VERSION_DISPLAY } from "@/config/version";
export async function AuditDash({ dash }: { dash: Dash }) {
  const { locale, params } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const { page, offset } = bounds(params);
  const [rows, [total]] = await Promise.all([
    db
      .select({ event: audit, name: users.name })
      .from(audit)
      .leftJoin(users, eq(audit.actorId, users.id))
      .orderBy(desc(audit.createdAt), desc(audit.id))
      .limit(DASH_SIZE)
      .offset(offset),
    db.select({ n: count() }).from(audit),
  ]);
  return (
    <>
      <DashHead
        title={t("Audit log", "سجل التدقيق")}
        note={t(
          "An installation-local record of management changes and review decisions.",
          "سجل محلي لهذا التثبيت يتتبّع تغييرات الإدارة وقرارات المراجعة.",
        )}
      />
      <Panel>
        <Table
          locale={locale}
          head={[
            t("Action", "الإجراء"),
            t("Operator", "المشغّل"),
            t("Target", "الهدف"),
            t("Date", "التاريخ"),
          ]}
          rows={rows.map(({ event, name }) => ({
            id: event.id,
            cells: [
              <bdi key="cell-404">{event.action}</bdi>,
              name || t("Removed account", "حساب محذوف"),
              <bdi key="cell-475">{event.target}</bdi>,
              dateText(event.createdAt, locale),
            ],
          }))}
        />
        <DashPages dash={dash} page={page} total={total.n} route="audit" />
      </Panel>
    </>
  );
}
