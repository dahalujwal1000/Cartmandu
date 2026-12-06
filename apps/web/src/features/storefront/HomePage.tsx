import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { categoryName, useCategories } from "../catalog/api";
import { ProductGrid } from "../catalog/ProductGrid";

const TRUST_POINTS = ["escrow", "payment", "address"] as const;

export function HomePage() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold text-brand-900 sm:text-3xl">{t("app.name")}</h1>
        <p className="text-lg text-stone-700">{t("app.tagline")}</p>
      </section>

      {categories.data && categories.data.length > 0 && (
        <section aria-labelledby="categories-heading" className="space-y-3">
          <h2 id="categories-heading" className="text-lg font-semibold">
            {t("catalog.shopByCategory")}
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {categories.data.map((cat) => (
              <li key={cat.slug}>
                <Link
                  to={`/products?category=${cat.slug}`}
                  className="flex h-full items-center rounded-md border border-stone-200 bg-white px-3 py-2 text-sm hover:border-brand-600 hover:text-brand-700"
                >
                  {categoryName(cat, i18n.language)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="new-heading" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 id="new-heading" className="text-lg font-semibold">
            {t("catalog.newArrivals")}
          </h2>
          <Link to="/products" className="text-sm font-medium text-brand-700 hover:underline">
            {t("catalog.viewAll")}
          </Link>
        </div>
        <ProductGrid filters={{ sort: "newest" }} limit={8} paged={false} />
      </section>

      <ul className="grid gap-4 sm:grid-cols-3">
        {TRUST_POINTS.map((key) => (
          <li key={key} className="rounded-lg border border-stone-200 bg-white p-4">
            <h2 className="font-semibold">{t(`home.trust.${key}Title`)}</h2>
            <p className="mt-1 text-sm text-stone-600">{t(`home.trust.${key}Body`)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
