import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Category, DealItem, ProductSummary } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { cartErrorKey } from "../cart/errors";
import { categoryName, useDeals, useProducts } from "./api";
import { CategoryIcon } from "./categoryLook";
import { ProductImage } from "./ProductImage";
import { SeeAlso } from "./SeeAlso";

/** Two tiles in a row on a phone; with large text they go one below the other. */
export const TILES =
  "grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.25rem),1fr))] gap-x-2.5 gap-y-3.5 sm:grid-cols-4 sm:gap-x-4 sm:gap-y-5 lg:grid-cols-6";

const TILE =
  "press group block rounded-xl focus-visible:outline-offset-2 active:bg-stone-100 [&_h3]:mt-1.5 [&_h3]:text-sm [&_h3]:leading-5 [&_h3]:font-semibold [&_h3]:text-stone-900";

/** Whole rows: two on a phone and one on a computer, or twice as many without parts above them. */
function useRows() {
  return useMediaQuery("(width >= 64rem)", false)
    ? { newest: 6, alone: 12 }
    : { newest: 4, alone: 8 };
}

/** The right side of the page: the name, the way to all of it, and what is in it. */
function Shelf(props: { name: string; to: string; count?: number; children: ReactNode }) {
  const { t } = useTranslation();
  const { count } = props;
  return (
    <section
      aria-labelledby="chosen"
      className="min-w-0 space-y-3 px-3 pt-1.5 pb-6 sm:space-y-4 sm:px-6 sm:pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2
          id="chosen"
          className="min-w-0 py-1 text-xl leading-snug font-bold wrap-break-word text-stone-900 sm:text-2xl"
        >
          {props.name}
        </h2>
        <Link
          to={props.to}
          aria-describedby="chosen"
          className="press inline-flex min-h-11 items-center rounded text-sm font-semibold whitespace-nowrap text-brand-700 hover:underline"
        >
          {count == null ? t("categoryPage.seeAll") : t("categoryPage.seeAllCount", { count })}
        </Link>
      </div>
      {props.children}
    </section>
  );
}

/** How much is in a category. A server from before version 2.7.0 of the app doesn't say it. */
const countOf = (category: Category): number | undefined => category.product_count;

export function CategoryShelf({ category }: { category: Category }) {
  const { t, i18n } = useTranslation();
  const limit = useRows().newest;
  const newest = useProducts({ category: category.slug, sort: "newest" }, limit);
  const products = newest.data?.pages[0]?.items.slice(0, limit) ?? [];
  const name = categoryName(category, i18n.language);
  const title = t("categoryPage.newIn", { name });
  const parts = [...(category.children ?? [])].sort(
    (a, b) => (countOf(b) ?? 0) - (countOf(a) ?? 0),
  );
  return (
    <Shelf name={name} to={`/c/${category.slug}`} count={countOf(category)}>
      {parts.length > 0 && (
        <ul aria-label={t("categoryPage.subcategories", { name })} className={TILES}>
          {parts.map((part) => (
            <li key={part.slug}>
              <PartTile part={part} main={category} />
            </li>
          ))}
        </ul>
      )}
      <SeeAlso slug={category.slug} />
      {/* Nobody misses new products that did not load: the parts are what the page is for. */}
      {(newest.isPending || products.length > 0) && (
        <>
          <h3
            className={`text-base leading-snug font-semibold text-stone-900 ${parts.length > 0 ? "border-t border-stone-200 pt-4" : ""}`}
          >
            {title}
          </h3>
          {newest.isPending ? (
            <WaitingTiles count={limit} />
          ) : (
            <ul aria-label={title} className={TILES}>
              {products.map((product) => (
                <ProductTile key={product.id} product={product} />
              ))}
            </ul>
          )}
        </>
      )}
    </Shelf>
  );
}

