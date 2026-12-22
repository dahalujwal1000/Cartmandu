import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ApiError } from "../../api/client";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { usePageTitle } from "../../hooks/usePageTitle";
import { productName } from "../../lib/productName";
import { rememberViewed } from "../recommendations/api";
import { useProduct } from "./api";
import { ProductLoading } from "./ProductLoading";
import { ProductView } from "./ProductView";

/** Seller analytics (N16): one daily count per opening, nothing about the shopper.
 * Fire-and-forget: a lost count must never break the page. */
function countView(slug: string) {
  const url = new URL(
    `/api/v1/products/${encodeURIComponent(slug)}/viewed`,
    window.location.origin,
  );
  void fetch(new Request(url, { method: "POST", credentials: "same-origin" })).catch(
    () => undefined,
  );
}

export function ProductPage() {
  const phone = useMediaQuery("(width < 48rem)", false);
  const { slug = "" } = useParams();
  const { t, i18n } = useTranslation();
  const query = useProduct(slug);
  usePageTitle(query.data ? productName(query.data, i18n.language) : undefined);
  const found = query.isSuccess;
  useEffect(() => {
    if (!found) return;
    rememberViewed(slug);
    countView(slug);
  }, [found, slug]);

  if (query.isPending) {
    return <ProductLoading phone={phone} />;
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.problem.status === 404;
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-xl font-semibold">
          {notFound ? t("catalog.productNotFound") : t("catalog.loadError")}
        </h1>
        <Link to="/products" className="text-brand-700 underline">
          {t("catalog.backToProducts")}
        </Link>
      </div>
    );
  }

  // The key: another product starts afresh, with one piece and no size.
  return <ProductView key={query.data.id} product={query.data} phone={phone} />;
}
