import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { CouponIn, CouponOut } from "../../api/client";
import { formatDate } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCoupons, useCreateCoupon, useUpdateCoupon } from "./api";
import { adminErrorKey } from "./errors";

/** Coupons Cartmandu pays for (ADR 0015): create them, see their uses, switch them off. */
export function CouponsPage() {
  const { t } = useTranslation();
  const coupons = useCoupons();
  const [creating, setCreating] = useState(false);
  const items = coupons.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
            {t("admin.coupons.title")}
          </h1>
          <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.coupons.intro")}</p>
        </div>
        {!creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="btn-primary max-sm:w-full"
          >
            {t("admin.coupons.new")}
          </button>
        )}
      </div>

      {creating && <CouponForm onDone={() => setCreating(false)} />}

      {coupons.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : coupons.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(coupons.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.coupons.empty")}</p>
      ) : (
        <ul className="surface divide-y divide-stone-100">
          {items.map((coupon) => (
            <CouponRow key={coupon.id} coupon={coupon} />
          ))}
        </ul>
      )}
      {coupons.hasNextPage && (
        <button
          type="button"
          disabled={coupons.isFetchingNextPage}
          onClick={() => void coupons.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

type Status = "active" | "off" | "scheduled" | "expired" | "usedUp";

function statusOf(c: CouponOut, now = Date.now()): Status {
  if (!c.active) return "off";
  if (new Date(c.valid_from).getTime() > now) return "scheduled";
  if (c.valid_to && new Date(c.valid_to).getTime() <= now) return "expired";
  if (c.max_uses != null && c.uses >= c.max_uses) return "usedUp";
  return "active";
}

const STATUS_STYLE: Record<Status, string> = {
  active: "bg-juniper-50 text-juniper-800",
  scheduled: "bg-brand-50 text-brand-800",
  off: "bg-stone-100 text-stone-700",
  expired: "bg-stone-100 text-stone-700",
  usedUp: "bg-stone-100 text-stone-700",
};

function CouponRow({ coupon }: { coupon: CouponOut }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const update = useUpdateCoupon();
  const status = statusOf(coupon);
  const value =
    coupon.kind === "percent"
      ? coupon.max_discount_paisa
        ? t("admin.coupons.percentCapped", {
            percent: formatNumber(coupon.value, lang),
            cap: formatNpr(coupon.max_discount_paisa, lang),
          })
        : t("admin.coupons.percentOff", { percent: formatNumber(coupon.value, lang) })
      : t("admin.coupons.fixedOff", { amount: formatNpr(coupon.value, lang) });
  const rules = [
    coupon.min_order_paisa > 0
      ? t("admin.coupons.minOrder", { amount: formatNpr(coupon.min_order_paisa, lang) })
      : null,
    coupon.once_per_shopper ? t("admin.coupons.oncePerShopper") : null,
    coupon.first_order_only ? t("admin.coupons.firstOrderOnly") : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 p-4 sm:px-5">
      <div className="min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-base font-semibold tracking-wide text-stone-900">
            {coupon.code}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}
          >
            {t(`admin.coupons.status.${status}`)}
          </span>
        </p>
        <p className="text-[0.95rem] text-stone-800">{value}</p>
        {rules.length > 0 && <p className="text-sm text-stone-600">{rules.join(" · ")}</p>}
        <p className="text-sm text-stone-600">
          {coupon.valid_to
            ? t("admin.coupons.window", {
                from: formatDate(coupon.valid_from, lang),
                to: formatDate(coupon.valid_to, lang),
              })
            : t("admin.coupons.from", { from: formatDate(coupon.valid_from, lang) })}
          {" · "}
          {coupon.max_uses != null
            ? t("admin.coupons.usesOf", {
                count: coupon.uses,
                uses: formatNumber(coupon.uses, lang),
                max: formatNumber(coupon.max_uses, lang),
              })
            : t("admin.coupons.uses", {
                count: coupon.uses,
                uses: formatNumber(coupon.uses, lang),
              })}
        </p>
        {update.error && (
          <p role="alert" className="text-sm text-red-700">
            {t(adminErrorKey(update.error))}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={update.isPending}
        onClick={() => update.mutate({ id: coupon.id, body: { active: !coupon.active } })}
        className="btn-secondary min-h-11 max-sm:w-full"
        aria-label={t(
          coupon.active ? "admin.coupons.switchOffNamed" : "admin.coupons.switchOnNamed",
          {
            code: coupon.code,
          },
        )}
      >
        {t(coupon.active ? "admin.coupons.switchOff" : "admin.coupons.switchOn")}
      </button>
    </li>
  );
}

/** Rupees as typed ("1,500.50") to paisa, or null when empty or not a number. */
function toPaisa(raw: string): number | null {
  const text = raw.replaceAll(",", "").trim();
  if (!text || !/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

function toIso(local: string): string | undefined {
  return local ? new Date(local).toISOString() : undefined;
}

function CouponForm({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const create = useCreateCoupon();
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "fixed">("percent");
  const [value, setValue] = useState("");
  const [cap, setCap] = useState("");
  const [minOrder, setMinOrder] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [oncePerShopper, setOncePerShopper] = useState(true);
  const [firstOrderOnly, setFirstOrderOnly] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const found: Record<string, string> = {};
    const cleanCode = code.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{2,18}[A-Z0-9]$/.test(cleanCode)) {
      found.code = t("admin.coupons.validation.code");
    }
    let amount: number | null = null;
    if (kind === "percent") {
      amount = /^\d+$/.test(value.trim()) ? Number(value) : null;
      if (amount === null || amount < 1 || amount > 100) {
        found.value = t("admin.coupons.validation.percent");
      }
    } else {
      amount = toPaisa(value);
      if (amount === null || amount < 100 || amount > 10_000_000) {
        found.value = t("admin.coupons.validation.fixed");
      }
    }
    const capPaisa = kind === "percent" && cap.trim() ? toPaisa(cap) : null;
    if (kind === "percent" && cap.trim() && !capPaisa) {
      found.cap = t("admin.coupons.validation.amount");
    }
    const minPaisa = minOrder.trim() ? toPaisa(minOrder) : 0;
    if (minPaisa === null) found.minOrder = t("admin.coupons.validation.amount");
    const uses = maxUses.trim() ? Number(maxUses) : null;
    if (uses !== null && (!Number.isInteger(uses) || uses < 1)) {
      found.maxUses = t("admin.coupons.validation.uses");
    }
    if (from && to && new Date(to) <= new Date(from)) found.to = t("admin.coupons.errors.window");
    setErrors(found);
    if (Object.keys(found).length > 0 || amount === null) return;

    const body: CouponIn = {
      code: cleanCode,
      kind,
      value: amount,
      max_discount_paisa: capPaisa,
      min_order_paisa: minPaisa ?? 0,
      valid_from: toIso(from) ?? null,
      valid_to: toIso(to) ?? null,
      max_uses: uses,
      once_per_shopper: oncePerShopper,
      first_order_only: firstOrderOnly,
    };
    create.mutate(body, { onSuccess: onDone });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-labelledby="new-coupon-heading"
      className="surface space-y-5 p-4 sm:p-6"
    >
      <h2 id="new-coupon-heading" className="text-xl font-semibold">
        {t("admin.coupons.new")}
      </h2>
      <p className="text-sm text-pretty text-stone-600">{t("admin.coupons.paidBy")}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t("admin.coupons.code")}
          hint={t("admin.coupons.codeHint")}
          error={errors.code}
        >
          {(props) => (
            <input
              {...props}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={24}
              className="field font-mono uppercase"
            />
          )}
        </Field>
        <fieldset className="space-y-2">
          <legend className="mb-2 block text-[0.9375rem] font-semibold text-stone-800">
            {t("admin.coupons.kind")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {(["percent", "fixed"] as const).map((option) => (
              <label
                key={option}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3.5 ${
                  kind === option ? "border-brand-600 bg-brand-50" : "border-stone-300"
                }`}
              >
                <input
                  type="radio"
                  name="coupon-kind"
                  checked={kind === option}
                  onChange={() => setKind(option)}
                />
                {t(`admin.coupons.kinds.${option}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label={t(kind === "percent" ? "admin.coupons.percent" : "admin.coupons.amount")}
          error={errors.value}
        >
          {(props) => (
            <input
              {...props}
              inputMode={kind === "percent" ? "numeric" : "decimal"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="field"
            />
          )}
        </Field>
        {kind === "percent" && (
          <Field
            label={t("admin.coupons.cap")}
            hint={t("admin.coupons.optional")}
            error={errors.cap}
          >
            {(props) => (
              <input
                {...props}
                inputMode="decimal"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                className="field"
              />
            )}
          </Field>
        )}
        <Field
          label={t("admin.coupons.minOrderLabel")}
          hint={t("admin.coupons.optional")}
          error={errors.minOrder}
        >
          {(props) => (
            <input
              {...props}
              inputMode="decimal"
              value={minOrder}
              onChange={(e) => setMinOrder(e.target.value)}
              className="field"
            />
          )}
        </Field>
        <Field
          label={t("admin.coupons.maxUses")}
          hint={t("admin.coupons.optional")}
          error={errors.maxUses}
        >
          {(props) => (
            <input
              {...props}
              inputMode="numeric"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className="field"
            />
          )}
        </Field>
        <Field label={t("admin.coupons.starts")} hint={t("admin.coupons.startsHint")}>
          {(props) => (
            <input
              {...props}
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="field"
            />
          )}
        </Field>
        <Field label={t("admin.coupons.ends")} hint={t("admin.coupons.optional")} error={errors.to}>
          {(props) => (
            <input
              {...props}
              type="datetime-local"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="field"
            />
          )}
        </Field>
      </div>
      <div className="space-y-2">
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={oncePerShopper}
            onChange={(e) => setOncePerShopper(e.target.checked)}
          />
          {t("admin.coupons.oncePerShopperLabel")}
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={firstOrderOnly}
            onChange={(e) => setFirstOrderOnly(e.target.checked)}
          />
          {t("admin.coupons.firstOrderOnlyLabel")}
        </label>
      </div>
      {create.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(adminErrorKey(create.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={create.isPending} className="btn-primary max-sm:w-full">
          {create.isPending ? t("admin.saving") : t("admin.coupons.create")}
        </button>
        <button type="button" onClick={onDone} className="btn-secondary max-sm:w-full">
          {t("admin.cancel")}
        </button>
      </div>
    </form>
  );
}

type ControlProps = {
  id: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[0.9375rem] font-semibold text-stone-800">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-stone-600">
          {hint}
        </p>
      )}
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": described || undefined,
      })}
      {error && (
        <p id={`${id}-error`} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
