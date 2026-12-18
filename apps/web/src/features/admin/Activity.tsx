import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../api/client";

import { formatNpr, formatNumber } from "../../lib/money";
import { formatDay } from "../../lib/dates";
import { withSession } from "../cart/api";
import { adminKey } from "./api";
import { adminErrorKey } from "./errors";

export function Activity({ priority }: { priority?: import("react").ReactNode }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [period, setPeriod] = useState(30);
  const [metric, setMetric] = useState<"placed" | "gross_paisa">("placed");
  const [selected, select] = useState<string>();
  const report = useQuery({
    queryKey: [...adminKey, "activity"],
    queryFn: () => withSession(() => api.GET("/api/v1/admin/activity")),
  });
  const days = report.data?.days.slice(-period) ?? [];
  const high = Math.max(1, ...days.map((day) => day[metric]));
  const total = (key: "placed" | "gross_paisa" | "delivered") =>
    days.reduce((sum, day) => sum + day[key], 0);
  const focus = days.find((d) => d.day === selected);
  const number = (value: number) => formatNumber(value, lang);
  const amount = (value: number) => formatNpr(value, lang);
  const fields = report.data
    ? [
        [t("admin.ui.sales"), amount(total("gross_paisa"))],
        [t("admin.ui.placed"), number(total("placed"))],
        [t("admin.ui.verified"), number(report.data.verified_sellers)],
        [t("admin.ui.accounts"), number(report.data.users)],
      ]
    : [];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="page-title">{t("admin.overview.title")}</h1>
        <select
          aria-label={t("admin.ui.period")}
          className="field w-auto max-w-full"
          value={period}
          onChange={(e) => {
            setPeriod(Number(e.target.value));
            select(undefined);
          }}
        >
          {[7, 14, 30].map((n) => (
            <option value={n} key={n}>
              {t("admin.ui.days", { n: number(n) })}
            </option>
          ))}
        </select>
      </div>
      {report.isPending ? (
        <div aria-busy="true" className="h-60 animate-pulse rounded-xl bg-stone-200" />
      ) : report.isError ? (
        <p role="alert">{t(adminErrorKey(report.error))}</p>
      ) : (
        <section className="space-y-5" aria-labelledby="activity">
          <dl className="surface grid grid-cols-2 gap-y-4 py-4 lg:grid-cols-4">
            {fields.map(([label, value], index) => (
              <div
                key={label}
                className="px-4 even:border-l border-stone-200 xl:border-l xl:first:border-l-0 sm:px-5"
              >
                <dt className="text-sm text-stone-600">
                  {label}
                  <span className="block text-xs">
                    {index > 1 ? t("shopUI.current") : t("admin.ui.days", { n: number(period) })}
                  </span>
                </dt>
                <dd className="money mt-1 text-lg font-semibold leading-tight text-brand-900 sm:text-2xl">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,1fr)]">
            <div className="max-xl:order-first xl:order-last">{priority}</div>
            <div className="surface min-w-0 space-y-3 px-4 py-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="activity" className="panel-title">
                  {t("admin.ui.activity")}
                </h2>
                <div className="flex gap-1">
                  {(["placed", "gross_paisa"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={metric === key}
                      onClick={() => setMetric(key)}
                      className="min-h-11 rounded-md px-3 text-sm font-medium text-stone-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-800 md:pointer-fine:min-h-9"
                    >
                      {t(key === "placed" ? "admin.ui.placed" : "admin.ui.sales")}
                    </button>
                  ))}
                </div>
              </div>
              <p className="min-h-5 text-sm text-stone-600">
                {focus
                  ? formatDay(focus.day, lang) +
                    " · " +
                    t("admin.ui.summary", {
                      n: number(focus.placed),
                      d: number(focus.delivered),
                      amount: amount(focus.gross_paisa),
                    })
                  : t("admin.ui.summary", {
                      n: number(total("placed")),
                      d: number(total("delivered")),
                      amount: amount(total("gross_paisa")),
                    })}
              </p>
              <div
                className="relative flex h-32 border-b border-stone-300 bg-[linear-gradient(to_bottom,var(--color-stone-100)_1px,transparent_1px)] bg-size-[100%_33.33%]"
                onMouseLeave={() => select(undefined)}
              >
                {days.map((d, index) => (
                  <button
                    type="button"
                    key={d.day}
                    tabIndex={
                      focus ? Number(d.day === focus.day) - 1 : index === days.length - 1 ? 0 : -1
                    }
                    onKeyDown={(event) => {
                      const next =
                        event.key === "ArrowLeft"
                          ? event.currentTarget.previousElementSibling
                          : event.key === "ArrowRight"
                            ? event.currentTarget.nextElementSibling
                            : null;
                      if (next instanceof HTMLButtonElement) {
                        event.preventDefault();
                        next.focus();
                      }
                    }}
                    aria-label={
                      formatDay(d.day, lang) +
                      " · " +
                      t("admin.ui.summary", {
                        n: number(d.placed),
                        d: number(d.delivered),
                        amount: amount(d.gross_paisa),
                      })
                    }
                    onFocus={() => select(d.day)}
                    onBlur={() => select(undefined)}
                    onMouseEnter={() => select(d.day)}
                    onClick={() => select(d.day)}
                    className="flex min-w-0 flex-1 items-end justify-center focus-visible:outline-offset-[-2px]"
                  >
                    <span
                      className={`w-3/4 max-w-10 rounded-t-sm ${d.day === selected ? "bg-brass-600" : d[metric] ? "bg-brand-700" : "bg-stone-300"}`}
                      style={{
                        height: d[metric] ? Math.max(3, (d[metric] * 100) / high) + "%" : "2px",
                      }}
                    />
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-xs text-stone-600">
                {days
                  .filter((_, i) => i === 0 || i === Math.floor(period / 2) || i === period - 1)
                  .map((d) => (
                    <span key={d.day}>{formatDay(d.day, lang)}</span>
                  ))}
              </div>
            </div>
          </div>
        </section>
      )}
      {!report.data && priority}
    </>
  );
}
