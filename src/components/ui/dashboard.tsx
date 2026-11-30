import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState, Pagination } from "@/components/ui/feedback";
import { labelOf, rootPath, statesLabel, tr, type Locale } from "@/lib/market";
import { type Brand } from "@/modules/settings/domain/settings-types";
import type { Actor } from "@/modules/auth/infrastructure/session";
import { PasswordInput } from "@/components/ui/password-input";

export type Dash = {
  locale: Locale;
  brand: Brand;
  actor: Actor;
  params: URLSearchParams;
};
export const DASH_SIZE = 20;
export const dashUrl = (l: Locale, suffix = "") =>
  rootPath(l, `/dashboard${suffix ? `/${suffix}` : ""}`);
export const bounds = (q: URLSearchParams) => {
  const page = Math.min(
    10000,
    Math.max(1, Math.trunc(Number(q.get("page"))) || 1),
  );
  return { page, offset: (page - 1) * DASH_SIZE };
};
export function DashHead({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div className="dash-heading">
      <div>
        <h1>{title}</h1>
        {note && <p>{note}</p>}
      </div>
      {children && <div className="dash-head-actions">{children}</div>}
    </div>
  );
}
export function Panel({
  title,
  note,
  children,
  className = "",
  aside,
}: {
  title?: string;
  note?: string;
  children: ReactNode;
  className?: string;
  aside?: ReactNode;
}) {
  return (
    <section className={`dash-panel ${className}`}>
      {(title || note || aside) && (
        <header>
          <div>
            {title && <h2>{title}</h2>}
            {note && <p>{note}</p>}
          </div>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}
export function Back({
  locale,
  to,
  label,
}: {
  locale: Locale;
  to: string;
  label: string;
}) {
  const Chevron = locale === "ar" ? ChevronRight : ChevronLeft;
  return (
    <Link href={dashUrl(locale, to)} className="dash-back">
      <Chevron size={16} />
      {label}
    </Link>
  );
}
export function NewLink({
  locale,
  to,
  children,
}: {
  locale: Locale;
  to: string;
  children: ReactNode;
}) {
  return (
    <Link href={dashUrl(locale, to)} className="button button-dark">
      <Plus size={17} />
      {children}
    </Link>
  );
}
export function EditLink({ locale, to }: { locale: Locale; to: string }) {
  return (
    <Link
      href={dashUrl(locale, to)}
      className="button button-outline button-small"
    >
      <Pencil size={13} />
      {tr(locale, "Edit", "تعديل")}
    </Link>
  );
}
export function Status({ locale, status }: { locale: Locale; status: string }) {
  return (
    <span className={`status-pill status-${status}`}>
      <i />
      {labelOf(locale, statesLabel, status)}
    </span>
  );
}
export function Save({
  locale,
  children,
}: {
  locale: Locale;
  children?: ReactNode;
}) {
  return (
    <button className="button button-dark" type="submit">
      {children ?? tr(locale, "Save changes", "حفظ التغييرات")}
    </button>
  );
}
export function DeleteForm({
  locale,
  id,
  intent,
  text,
}: {
  locale: Locale;
  id: string;
  intent: string;
  text?: string;
}) {
  return (
    <ActionForm
      locale={locale}
      intent={intent}
      className="inline-action"
      confirm={tr(
        locale,
        "Delete this record? This cannot be undone.",
        "حذف هذا السجل؟ لا يمكن التراجع.",
      )}
    >
      <input type="hidden" name="id" value={id} />
      <button className="button button-danger button-small" type="submit">
        <Trash2 size={13} />
        {text ?? tr(locale, "Delete", "حذف")}
      </button>
    </ActionForm>
  );
}
export function Table({
  head,
  rows,
  locale,
  empty,
}: {
  head: string[];
  rows: { id: string; cells: ReactNode[] }[];
  locale: Locale;
  empty?: string;
}) {
  if (!rows.length)
    return (
      <EmptyState
        title={empty ?? tr(locale, "Nothing to show yet", "لا عناصر بعد")}
        text={tr(
          locale,
          "New records will appear here.",
          "ستظهر السجلات الجديدة هنا.",
        )}
      />
    );
  return (
    <div className="table-scroll">
      <table className="dash-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th scope="col" key={i}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              {r.cells.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function DashPages({
  dash,
  page,
  total,
  route,
}: {
  dash: Dash;
  page: number;
  total: number;
  route: string;
}) {
  return (
    <Pagination
      locale={dash.locale}
      path={`/dashboard/${route}`}
      current={page}
      total={total}
      params={dash.params}
      pageSize={DASH_SIZE}
    />
  );
}

export function Input({
  label,
  name,
  value,
  type = "text",
  required,
  minLength,
  maxLength = 160,
  min,
  max,
  step,
  dir,
  hint,
  disabled,
  placeholder,
}: {
  label: string;
  name: string;
  value?: string | number | null;
  type?: string;
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  step?: string;
  dir?: "ltr" | "rtl";
  hint?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="field">
      {label}
      {type === "password" ? (
        <PasswordInput
          name={name}
          defaultValue={value == null ? "" : String(value)}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          dir={dir}
          disabled={disabled}
          placeholder={placeholder}
        />
      ) : (
        <input
          name={name}
          type={type}
          defaultValue={value ?? ""}
          required={required}
          minLength={minLength}
          maxLength={maxLength}
          min={min}
          max={max}
          step={step}
          dir={dir}
          disabled={disabled}
          placeholder={placeholder}
        />
      )}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Area({
  label,
  name,
  value,
  rows = 4,
  max = 5000,
  required,
  hint,
  dir,
}: {
  label: string;
  name: string;
  value?: string | null;
  rows?: number;
  max?: number;
  required?: boolean;
  hint?: string;
  dir?: "ltr" | "rtl";
}) {
  return (
    <label className="field">
      {label}
      <textarea
        name={name}
        defaultValue={value ?? ""}
        rows={rows}
        maxLength={max}
        required={required}
        dir={dir}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Select({
  label,
  name,
  value,
  choices,
  required = false,
}: {
  label: string;
  name: string;
  value?: string;
  choices: (readonly [string, string])[];
  required?: boolean;
}) {
  return (
    <label className="field">
      {label}
      <select name={name} defaultValue={value} required={required}>
        {choices.map(([key, text]) => (
          <option value={key} key={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
export function CheckField({
  name,
  checked,
  label,
}: {
  name: string;
  checked?: boolean;
  label: string;
}) {
  return (
    <label className="check-field">
      <input type="checkbox" name={name} defaultChecked={checked} />
      {label}
    </label>
  );
}
export function FileField({
  label,
  name,
  multiple,
  hint,
}: {
  label: string;
  name: string;
  multiple?: boolean;
  hint?: string;
}) {
  return (
    <label className="field">
      {label}
      <input
        type="file"
        name={name}
        multiple={multiple}
        accept="image/jpeg,image/png,image/webp"
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}
