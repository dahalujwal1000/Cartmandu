import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { AdminSaleOut } from "../../api/client";
import { Drawer } from "../../components/Drawer";
import i18n from "../../i18n";
import { formatTime, kathmanduIsoDay } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { saleName, useDressSale, useEndSale, useSaveSale } from "../sales/api";
import type { Theme } from "../sales/FestivalArt";
import { suggestTheme } from "../sales/festivalCalendar";
import { ThemePicker } from "../sales/ThemePicker";

interface DialogProps {
  close: () => void;
  complete: (message: string) => void;
}

export function ManageSale({
  sale,
  close,
  complete,
  edit,
  pickTheme,
}: DialogProps & { sale: AdminSaleOut; edit: () => void; pickTheme: () => void }) {
  const { t, i18n: reader } = useTranslation();
  const name = saleName(sale, reader.language);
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

interface Names {
  en: string;
  ne: string;
}
/** Shorter than this is no name (the API's own limit). */
const SHORTEST_NAME = 2;

/** "Holi Sale" in both languages. Classic is no festival, so it suggests nothing; neither does a
 * language whose words did not arrive (app/laterPages.ts fetches them with this page). */
function festivalNames(theme: Theme): Names {
  const name = (language: string) => {
    if (theme === "classic" || !i18n.hasResourceBundle(language, "translation")) return "";
    const t = i18n.getFixedT(language);
    return t("admin.sales.suggestedName", { festival: t(`festival.names.${theme}`) });
  };
  return { en: name("en"), ne: name("ne") };
}

/** The names under a new theme: they follow it, in each language the admin has not written. */
function renamed(names: Names, before: Theme, next: Theme): Names {
  const [old, own] = [festivalNames(before), festivalNames(next)];
  const follow = (key: keyof Names) => (names[key] === old[key] ? own[key] : names[key]);
  return { en: follow("en"), ne: follow("ne") };
}

/** The sale's name in both languages, with the festival's own a tap away. */
function NameFields({
  names,
  onChange,
  theme,
}: {
  names: Names;
  onChange: (names: Names) => void;
  theme: Theme;
}) {
  const { t } = useTranslation();
  const festival = festivalNames(theme);
  const fits = names.en.trim() === festival.en && names.ne.trim() === festival.ne;
  return (
    <>
      {(["en", "ne"] as const).map((language) => (
        <label key={language} className="min-w-0 space-y-2 text-sm font-medium">
          <span className="block">
            {t(language === "en" ? "admin.sales.nameEn" : "admin.sales.nameNe")}
          </span>
          <input
            className="field w-full min-w-0"
            lang={language}
            value={names[language]}
            onChange={(e) => onChange({ ...names, [language]: e.target.value })}
            maxLength={80}
            required={language === "en"}
          />
        </label>
      ))}
      {theme !== "classic" && names.en.trim() && !fits && (
        <button
          type="button"
          className="btn-secondary justify-self-start"
          onClick={() => onChange(festival)}
        >
          {t("admin.sales.useName", { name: festival.en })}
        </button>
      )}
    </>
  );
}

/** A sale's name and artwork: what can still change once it runs. */
export function ThemeForm({ sale, close, complete }: DialogProps & { sale: AdminSaleOut }) {
  const { t, i18n: reader } = useTranslation();
  const save = useDressSale(sale.id);
  const before = { en: sale.name_en, ne: sale.name_ne ?? "" };
  const [theme, setTheme] = useState<Theme>(sale.theme ?? "classic");
  const [names, setNames] = useState<Names>(before);
  const [nameless, setNameless] = useState(false);
  const same = theme === sale.theme && names.en === before.en && names.ne === before.ne;
  function submit(event: FormEvent) {
    event.preventDefault();
    const name = names.en.trim();
    setNameless(name.length < SHORTEST_NAME);
    if (name.length < SHORTEST_NAME) return;
    save.mutate(
      { theme, name_en: name, name_ne: names.ne.trim() },
      { onSuccess: (s) => complete(t("admin.sales.updated", { name: s.name_en })) },
    );
  }
  return (
    <Drawer title={t("festival.change")} close={close} busy={save.isPending}>
      <form noValidate onSubmit={submit}>
        <div className="grid gap-5 p-5">
          <NameFields names={names} onChange={setNames} theme={theme} />
          <ThemePicker
            value={theme}
            onChange={(next) => {
              setTheme(next);
              setNames(renamed(names, theme, next));
            }}
            title={saleName({ name_en: names.en, name_ne: names.ne }, reader.language)}
            period={{ start: kathmanduIsoDay(sale.starts_at), end: kathmanduIsoDay(sale.ends_at) }}
          />
        </div>
        <div className="sticky bottom-0 z-10 border-t border-stone-200 bg-white p-4">
          {(nameless || save.isError) && (
            <p role="alert" className="mb-3 text-sm text-red-700">
              {t(nameless ? "admin.sales.nameNeeded" : cartErrorKey(save.error))}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={save.isPending}
              className="btn-secondary"
              onClick={close}
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={save.isPending || sale.status === "ended" || same}
            >
              {t("admin.sales.save")}
            </button>
          </div>
        </div>
      </form>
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
export function SaleForm({ sale, close, complete }: DialogProps & { sale?: AdminSaleOut }) {
  const { t, i18n: reader } = useTranslation();
  const save = useSaveSale(sale?.id);
  const [theme, setTheme] = useState<Theme>(sale?.theme ?? "classic");
  const [names, setNames] = useState<Names>({ en: sale?.name_en ?? "", ne: sale?.name_ne ?? "" });
  const [dates, setDates] = useState(() => ({
    starts: nepalInput(sale?.starts_at),
    ends: nepalInput(sale?.ends_at),
  }));
  // A new sale follows its dates to the nearest festival's theme until the admin picks one;
  // an edited sale keeps the theme it has.
  const [picked, setPicked] = useState(Boolean(sale));
  function wear(next: Theme) {
    setTheme(next);
    setNames(renamed(names, theme, next));
  }
  function changeDate(key: "starts" | "ends", value: string) {
    const next = { ...dates, [key]: value };
    setDates(next);
    if (picked) return;
    const period = periodOf(next);
    wear((period && suggestTheme(period.start, period.end)?.theme) || "classic");
  }
  const [problem, setProblem] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (field: string) => String(data.get(field) ?? "").trim();
    const start = new Date(read("starts") + "+05:45");
    const end = new Date(read("ends") + "+05:45");
    const name = names.en.trim();
    if (name.length < SHORTEST_NAME || isNaN(start.getTime()) || isNaN(end.getTime()))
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
        name_en: name,
        name_ne: names.ne.trim() || null,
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
          <NameFields names={names} onChange={setNames} theme={theme} />
          {(["starts", "ends"] as const).map((key) => (
            <label key={key} className="min-w-0 space-y-2 text-sm font-medium">
              <span className="block">{t(`admin.sales.${key}`)}</span>
              <input
                className="field w-full min-w-0"
                name={key}
                type="datetime-local"
                defaultValue={dates[key]}
                onChange={(e) => changeDate(key, e.target.value)}
                required
              />
            </label>
          ))}
          <p className="text-sm text-stone-600">{t("admin.sales.zone")}</p>
          <ThemePicker
            value={theme}
            onChange={(next) => {
              setPicked(true);
              wear(next);
            }}
            title={saleName({ name_en: names.en, name_ne: names.ne }, reader.language)}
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
