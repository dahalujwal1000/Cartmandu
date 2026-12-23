import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { useDebounced } from "../../hooks/useDebounced";
import { listingLink } from "../catalog/choice";
import { useSimilar } from "./api";
import { ProductMatch } from "./ProductMatch";

const TYPING_PAUSE_MS = 400;

/** Asks before a product is added twice: two pages with an offer each compete with each other,
 * one page with both does not. It only asks; a seller can always go on. */
export function SimilarProducts({ name, nameField }: { name: string; nameField: string }) {
  const { t } = useTranslation();
  const titleId = useId();
  const similar = useSimilar(useDebounced(name.trim(), TYPING_PAUSE_MS));
  const [different, setDifferent] = useState<string[]>([]);
  const found = similar.data?.filter((product) => !different.includes(product.slug)) ?? [];

  return (
    <>
      <p role="status" className="sr-only">
        {found.length > 0 && t("seller.similar.title")}
      </p>
      {found.length > 0 && (
        <section aria-labelledby={titleId} className="rounded-lg bg-brand-50 px-4 pt-3 pb-2">
          <p id={titleId} className="font-semibold text-brand-900">
            {t("seller.similar.title")}
          </p>
          <p className="mt-1 text-sm text-stone-700">{t("seller.similar.hint")}</p>
          <ul className="mt-1 divide-y divide-brand-100">
            {found.map((product) => (
              <li key={product.slug}>
                <ProductMatch
                  product={product}
                  to={
                    product.yours
                      ? listingLink(product.name_en)
                      : `/seller/products/sell/${product.slug}`
                  }
                  action={product.yours ? t("seller.similar.yours") : t("catalog.sellToo")}
                />
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="btn-ghost -ml-3"
            onClick={() => {
              setDifferent([...different, ...found.map((product) => product.slug)]);
              document.getElementById(nameField)?.focus();
            }}
          >
            {t("seller.similar.no")}
          </button>
        </section>
      )}
    </>
  );
}
