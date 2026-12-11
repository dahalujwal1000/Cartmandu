import { useTranslation } from "react-i18next";

import { cartErrorKey } from "../cart/errors";
import { useDeals } from "./api";
import { DealNote } from "./DealNote";
import { ProductCard } from "./ProductCard";

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

/** Real deals (Nepal roadmap N8): today's price at least 10% below the offer's own 30-day
 * median. A discount from the printed MRP alone never counts. */
export function DealsPage() {
  const { t } = useTranslation();
  const deals = useDeals();
  const items = deals.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="mx-auto max-w-[1180px] space-y-6 px-4 py-6 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-bold sm:text-4xl">{t("deals.title")}</h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("deals.intro")}</p>
      </div>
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
          {t("deals.empty")}
        </p>
      ) : (
        <>
          <ul className={GRID}>
            {items.map((d) => (
              <ProductCard key={d.product.id} product={d.product} footer={<DealNote deal={d} />} />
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