/** One part of a category: its icon, its name and how much is in it. */
function PartTile({ part, main }: { part: Category; main: Category }) {
  const { t, i18n } = useTranslation();
  const count = countOf(part);
  return (
    <Link to={`/c/${part.slug}`} className={TILE}>
      <div className="grid h-18 place-items-center rounded-xl bg-cream-200 text-brass-800 transition-colors duration-150 group-hover:bg-stone-200 sm:h-24">
        <CategoryIcon slug={part.slug} main={main.slug} className="size-7 sm:size-8" />
      </div>
      <h3 className="wrap-break-word">{categoryName(part, i18n.language)}</h3>
      {count != null && (
        <span className="text-xs text-stone-600">{t("orders.items", { count })}</span>
      )}
    </Link>
  );
}

export function DealShelf() {
  const { t } = useTranslation();
  const limit = useRows().alone;
  const deals = useDeals({}, limit);
  const items = deals.data?.pages[0]?.items.slice(0, limit);
  return (
    <Shelf name={t("nav.deals")} to="/deals">
      <Products list={deals} count={limit} nothing={t("deals.empty")}>
        {items?.map((deal) => (
          <ProductTile key={deal.offer_id} product={deal.product} deal={deal} />
        ))}
      </Products>
    </Shelf>
  );
}

export function EverythingShelf() {
  const { t } = useTranslation();
  const limit = useRows().alone;
  const newest = useProducts({ sort: "newest" }, limit);
  const items = newest.data?.pages[0]?.items.slice(0, limit);
  return (
    <Shelf name={t("catalog.allProducts")} to="/products">
      <Products list={newest} count={limit} nothing={t("categoryPage.empty")}>
        {items?.map((product) => (
          <ProductTile key={product.id} product={product} />
        ))}
      </Products>
    </Shelf>
  );
}

/** Products that are all there is on the right side, so it says what is wrong with them. */
function Products(props: {
  list: Pick<UseInfiniteQueryResult, "isPending" | "isError" | "error" | "refetch">;
  count: number;
  nothing: string;
  children?: ReactNode[];
}) {
  const { t } = useTranslation();
  const { list, children } = props;
  if (list.isPending) return <WaitingTiles count={props.count} />;
  if (list.isError) {
    return (
      <div role="alert" className="space-y-3 text-stone-700">
        <p>{t(cartErrorKey(list.error))}</p>
        <button type="button" onClick={() => void list.refetch()} className="btn-secondary">
          {t("catalog.retry")}
        </button>
      </div>
    );
  }
  if (!children?.length) return <p className="text-pretty text-stone-700">{props.nothing}</p>;
  return <ul className={TILES}>{children}</ul>;
}

/** A card for a narrow place: photo, name and price. */
function ProductTile({ product, deal }: { product: ProductSummary; deal?: DealItem }) {
  const { t, i18n } = useTranslation();
  const price = deal ? deal.price_paisa + deal.delivery_fee_paisa : product.best_price_paisa;
  const offer = deal ? `?offer=${encodeURIComponent(deal.offer_id)}` : "";
  return (
    <li>
      <Link to={`/products/${product.slug}${offer}`} className={TILE}>
        {/* The name of the product says it all. */}
        <div aria-hidden="true" className="aspect-square overflow-hidden rounded-xl bg-stone-100">
          <ProductImage image={product.image} size="thumb" className="size-full" />
        </div>
        <h3 className="line-clamp-2 wrap-break-word">{productName(product, i18n.language)}</h3>
        {price == null ? (
          <span className="text-xs text-stone-600">{t("catalog.unavailable")}</span>
        ) : (
          <>
            <strong className="money block text-base leading-6 font-bold text-stone-900">
              {formatNpr(price, i18n.language)}
            </strong>
            <span className="block text-xs text-stone-600">{t("catalog.withLocalDelivery")}</span>
          </>
        )}
        {deal && (
          <span className="mt-1 inline-block rounded bg-madder-50 px-1.5 py-0.5 text-xs font-semibold text-madder-700">
            {t("deals.save", {
              amount: formatNpr(deal.usual_price_paisa - deal.price_paisa, i18n.language),
            })}
          </span>
        )}
      </Link>
    </li>
  );
}

function WaitingTiles({ count }: { count: number }) {
  return (
    <Loading className={TILES}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="space-y-2">
          <Box className="aspect-square rounded-xl" />
          <Box className="h-4 rounded" />
          <Box className="h-4 w-2/3 rounded" />
        </div>
      ))}
    </Loading>
  );
}
