import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { useProducts } from "../catalog/api";
import { sellerErrorKey } from "./errors";
import { ProductMatch } from "./ProductMatch";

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
  const { t } = useTranslation();
  const matches = useProducts({ q: query, sort: "relevance" }, 8);
  if (matches.isPending) return <p role="status">{t("common.loading")}</p>;
  if (matches.isError) return <p role="alert">{t(sellerErrorKey(matches.error))}</p>;
  const rows = matches.data.pages.flatMap((p) => p.items);
  return rows.length ? (
    <ul className="divide-y divide-stone-100">
      {rows.map((p) => (
        <li key={p.slug}>
          <ProductMatch
            product={p}
            to={`/seller/products/sell/${p.slug}`}
            action={t("catalog.sellToo")}
          />
        </li>
      ))}
    </ul>
  ) : (
    <p role="status">{t("seller.quick.none")}</p>
  );
}
