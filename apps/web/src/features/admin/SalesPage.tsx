import { useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Drawer } from "../../components/Drawer";
import { Icon } from "../../components/icons";
import type { AdminSaleOut } from "../../api/client";
import { formatDate, formatTime, kathmanduIsoDay } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { ThemePicker } from "../sales/ThemePicker";
import { suggestTheme } from "../sales/festivalCalendar";
import { type Theme } from "../sales/FestivalArt";
import { useSetTheme, saleName, useAdminSales, useSaveSale, useEndSale } from "../sales/api";

const filters = ["all", "running", "upcoming", "ended"] as const;
const tones = {
  running: "bg-juniper-50 text-juniper-800",
  upcoming: "bg-brass-50 text-stone-800",
  ended: "bg-stone-100 text-stone-700",
};
type Action = { kind: "create" } | { kind: "edit" | "manage" | "theme"; sale: AdminSaleOut };
export function SalesPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const sales = useAdminSales();
  const [action, setAction] = useState<Action | null>(null);
  const [status, setStatus] = useState<(typeof filters)[number]>("all");
  const [search, setSearch] = useState("");
  const [done, setDone] = useState("");
  const all = sales.data ?? [];
  const rows = all
    .filter(
      (s) =>
        (status === "all" || s.status === status) &&
        [s.name_en, s.name_ne].some((n) => n?.toLowerCase().includes(search.trim().toLowerCase())),
    )
    .sort(
      (a, b) =>
        filters.indexOf(a.status) - filters.indexOf(b.status) ||
        (a.status === "upcoming"
          ? Date.parse(a.starts_at) - Date.parse(b.starts_at)
          : Date.parse(b.ends_at) - Date.parse(a.ends_at)),
    );
  const close = () => setAction(null);
  const currentSale =
    action && action.kind !== "create"
      ? (all.find((s) => s.id === action.sale.id) ?? action.sale)
      : undefined;
  function complete(message: string) {
    setDone(message);
    close();
    setStatus("all");
    setSearch("");
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{t("admin.sales.title")}</h1>
        <button type="button" className="btn-primary" onClick={() => setAction({ kind: "create" })}>
          <Icon name="plus" />
          {t("admin.sales.create")}
        </button>
      </div>
      {done && (
        <p role="status" className="rounded-lg bg-juniper-50 px-3 py-2 text-juniper-800">
          {done}
        </p>
      )}
      {sales.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : sales.isError ? (
        <p role="alert">{t(cartErrorKey(sales.error))}</p>
      ) : (
        <div className="surface @container">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-stone-200 p-4">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {filters.map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={status === f}
                  onClick={() => setStatus(f)}
                  className="min-h-11 border-b-2 border-transparent text-sm font-medium text-stone-600 aria-pressed:border-brand-800 aria-pressed:text-brand-900"
                >
                  {t(`admin.sales.statuses.${f}`)}{" "}
                  <span className="ml-1 tabular-nums">
                    {formatNumber(
                      f === "all" ? all.length : all.filter((s) => s.status === f).length,
                      lang,
                    )}
                  </span>
                </button>
              ))}
            </div>
            <input
              className="field min-h-11 w-full @2xl:w-56"
              type="search"
              aria-label={t("admin.sales.search")}
              placeholder={t("admin.sales.search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {!rows.length ? (
            <p role="status" className="p-8 text-center text-stone-600">
              {t(all.length ? "admin.sales.noMatches" : "admin.sales.empty")}
            </p>
          ) : (
            <table
              className="panel-table w-full text-left text-sm"
              aria-label={t("admin.sales.tableLabel")}
            >
              <thead className="border-b border-stone-200 text-stone-600">
                <tr>
                  {(["name", "status", "starts", "ends", "actions"] as const).map((key) => (
                    <th key={key} className="p-4 font-semibold">
                      {t(`admin.sales.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {rows.map((sale) => {
                  const name = saleName(sale, lang);
                  const cancelled =
                    sale.status === "ended" &&
                    Date.parse(sale.ends_at) < Date.parse(sale.starts_at);
                  return (
                    <tr key={sale.id}>
                      <td className="max-w-72 p-4 wrap-anywhere">
                        <span className="font-semibold">{name}</span>
                        {sale.theme && sale.theme !== "classic" && (
                          <span className="block text-xs font-medium text-brand-800">
                            {t(`festival.names.${sale.theme}`)}
                          </span>
                        )}
                        {sale.offer_count != null && (
                          <p className="mt-1 text-sm font-normal text-stone-600">
                            {t("admin.sales.offers", { count: sale.offer_count })} ·{" "}
                            {t("catalog.sellers", { count: sale.seller_count })}
                          </p>
                        )}
                        {sale.status === "running" && sale.offer_count === 0 && (
                          <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-2 text-sm font-medium text-red-800">
                            {t("admin.sales.emptyRunning")}
                          </p>
                        )}
                      </td>
                      <td className="p-4" data-label={t("admin.sales.status")}>
                        <span
                          className={
                            "rounded-md px-2 py-1 text-xs font-semibold " + tones[sale.status]
                          }
                        >
                          {cancelled
                            ? t("admin.sales.cancelledStatus")
                            : t(`admin.sales.statuses.${sale.status}`)}
                        </span>
                      </td>
                      {(["starts", "ends"] as const).map((k) => {
                        if (cancelled && k === "starts")
                          return (
                            <td key={k} className="p-4" data-label={t("admin.sales.starts")}>
                              —
                            </td>
                          );
                        const stamp = k === "starts" ? sale.starts_at : sale.ends_at;
                        return (
                          <td
                            key={k}
                            className="p-4"
                            data-label={t(
                              cancelled ? "admin.sales.cancelledOn" : `admin.sales.${k}`,
                            )}
                          >
                            <time dateTime={stamp}>
                              {formatDate(stamp, lang)}{" "}
                              <span className="text-stone-600 @[52rem]:block">
                                {formatTime(stamp, lang)}
                              </span>
                            </time>
                          </td>
                        );
                      })}
                      <td className="p-4">
                        <button
                          type="button"
                          aria-label={t("admin.sales.manageLabel", { name })}
                          className="btn-secondary min-h-11 max-sm:w-full"
                          onClick={() => setAction({ kind: "manage", sale })}
                        >
                          {t("admin.sales.manage")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-600">
            {t("admin.sales.zone")}
          </p>
        </div>
      )}
      {action &&
        (action.kind === "theme" ? (
          <ThemeForm sale={currentSale ?? action.sale} close={close} complete={complete} />
        ) : action.kind === "manage" ? (
          <Manage
            sale={currentSale ?? action.sale}
            close={close}
            complete={complete}
            pickTheme={() => setAction({ kind: "theme", sale: action.sale })}
            edit={() => setAction({ kind: "edit", sale: action.sale })}
          />
        ) : (
          <SaleForm
            sale={action.kind === "edit" ? action.sale : undefined}
            close={close}
            complete={complete}
          />
        ))}
    </div>
  );
}

interface DialogProps {
  close: () => void;
  complete: (message: string) => void;
}

function Manage({
  sale,
  close,
  complete,
  edit,
  pickTheme,
}: DialogProps & { sale: AdminSaleOut; edit: () => void; pickTheme: () => void }) {
  const { t, i18n } = useTranslation();
  const name = saleName(sale, i18n.language);
  const [confirm, setConfirm] = useState(false);
  const end = useEndSale();
  const upcoming = sale.status === "upcoming";
  return (
    <Drawer centered title={name} close={close} busy={end.isPending}>
      <div className="grid gap-3 p-5">
        {confirm ? (
          <>
            <p>{t(upcoming ? "admin.sales.cancelNote" : "admin.sales.endNote", { name })}</p>
            <button
              type="button"
              className="btn-danger"
              disabled={end.isPending}
              onClick={() =>
                end.mutate(sale.id, {
                  onSuccess: () =>
                    complete(t(upcoming ? "admin.sales.cancelled" : "admin.sales.ended", { name })),
                })
              }
            >
              {t(upcoming ? "admin.sales.confirmCancel" : "admin.sales.confirmEnd")}
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={end.isPending}
              onClick={() => setConfirm(false)}
            >
              {t("admin.sales.keep")}
            </button>
          </>
        ) : (
          <>
            <Link className="btn-primary" to={"/sale/" + sale.slug}>
              {t("admin.sales.preview")}
            </Link>
            {sale.status !== "ended" && (
              <button className="btn-secondary" type="button" onClick={pickTheme}>
                {t("festival.change")}
              </button>
            )}
            {upcoming && (
              <button type="button" className="btn-secondary" onClick={edit}>
                {t("admin.sales.edit")}
              </button>
            )}
            {sale.status !== "ended" && (
              <button
                type="button"
                className="btn-ghost text-madder-700"
                onClick={() => setConfirm(true)}
              >
                {t(upcoming ? "admin.sales.cancel" : "admin.sales.end")}
              </button>
            )}
          </>
        )}
        {end.isError && (
          <p role="alert" className="text-red-700">
            {t(cartErrorKey(end.error))}
          </p>
        )}
      </div>
    </Drawer>
  );
}

function ThemeForm({ sale, close, complete }: DialogProps & { sale: AdminSaleOut }) {
  const { t, i18n } = useTranslation();
  const save = useSetTheme(sale.id);
  const [theme, setTheme] = useState<Theme>(sale.theme ?? "classic");
  const title = saleName(sale, i18n.language);
  return (
    <Drawer title={t("festival.change")} close={close} busy={save.isPending}>
      <div className="p-5">
        <ThemePicker
          value={theme}
          onChange={setTheme}
          title={title}
          period={{ start: kathmanduIsoDay(sale.starts_at), end: kathmanduIsoDay(sale.ends_at) }}
        />
      </div>
      <div className="sticky bottom-0 z-10 border-t border-stone-200 bg-white p-4">
        {save.isError && (
          <p role="alert" className="mb-3 text-sm text-red-700">
            {t(cartErrorKey(save.error))}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <button type="button" disabled={save.isPending} className="btn-secondary" onClick={close}>
            {t("common.cancel")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={save.isPending || sale.status === "ended" || theme === sale.theme}
            onClick={() =>
              save.mutate(theme, {
                onSuccess: () => complete(t("festival.saved", { name: title })),
              })
            }
          >
            {t("festival.apply")}
          </button>
        </div>
      </div>
    </Drawer>
  );
}

/** A timestamp as a datetime-local value in Nepal time. The hour needs two digits ("06:00"):
 * "6:00" is not a valid value, and the field would show nothing. */
function nepalInput(iso?: string) {
  return iso ? kathmanduIsoDay(iso) + "T" + formatTime(iso, "en").padStart(5, "0") : "";
}
/** The sale's first and last Nepal day from the two fields, once both hold a valid order. */
function periodOf(dates: { starts: string; ends: string }) {
  const [start, end] = [dates.starts.slice(0, 10), dates.ends.slice(0, 10)];
  return start.length === 10 && end.length === 10 && start <= end ? { start, end } : undefined;
}
function SaleForm({ sale, close, complete }: DialogProps & { sale?: AdminSaleOut }) {
  const { t } = useTranslation();
  const save = useSaveSale(sale?.id);
  const [theme, setTheme] = useState<Theme>(sale?.theme ?? "classic");
  const [title, setTitle] = useState(sale?.name_en ?? "");
  const [dates, setDates] = useState(() => ({
    starts: nepalInput(sale?.starts_at),
    ends: nepalInput(sale?.ends_at),
  }));
  // A new sale follows its dates to the nearest festival's theme until the admin picks one;
  // an edited sale keeps the theme it has.
  const [picked, setPicked] = useState(Boolean(sale));
  function changeDate(key: "starts" | "ends", value: string) {
    const next = { ...dates, [key]: value };
    setDates(next);
    if (picked) return;
    const period = periodOf(next);
    setTheme((period && suggestTheme(period.start, period.end)?.theme) || "classic");
  }
  const [problem, setProblem] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (field: string) => String(data.get(field) ?? "").trim();
    const start = new Date(read("starts") + "+05:45");
    const end = new Date(read("ends") + "+05:45");
    if (read("nameEn").length < 2 || isNaN(start.getTime()) || isNaN(end.getTime()))
      return setProblem(t("admin.sales.incomplete"));
    if (end <= start) return setProblem(t("admin.sales.endBeforeStart"));
    if (end.getTime() - start.getTime() > 31 * 86400000)
      return setProblem(t("admin.sales.tooLong"));
    if (end.getTime() <= Date.now() || (sale && start.getTime() <= Date.now()))
      return setProblem(t("admin.sales.past"));
    setProblem("");
    save.mutate(
      {
        theme,
        name_en: read("nameEn"),
        name_ne: read("nameNe") || null,
        starts_at: start.toISOString(),
        ends_at: end.toISOString(),
      },
      {
        onSuccess: (s) =>
          complete(t(sale ? "admin.sales.updated" : "admin.sales.created", { name: s.name_en })),
      },
    );
  }
  return (
    <Drawer
      title={t(sale ? "admin.sales.edit" : "admin.sales.new")}
      close={close}
      busy={save.isPending}
    >
      <form noValidate onSubmit={submit} className="flex min-h-[calc(100dvh-4rem)] flex-col">
        <div className="grid gap-5 p-5">
          {(["nameEn", "nameNe", "starts", "ends"] as const).map((key) => {
            const date = key === "starts" || key === "ends";
            const value = {
              nameEn: sale?.name_en,
              nameNe: sale?.name_ne,
              starts: nepalInput(sale?.starts_at),
              ends: nepalInput(sale?.ends_at),
            }[key];
            const onChange =
              key === "nameEn"
                ? (e: ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)
                : date
                  ? (e: ChangeEvent<HTMLInputElement>) => changeDate(key, e.target.value)
                  : undefined;
            return (
              <label key={key} className="min-w-0 space-y-2 text-sm font-medium">
                <span className="block">{t(`admin.sales.${key}`)}</span>
                <input
                  className="field w-full min-w-0"
                  name={key}
                  onChange={onChange}
                  type={date ? "datetime-local" : "text"}
                  lang={key === "nameNe" ? "ne" : undefined}
                  defaultValue={value ?? ""}
                  maxLength={date ? undefined : 80}
                  required={key !== "nameNe"}
                />
              </label>
            );
          })}
          <p className="text-sm text-stone-600">{t("admin.sales.zone")}</p>
          <ThemePicker
            value={theme}
            onChange={(next) => {
              setPicked(true);
              setTheme(next);
            }}
            title={title}
            period={periodOf(dates)}
          />
          <p className="border-t border-stone-200 pt-4 text-sm leading-relaxed text-stone-600">
            {t("admin.sales.intro")}
          </p>
        </div>
        <div className="sticky bottom-0 mt-auto border-t border-stone-200 bg-white p-5">
          {(problem || save.isError) && (
            <p role="alert" className="mb-3 text-sm text-red-700">
              {problem || t(cartErrorKey(save.error))}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="btn-secondary"
              disabled={save.isPending}
              onClick={close}
            >
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn-primary" disabled={save.isPending}>
              {t(sale ? "admin.sales.save" : "admin.sales.create")}
            </button>
          </div>
        </div>
      </form>
    </Drawer>
  );
}
