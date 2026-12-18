import { useTranslation } from "react-i18next";

import { cartErrorKey } from "../cart/errors";
import { useDeals, useCategories, type DealSort } from "./api";
import { DealCard } from "./DealCard";
import { useState } from "react";
import { CampaignLinks, OfferFilters } from "../sales/OfferFilters";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

/** Real deals (Nepal roadmap N8): today's price at least 10% below the offer's own 30-day
 * median. A discount from the printed MRP alone never counts. */
export function DealsPage() {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<DealSort>("discount");
  const categories = useCategories();
  const deals = useDeals(undefined, category || undefined, sort);
  const items = deals.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">{t("deals.title")}</h1>
        <details>
          <summary className="cursor-pointer py-3 text-sm font-semibold text-brand-700">
            {t("shopUI.deals")}
          </summary>
          <p className="max-w-[65ch] text-pretty text-stone-700">{t("deals.intro")}</p>
        </details>
      </div>
      <CampaignLinks />
      <OfferFilters
        categories={categories.data ?? []}
        category={category}
        onCategory={setCategory}
        sort={sort}
        onSort={setSort}
      />
      {deals.isPending ? (
        <div aria-busy="true" className="h-60 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : deals.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(deals.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-pretty text-stone-600">
          {t(category ? "sale.noCategory" : "deals.empty")}
        </p>
      ) : (
        <>
          <ul className={GRID}>
            {items.map((d) => (
              <DealCard key={d.offer_id} deal={d} />
            ))}
          </ul>
          {deals.hasNextPage && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => void deals.fetchNextPage()}
                disabled={deals.isFetchingNextPage}
                className="btn-secondary"
              >
                {t("catalog.loadMore")}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
