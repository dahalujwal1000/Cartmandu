import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { ProductSummary } from "../../api/client";
import { categoryName, type DealSort } from "../catalog/api";
import { saleName, useCurrentSales } from "./api";
import { themes } from "./FestivalArt";
import { Countdown } from "./Countdown";

export function CampaignLinks() {
  const { t, i18n } = useTranslation();
  // Only sales with something to buy: an empty sale page is a dead end.
  const events =
    useCurrentSales().data?.filter((e) => e.status !== "ended" && e.available_offers > 0) ?? [];
  if (!events.length) return null;
  return (
    <nav aria-label={t("admin.sales.title")} className="grid gap-2 text-white">
      {events.map((event) => {
        const live = event.status === "running";
        return (
          <Link
            key={event.id}
            to={"/sale/" + event.slug}
            style={{ backgroundColor: themes[event.theme ?? "classic"] }}
            className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-xl px-5 py-4 hover:text-brass-200"
          >
            <span className="font-display text-lg font-semibold wrap-anywhere">
              {saleName(event, i18n.language)} →
            </span>
            <span className="text-sm text-brand-100">
              {t(live ? "sale.endsIn" : "sale.startsIn")}{" "}
              <Countdown
                className="font-semibold text-white"
                to={live ? event.ends_at : event.starts_at}
              />
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export function OfferFilters({
  categories,
  category,
  onCategory,
  sort,
  onSort,
}: {
  categories: ProductSummary["category"][];
  category: string;
  onCategory: (value: string) => void;
  sort: DealSort;
  onSort: (sort: DealSort) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-stone-300 pb-3">
      <p className="w-full text-sm text-stone-600 lg:order-1 lg:w-auto">{t("sale.delivery")}</p>
      <select
        aria-label={t("nav.allCategories")}
        className="field min-h-11 min-w-0 flex-1 truncate sm:max-w-64"
        value={category}
        onChange={(e) => onCategory(e.target.value)}
      >
        <option value="">{t("nav.allCategories")}</option>
        {categories.map((c) => (
          <option key={c.slug} value={c.slug}>
            {categoryName(c, i18n.language)}
          </option>
        ))}
      </select>
      <label className="flex min-w-0 flex-1 items-center justify-end gap-2 text-sm lg:order-2 lg:max-w-72">
        <span className="whitespace-nowrap text-stone-600 max-sm:sr-only">
          {t("catalog.sortBy")}
        </span>
        <select
          className="field min-h-11 min-w-0 truncate max-sm:w-full sm:max-w-56"
          value={sort}
          onChange={(e) => onSort(e.target.value as DealSort)}
        >
          <option value="discount">{t("sale.highest")}</option>
          <option value="price_asc">{t("sale.lowFirst")}</option>
          <option value="price_desc">{t("sale.highFirst")}</option>
        </select>
      </label>
    </div>
  );
}
