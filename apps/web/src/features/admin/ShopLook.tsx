import { useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import type { ShopLook } from "../../api/client";
import { Drawer } from "../../components/Drawer";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { themes, type Theme } from "../sales/FestivalArt";
import { nextFestival, nextLooks, type FestivalTheme } from "../sales/festivalCalendar";
import { useSetShopLook, useShopLook } from "../sales/shopLook";
import { ThemeSwatches } from "../sales/ThemeSwatches";
import { adminErrorKey } from "./errors";

/** How many of the calendar's next looks the form lists. */
const LISTED = 4;
const FESTIVALS = (Object.keys(themes) as Theme[]).filter(
  (theme): theme is FestivalTheme => theme !== "classic",
);

/** A choice as the form and the audit log name it. */
export function lookName(look: ShopLook, t: TFunction): string {
  if (look === "calendar" || look === "classic") return t(`admin.look.${look}`);
  return t(`festival.names.${look}`);
}

/** What the shop wears under this choice: "Follows the calendar: Christmas until Fri 25 Dec." */
function describe(look: ShopLook, today: string, t: TFunction, language: string): string {
  if (look === "classic") return t("admin.look.off");
  if (look !== "calendar") return t("admin.look.fixed", { festival: lookName(look, t) });
  const [next] = nextLooks(today, 1);
  if (!next) return t("admin.look.calendarNone");
  const worn = next.from <= today;
  return t(worn ? "admin.look.calendarNow" : "admin.look.calendarNext", {
    festival: lookName(next.festival.theme, t),
    date: formatDay(worn ? next.to : next.from, language),
  });
}

/** The festival look of the whole shop (ADR 0038), on top of the sales it no longer depends on. */
export function ShopLookRow({ onSaved }: { onSaved: (message: string) => void }) {
  const { t, i18n } = useTranslation();
  const look = useShopLook();
  const [open, setOpen] = useState(false);
  const says = (choice: ShopLook) =>
    describe(choice, kathmanduIsoDay(new Date()), t, i18n.language);
  return (
    <section
      aria-labelledby="shop-look"
      className="surface flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:px-5"
    >
      <div className="min-w-0 flex-1 basis-64 space-y-0.5">
        <h2 id="shop-look" className="font-semibold text-stone-900">
          {t("admin.look.title")}
        </h2>
        {look.isError ? (
          <p role="alert" className="text-red-700">
            {t(adminErrorKey(look.error))}
          </p>
        ) : (
          <p className="text-pretty text-stone-700">
            {look.data ? says(look.data) : t("common.loading")}
          </p>
        )}
      </div>
      <button
        type="button"
        className="btn-secondary max-sm:w-full"
        disabled={!look.data}
        onClick={() => setOpen(true)}
      >
        {t("admin.look.change")}
      </button>
      {open && look.data && (
        <LookForm
          current={look.data}
          close={() => setOpen(false)}
          saved={(choice) => {
            setOpen(false);
            onSaved(t("admin.look.saved", { look: says(choice) }));
          }}
        />
      )}
    </section>
  );
}

function LookForm({
  current,
  close,
  saved,
}: {
  current: ShopLook;
  close: () => void;
  saved: (look: ShopLook) => void;
}) {
  const { t, i18n } = useTranslation();
  const [look, setLook] = useState(current);
  const save = useSetShopLook();
  const today = kathmanduIsoDay(new Date());
  const day = (date: string) => formatDay(date, i18n.language);
  const choice = (value: "calendar" | "classic") => (
    <label className="flex cursor-pointer gap-3 rounded-lg border border-stone-300 p-3.5 has-[:checked]:border-brand-800 has-[:checked]:ring-1 has-[:checked]:ring-brand-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2">
      <input
        type="radio"
        name="look"
        value={value}
        checked={look === value}
        onChange={() => setLook(value)}
        className="mt-1 size-4 shrink-0 accent-brand-800"
      />
      <span className="min-w-0 space-y-1">
        <span className="block font-medium text-stone-900">{t(`admin.look.${value}`)}</span>
        <span className="block text-sm text-stone-600">{t(`admin.look.${value}Hint`)}</span>
      </span>
    </label>
  );
  return (
    <Drawer
      title={t("admin.look.title")}
      close={close}
      busy={save.isPending}
      footer={
        <>
          {save.isError && (
            <p role="alert" className="mb-3 text-sm text-red-700">
              {t(adminErrorKey(save.error))}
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
            <button
              type="button"
              className="btn-primary"
              disabled={save.isPending || look === current}
              onClick={() => save.mutate(look, { onSuccess: () => saved(look) })}
            >
              {t("admin.look.save")}
            </button>
          </div>
        </>
      }
    >
      <div className="space-y-3 p-5">
        <p className="text-sm text-pretty text-stone-600">{t("admin.look.intro")}</p>
        {choice("calendar")}
        <ul className="space-y-1 pl-11 text-sm text-stone-700">
          {nextLooks(today, LISTED).map((next) => (
            <li key={next.from}>
              {t(next.from === next.to ? "admin.look.oneDay" : "admin.look.period", {
                festival: lookName(next.festival.theme, t),
                from: day(next.from),
                to: day(next.to),
              })}
            </li>
          ))}
        </ul>
        {choice("classic")}
        <fieldset className="min-w-0 space-y-2 pt-2">
          <legend className="font-medium text-stone-900">{t("admin.look.festival")}</legend>
          <ThemeSwatches
            group="look"
            choices={FESTIVALS}
            value={look === "calendar" ? null : look}
            onChange={setLook}
            note={(theme) => {
              const next = theme === "classic" ? undefined : nextFestival(theme, today);
              return next && day(next.from);
            }}
          />
        </fieldset>
      </div>
    </Drawer>
  );
}
