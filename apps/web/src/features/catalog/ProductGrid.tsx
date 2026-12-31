import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { Loading } from "../../components/Skeletons";
import { type Room, usePageSize } from "../../hooks/useColumns";
import { KeepShopping } from "../storefront/KeepShopping";
import { PAGE_SIZE, type ProductFilters, useProducts } from "./api";
import { AS_TYPED } from "./browse";
import { CardGrid } from "./CardGrid";
import { ProductCard } from "./ProductCard";
import { SkeletonCards } from "./SkeletonCards";

interface Props {
  filters: ProductFilters;
  room: Room;
  /** Show the "Load more" button (the home page shows one page only). */
  paged?: boolean;
}

export function ProductGrid({ filters, room, paged = true }: Props) {
  const { t } = useTranslation();
  const query = useProducts(filters, usePageSize(PAGE_SIZE, room));

  if (query.isPending) {
    return (
      <Loading>
        <SkeletonCards room={room} />
      </Loading>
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
    return <NothingFound filters={filters} room={room} />;
  }
  const { match, corrected } = query.data.pages[0]!;
  // A search in one size opens the product in that size.
  const size = filters.sizes?.length === 1 ? filters.sizes[0] : undefined;
  const note =
    match === "any"
      ? t("search.partialMatch")
      : match === "similar"
        ? t("search.similar", { q: corrected ?? filters.q })
        : null;

  return (
    <div className="space-y-6">
      {note && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {note}
        </p>
      )}
      <CardGrid>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} size={size} />
        ))}
      </CardGrid>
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

/** No results: undo what narrowed the list first, else the categories and new products. */
function NothingFound({ filters, room }: Pick<Props, "filters" | "room">) {
  const { t } = useTranslation();
  if (filters.seller) return <EmptyState title={t("shops.nothing")} />;
  const narrowed = [filters.minPrice, filters.maxPrice, filters.minRating].some((v) => v != null);
  const base = filters.q
    ? `/products?q=${encodeURIComponent(filters.q)}${filters.asTyped ? `&${AS_TYPED}=true` : ""}`
    : filters.category
      ? `/products?category=${filters.category}`
      : "/products";
  const canWiden =
    narrowed ||
    !!filters.brands?.length ||
    !!filters.sizes?.length ||
    !!(filters.q && filters.category);
  return (
    <div className="space-y-8">
      <EmptyState
        title={filters.q ? t("search.noResults", { q: filters.q }) : t("catalog.empty")}
        hint={filters.q && !canWiden ? t("search.noResultsHint") : undefined}
        action={
          canWiden
            ? { to: base, label: t("catalog.clearAll") }
            : { to: "/products", label: t("catalog.seeAll") }
        }
      />
      <KeepShopping room={room} category={filters.category} />
    </div>
  );
}
