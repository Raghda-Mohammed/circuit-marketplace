/* eslint-disable @next/next/no-img-element */
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { heroSlides } from "@/db/schema";
import { ActionForm } from "@/components/ui/action-form";
import { CheckField, DashHead, DeleteForm, FileField, Input, Panel, Save, Table, type Dash } from "@/components/ui/dashboard";
import { tr } from "@/lib/market";

/** Admin homepage slider manager. While no slides exist the homepage keeps showing the built-in slides. */
export async function HeroDash({ dash }: { dash: Dash }) {
  const { locale } = dash,
    t = (a: string, b: string) => tr(locale, a, b);
  const rows = await db
    .select()
    .from(heroSlides)
    .orderBy(asc(heroSlides.position), asc(heroSlides.createdAt));
  return (
    <>
      <DashHead
        title={t("Hero slider", "سلايدر الصفحة الرئيسية")}
        note={t(
          "Manage the homepage carousel. The built-in slides keep showing until you add your first slide here.",
          "أدر شرائح الصفحة الرئيسية. تستمر الشرائح الافتراضية حتى تضيف أول شريحة هنا.",
        )}
      />
      <Panel>
        <h3>{t("Add a slide", "إضافة شريحة")}</h3>
        <ActionForm locale={locale} intent="hero.save" className="dash-form">
          <FileField
            name="photo"
            label={t("Slide image", "صورة الشريحة")}
            hint={t("Landscape images work best.", "الصور العرضية هي الأنسب.")}
          />
          <div className="field-grid">
            <Input name="title" label={t("Title (English)", "العنوان (إنجليزي)")} maxLength={90} required />
            <Input name="titleAr" label={t("Title (Arabic)", "العنوان (عربي)")} maxLength={90} />
          </div>
          <div className="field-grid">
            <Input name="subtitle" label={t("Subtitle (English)", "النص الفرعي (إنجليزي)")} maxLength={200} />
            <Input name="subtitleAr" label={t("Subtitle (Arabic)", "النص الفرعي (عربي)")} maxLength={200} />
          </div>
          <div className="field-grid">
            <Input name="link" label={t("Link (internal, optional)", "الرابط (داخلي، اختياري)")} dir="ltr" placeholder="/products" maxLength={200} />
            <Input name="position" label={t("Order", "الترتيب")} type="number" min={0} value="0" />
          </div>
          <CheckField name="enabled" checked label={t("Visible on the homepage", "ظاهر في الصفحة الرئيسية")} />
          <Save locale={locale}>{t("Add slide", "إضافة الشريحة")}</Save>
        </ActionForm>
      </Panel>
      <Panel>
        <Table
          locale={locale}
          empty={t("No custom slides yet - the built-in slides are live.", "لا شرائح مخصصة بعد - الشرائح الافتراضية معروضة.")}
          head={[
            t("Slide", "الشريحة"),
            t("Text", "النص"),
            t("Settings", "الإعدادات"),
            t("Actions", "إجراءات"),
          ]}
          rows={rows.map((row) => ({
            id: row.id,
            cells: [
              <div key="cell-i">
                {row.mediaId || row.asset ? (
                  <img
                    src={row.mediaId ? `/api/media/${row.mediaId}` : row.asset!}
                    alt={row.title}
                    style={{ width: 96, height: 54, objectFit: "cover", borderRadius: 6 }}
                  />
                ) : null}
                <small>{row.position}</small>
              </div>,
              <div key="cell-t">
                <strong>{row.title}</strong>
                {row.titleAr && <small>{row.titleAr}</small>}
                {row.subtitle && <small>{row.subtitle}</small>}
                {row.link && <small dir="ltr">{row.link}</small>}
              </div>,
              <ActionForm key="cell-e" locale={locale} intent="hero.save">
                <input type="hidden" name="id" value={row.id} />
                <div className="form-pair">
                  <Input name="position" label={t("Order", "الترتيب")} type="number" min={0} value={String(row.position)} />
                  <Save locale={locale}>{t("Update", "تحديث")}</Save>
                </div>
                <CheckField name="enabled" checked={row.enabled} label={t("Visible", "ظاهر")} />
                <input type="hidden" name="title" value={row.title} />
                <input type="hidden" name="titleAr" value={row.titleAr} />
                <input type="hidden" name="subtitle" value={row.subtitle} />
                <input type="hidden" name="subtitleAr" value={row.subtitleAr} />
                <input type="hidden" name="link" value={row.link} />
              </ActionForm>,
              <DeleteForm
                key="cell-d"
                locale={locale}
                id={row.id}
                intent="hero.delete"
                text={t("Delete this slide?", "حذف هذه الشريحة؟")}
              />,
            ],
          }))}
        />
      </Panel>
    </>
  );
}
