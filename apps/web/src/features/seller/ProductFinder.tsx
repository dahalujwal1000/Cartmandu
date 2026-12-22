import { useEffect, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { SellerListing } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { ProductImage } from "../catalog/ProductImage";
import { useListings } from "./api";
import { byProduct } from "./byProduct";

const TYPING_PAUSE_MS = 250;

/** The seller's own products, searchable, one row for each however many sizes it has. The page
 * says which listings it can use and draws the rows. */
export function ProductFinder({
  usable,
  none,
  noMatch,
  row,
}: {
  usable: (listing: SellerListing) => boolean;
  none: string;
  noMatch: (q: string) => string;
  /** A product is its listings: one, or one per size. */
  row: (product: SellerListing[]) => ReactNode;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  // Search on the server, a moment after typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setQ(draft.trim()), TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [draft]);
  const listings = useListings(q, "all");
  const items = listings.data?.pages.flatMap((page) => page.items) ?? [];
  const products = byProduct(items.filter(usable));

  return (
    <div className="overflow-hidden rounded-xl border border-stone-200">
      <div className="border-b border-stone-200 bg-stone-50/70 p-2">
        <label htmlFor={id} className="sr-only">
          {t("seller.finder.find")}
        </label>
        <input
          id={id}
          type="search"
          value={draft}
          maxLength={100}
          placeholder={t("seller.finder.find")}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault(); // it would send the form around it
          }}
          className="field w-full bg-white"
        />
      </div>
      {listings.isPending ? (
        <p className="p-4 text-sm text-stone-600">{t("common.loading")}</p>
      ) : products.length === 0 && !listings.hasNextPage ? (
        <p className="p-4 text-sm text-stone-600">{q ? noMatch(q) : none}</p>
      ) : (
        <ul className="max-h-72 divide-y divide-stone-100 overflow-y-auto overscroll-contain">
          {products.map((product) => (
            <li key={product[0]!.product_slug}>{row(product)}</li>
          ))}
          {listings.hasNextPage && (
            <li>
              <button
                type="button"
                disabled={listings.isFetchingNextPage}
                onClick={() => void listings.fetchNextPage()}
                className="flex min-h-11 w-full items-center justify-center text-sm font-semibold text-brand-700 hover:bg-stone-50"
              >
                {t("seller.finder.more")}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Photo, name, stock and price of a product; with sizes the stock of all and the lowest price. */
export function ProductLine({ product, nameId }: { product: SellerListing[]; nameId?: string }) {
  const { t, i18n } = useTranslation();
  const { image, name_en } = product[0]!;
  const prices = product.map((listing) => listing.price_paisa);
  const lowest = Math.min(...prices);
  const price = formatNpr(lowest, i18n.language);
  const stock = product.reduce((sum, listing) => sum + listing.stock, 0);

  return (
    <>
      <span
        aria-hidden="true"
        className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-stone-100"
      >
        <ProductImage image={image} size="thumb" className="h-full w-full" />
      </span>
      <span className="min-w-0 flex-1 text-left">
        <span
          id={nameId}
          lang="en"
          className="line-clamp-2 text-[0.9375rem] font-medium text-stone-900 sm:line-clamp-1"
        >
          {name_en}
        </span>
        <span className="block text-xs text-stone-600">
          {t("seller.products.inStock", { count: stock })}
          {product.length > 1 && ` · ${t("seller.finder.sizes", { count: product.length })}`}
        </span>
      </span>
      <span className="money text-sm font-semibold text-stone-800">
        {Math.max(...prices) > lowest ? t("seller.finder.from", { price }) : price}
      </span>
    </>
  );
}
