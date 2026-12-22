import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import type { ListingView, SellerListing } from "../../api/client";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { formatNumber } from "../../lib/money";
import { useListings } from "./api";
import { sellerErrorKey } from "./errors";
import { COLUMNS, ListingRow } from "./ListingRow";
import { SizedListing } from "./SizedListing";

const VIEWS: ListingView[] = ["all", "low_stock", "hidden"];

/** A product's sizes stand next to each other in the list: they belong in one row together. */
function byProduct(items: SellerListing[]): SellerListing[][] {
  const products: SellerListing[][] = [];
  for (const item of items) {
    const last = products.at(-1);
    if (last?.[0]!.product_slug === item.product_slug) last.push(item);
    else products.push([item]);
  }
  return products;
}

/** The seller's listings: search, a low-stock and a hidden view, and inline editing. */
export function SellerProductsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const view = (VIEWS as string[]).includes(params.get("view") ?? "")
    ? (params.get("view") as ListingView)
    : "all";
  const [draft, setDraft] = useState(q);
  const created = (location.state as { created?: string } | null)?.created;
  const [notice] = useState(created ? t("seller.products.created", { name: created }) : null);
  // Drop the one-time "on sale now" state, so a reload or Back does not announce it again.
  useEffect(() => {
    if (created) void navigate(".", { replace: true, state: null, preventScrollReset: true });
  }, [created, navigate]);
  const listings = useListings(q, view);
  const items = listings.data?.pages.flatMap((page) => page.items) ?? [];
  const counts = listings.data?.pages[0]?.counts;

  function show(next: { q?: string; view?: ListingView }) {
    const updated = new URLSearchParams(params);
    if (next.q !== undefined) {
      if (next.q) updated.set("q", next.q);
      else updated.delete("q");
    }
    if (next.view !== undefined) {
      if (next.view === "all") updated.delete("view");
      else updated.set("view", next.view);
    }
    setParams(updated, { replace: true });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("seller.products.title")}
        actions={
          <>
            <Link to="/seller/products/new" className="btn-primary">
              {t("seller.products.add")}
            </Link>
            <details className="relative max-sm:max-w-fit">
              <summary className="btn-secondary cursor-pointer">
                {t("seller.quick.tools")} ▾
              </summary>
              <div className="surface absolute right-0 top-full z-20 mt-1 p-2 shadow-md">
                <Link to="/seller/products/import" className="btn-ghost whitespace-nowrap">
                  {t("seller.products.importExport")}
                </Link>
              </div>
            </details>
          </>
        }
      />
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {/* One toolbar: the views on the left, search on the right; they stack on phones. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("seller.products.viewsLabel")}
          className="flex flex-wrap gap-2"
        >
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => show({ view: v })}
              className="chip"
            >
              {t(`seller.products.views.${v}`)}
              {counts && (
                <span className="money text-sm opacity-75">{formatNumber(counts[v], lang)}</span>
              )}
            </button>
          ))}
        </div>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            show({ q: draft.trim() });
          }}
          className="flex w-full gap-2 sm:w-auto"
        >
          <label htmlFor="listing-search" className="sr-only">
            {t("seller.products.searchLabel")}
          </label>
          <input
            id="listing-search"
            type="search"
            value={draft}
            maxLength={100}
            placeholder={t("seller.products.searchPlaceholder")}
            onChange={(event) => setDraft(event.target.value)}
            className="field min-w-0 flex-1 sm:w-64"
          />
          <button type="submit" className="btn-secondary">
            {t("seller.products.search")}
          </button>
        </form>
      </div>
      {listings.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={5} />
      ) : listings.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(listings.error))}
        </p>
      ) : items.length === 0 ? (
        q || view !== "all" ? (
          <EmptyState title={t("seller.products.noMatches")} />
        ) : (
          <EmptyState
            title={t("seller.products.empty")}
            body={t("seller.products.emptyBody")}
            action={
              <Link to="/seller/products/new" className="btn-primary">
                {t("seller.products.add")}
              </Link>
            }
          />
        )
      ) : (
        // A table in all but name: every row shares the columns, so prices line up.
        <div className="surface @container">
          <div
            aria-hidden="true"
            className={`hidden gap-x-3 rounded-t-xl border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-600 @min-[49rem]:grid ${COLUMNS}`}
          >
            <span className="col-span-2">{t("seller.products.title")}</span>
            <span>{t("seller.products.fields.stock")}</span>
            <span className="text-right">{t("seller.products.fields.price")}</span>
          </div>
          <ul className="divide-y divide-stone-100">
            {byProduct(items).map((listings) =>
              listings.length === 1 ? (
                <ListingRow key={listings[0]!.offer_id} item={listings[0]!} />
              ) : (
                <SizedListing
                  key={listings[0]!.offer_id}
                  items={listings}
                  filtered={q !== "" || view !== "all"}
                />
              ),
            )}
          </ul>
        </div>
      )}
      {listings.hasNextPage && (
        <button
          type="button"
          disabled={listings.isFetchingNextPage}
          onClick={() => void listings.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("seller.products.showMore")}
        </button>
      )}
    </div>
  );
}
