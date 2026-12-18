import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useCurrentSales, saleName } from "./api";
import { FestivalMotion } from "./FestivalMotion";
import { themes } from "./FestivalArt";
import { Countdown } from "./Countdown";

/** The home page's festival sale banner (N9). Cartmandu's own event, never an ad slot. A running
 * sale comes before an upcoming one. */
export function SaleBanner() {
  const { t, i18n } = useTranslation();
  const sales = useCurrentSales().data ?? [];
  const sale = sales.find((s) => s.status === "running") ?? sales[0];
  if (!sale || sale.status === "ended") return null;
  const running = sale.status === "running";
  const name = saleName(sale, i18n.language);
  const theme = running ? (sale.theme ?? "classic") : "classic";
  const decorated = theme !== "classic";

  return (
    <section
      aria-labelledby="sale-banner-heading"
      data-theme={theme}
      style={{ backgroundColor: themes[theme] }}
      className={
        "rounded-2xl px-5 py-5 text-white sm:px-7 " +
        (decorated
          ? "festival-scene space-y-3"
          : "flex flex-wrap items-center justify-between gap-4")
      }
    >
      <FestivalMotion theme={theme} />
      <div className={"space-y-1 wrap-anywhere " + (decorated ? "festival-copy" : "")}>
        <h2 id="sale-banner-heading" className="text-2xl leading-snug font-bold">
          {name}
        </h2>
        <p className="flex flex-wrap items-baseline gap-x-2 text-brand-100">
          <span>{t(running ? "sale.endsIn" : "sale.startsIn")}</span>
          <Countdown
            to={running ? sale.ends_at : sale.starts_at}
            className="font-display text-xl font-semibold text-white"
          />
        </p>
      </div>
      <Link
        to={`/sale/${sale.slug}`}
        className="inline-flex min-h-11 items-center rounded-lg bg-brass-200 px-5 font-semibold text-stone-900 hover:bg-white"
      >
        {t(running ? "sale.shop" : "sale.preview")}
      </Link>
    </section>
  );
}
