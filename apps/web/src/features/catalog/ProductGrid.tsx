import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ApiError } from "../../api/client";
import { type ProductFilters, useProducts } from "./api";
import { ProductCard } from "./ProductCard";

interface Props {
  filters: ProductFilters;
  limit?: number;
  /** Show the "Load more" button (the home page shows one page only). */
  paged?: boolean;
}

const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 lg:grid-cols-4";

export function ProductGrid({ filters, limit, paged = true }: Props) {
  const { t } = useTranslation();
  const query = useProducts(filters, limit);

  if (query.isPending) {
    return (
      <ul className={GRID} aria-busy="true" aria-label={t("common.loading")}>
        {Array.from({ length: 8 }, (_, i) => (
          <li key={i} className="space-y-3">
            <div className="aspect-square animate-pulse rounded-xl bg-stone-200" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
            <div className="h-4 w-2/5 animate-pulse rounded bg-stone-200" />
          </li>
        ))}
      </ul>
    );
  }

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.problem.code === "category_not_found") {
      return (
        <p className="surface p-6 text-center text-stone-600">{t("catalog.categoryNotFound")}</p>
      );
    }
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
      >
        <p>{t("catalog.loadError")}</p>
        <button
          type="button"
          onClick={() => void query.refetch()}
          className="mt-1 inline-flex min-h-11 items-center font-semibold underline"
        >
          {t("catalog.retry")}
        </button>
      </div>
    );
  }

  const products = query.data.pages.flatMap((page) => page.items);
  if (products.length === 0) {
    return (
      <div className="surface space-y-3 px-6 py-10 text-center">
        <p className="text-pretty text-stone-700">
          {filters.q ? t("search.noResults", { q: filters.q }) : t("catalog.empty")}
        </p>
        <Link to="/products" className="btn-secondary">
          {t("catalog.seeAll")}
        </Link>
      </div>
    );
  }
  const partial = query.data.pages[0]?.match === "any";

  return (
    <div className="space-y-6">
      {partial && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {t("search.partialMatch")}
        </p>
      )}
      <ul className={GRID}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
      {paged && query.hasNextPage && (
        <div className="text-center">
          <button
            type="button"
            onClick={() => void query.fetchNextPage()}
            disabled={query.isFetchingNextPage}
            className="btn-secondary px-6"
          >
            {query.isFetchingNextPage ? t("common.loading") : t("catalog.loadMore")}
          </button>
        </div>
      )}
    </div>
  );
}
