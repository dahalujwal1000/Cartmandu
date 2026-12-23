import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useProducts } from "../catalog/api";
import { ProductImage } from "../catalog/ProductImage";
import { sellerErrorKey } from "./errors";

/** Look for a product another shop sells already, instead of adding it a second time. */
export function FindProduct({
  term,
  onSearch,
}: {
  term: string;
  onSearch: (term: string) => void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState(term);
  return (
    <section className="surface space-y-4 p-4">
      <p className="text-stone-700">{t("seller.quick.existing")}</p>
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onSearch(query.trim());
        }}
      >
        <input
          type="search"
          className="field min-w-0 flex-1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t("seller.quick.find")}
          placeholder={t("search.label")}
        />
        <button type="submit" disabled={!query.trim()} className="btn-secondary">
          {t("seller.products.search")}
        </button>
      </form>
      {term && <Matches query={term} />}
      <Link to="/seller/products/import" className="btn-secondary">
        {t("seller.products.importExport")}
      </Link>
    </section>
  );
}

function Matches({ query }: { query: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const matches = useProducts({ q: query, sort: "relevance" }, 8);
  if (matches.isPending) return <p role="status">{t("common.loading")}</p>;
  if (matches.isError) return <p role="alert">{t(sellerErrorKey(matches.error))}</p>;
  const rows = matches.data.pages.flatMap((p) => p.items);
  return rows.length ? (
    <ul className="divide-y divide-stone-100">
      {rows.map((p) => (
        <li key={p.slug}>
          <Link
            to={`/seller/products/sell/${p.slug}`}
            className="group flex items-center gap-3 rounded-lg py-3"
          >
            <span aria-hidden="true" className="size-16 shrink-0 overflow-hidden rounded-lg">
              <ProductImage image={p.image} size="thumb" className="h-full w-full" />
            </span>
            <span className="min-w-0 flex-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
              <span className="block min-w-0">
                <span className="line-clamp-2 font-medium text-stone-900">
                  {productName(p, lang)}
                </span>{" "}
                <span className="block text-sm text-stone-600">
                  {p.best_price_paisa != null
                    ? `${t("seller.sellToo.from", { price: formatNpr(p.best_price_paisa, lang) })} · ${t("catalog.sellers", { count: p.offer_count })}`
                    : t("catalog.outOfStock")}
                </span>{" "}
              </span>
              <span className="shrink-0 text-sm font-semibold text-brand-700 underline underline-offset-4 group-hover:text-brand-800">
                {t("catalog.sellToo")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  ) : (
    <p role="status">{t("seller.quick.none")}</p>
  );
}
