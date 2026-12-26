import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Loading } from "../../components/Skeletons";
import { usePageSize } from "../../hooks/useColumns";
import { cartErrorKey } from "../cart/errors";
import { CampaignLinks, OfferFilters } from "../sales/OfferFilters";
import { PAGE_SIZE, useCategories, useDeals, useProducts, type DealSort } from "./api";
import { CardGrid } from "./CardGrid";
import { DealCard } from "./DealCard";
import { ProductCard } from "./ProductCard";
import { SkeletonCards } from "./SkeletonCards";

/** With fewer cards than this (two rows), things below their printed price fill the page. */
const ENOUGH = 8;
const LEAST_BELOW_PRINTED = 10; // percent

/**
 * Real deals (Nepal roadmap N8): today's price at least 10% below the offer's own 30-day median.
 * A discount from the printed MRP alone never counts. Prices don't fall every day, so smaller
 * drops and things well below the MRP follow, each under a heading that says what they are.
 */
export function DealsPage() {
  const { t } = useTranslation();
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<DealSort>("discount");
  const categories = useCategories();
  const filters = { category: category || undefined, sort };
  const pageSize = usePageSize(PAGE_SIZE, "page");
  const deals = useDeals(filters, pageSize);
  const smaller = useDeals({ ...filters, drop: "small" }, pageSize);
  const items = deals.data?.pages.flatMap((p) => p.items) ?? [];
  const drops = smaller.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="sm:space-y-1">
        <h1 className="text-3xl leading-tight font-bold sm:text-4xl">{t("deals.title")}</h1>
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
      {deals.isPending || smaller.isPending ? (
        <Loading>
          <SkeletonCards />
        </Loading>
      ) : deals.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(deals.error))}
        </p>
      ) : (
        <>
          {items.length > 0 ? (
            <Cards list={deals}>
              {items.map((d) => (
                <DealCard key={d.offer_id} deal={d} />
              ))}
            </Cards>
          ) : (
            <p className="surface px-4 py-4 text-pretty text-stone-700 sm:px-6">
              {t(category ? "deals.emptyCategory" : "deals.empty")}
            </p>
          )}
          {drops.length > 0 && (
            <Part id="smaller-drops" title={t("deals.smaller")} intro={t("deals.smallerIntro")}>
              <Cards list={smaller}>
                {drops.map((d) => (
                  <DealCard key={d.offer_id} deal={d} />
                ))}
              </Cards>
            </Part>
          )}
          {items.length + drops.length < ENOUGH && (
            <BelowPrintedPrice
              filters={filters}
              shown={new Set([...items, ...drops].map((d) => d.product.id))}
            />
          )}
        </>
      )}
    </div>
  );
}

function BelowPrintedPrice({
  filters,
  shown,
}: {
  filters: { category?: string; sort: DealSort };
  shown: Set<string>;
}) {
  const { t } = useTranslation();
  const list = useProducts(
    { ...filters, minDiscount: LEAST_BELOW_PRINTED },
    usePageSize(PAGE_SIZE, "page"),
  );
  const products = list.data?.pages.flatMap((p) => p.items).filter((p) => !shown.has(p.id)) ?? [];
  if (!list.isPending && products.length === 0) return null;
  return (
    <Part id="below-printed" title={t("deals.printed")} intro={t("deals.printedIntro")}>
      {list.isPending ? (
        <Loading>
          <SkeletonCards />
        </Loading>
      ) : (
        <Cards list={list}>
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </Cards>
      )}
    </Part>
  );
}

function Part(props: { id: string; title: string; intro: string; children: ReactNode }) {
  return (
    <section aria-labelledby={props.id} className="space-y-4 pt-6">
      <div className="space-y-1">
        <h2 id={props.id} className="text-xl leading-snug font-bold text-stone-900 sm:text-2xl">
          {props.title}
        </h2>
        <p className="max-w-[65ch] text-pretty text-stone-700">{props.intro}</p>
      </div>
      {props.children}
    </section>
  );
}

interface MorePages {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}

/** The cards that have come so far, and a button while there are more. */
function Cards({ list, children }: { list: MorePages; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <CardGrid>{children}</CardGrid>
      {list.hasNextPage && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => void list.fetchNextPage()}
            disabled={list.isFetchingNextPage}
            className="btn-secondary"
          >
            {t("catalog.loadMore")}
          </button>
        </div>
      )}
    </>
  );
}
