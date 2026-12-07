import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { categoryName, useCategories } from "../catalog/api";
import { ProductGrid } from "../catalog/ProductGrid";

const TRUST_POINTS = ["escrow", "payment", "address"] as const;

export function HomePage() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();

  return (
    <div className="space-y-10 sm:space-y-12">
      <section className="rounded-xl border border-brand-100 bg-brand-50 px-5 py-7 sm:px-8 sm:py-10">
        <h1 className="text-3xl font-bold tracking-tight text-brand-900 sm:text-4xl">
          {t("app.name")}
        </h1>
        <p className="mt-2 max-w-xl text-lg text-stone-700 text-pretty">{t("app.tagline")}</p>
        <Link
          to="/products"
          className="mt-5 inline-block rounded-md bg-brand-700 px-4 py-2.5 font-medium text-white hover:bg-brand-900"
        >
          {t("cart.browse")}
        </Link>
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
                  className="flex h-full min-h-11 items-center rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm leading-snug hover:border-brand-600 hover:text-brand-700"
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

      <ul className="grid divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {TRUST_POINTS.map((key) => (
          <li key={key} className="p-5">
            <h2 className="font-semibold text-stone-900">{t(`home.trust.${key}Title`)}</h2>
            <p className="mt-1 text-sm text-stone-600 text-pretty">{t(`home.trust.${key}Body`)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
