import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import shopFor from "../storefront/shopFor.json";
import { categoryName, useCategories } from "./api";

const ALSO = new Map(Object.entries(shopFor.see_also));

/** From children's clothes to toys and baby care, and back: parents look in both. */
export function SeeAlso({ slug }: { slug: string }) {
  const { t, i18n } = useTranslation();
  const other = useCategories().data?.find((category) => category.slug === ALSO.get(slug));
  if (!other) return null;
  return (
    <Link
      to={`/c/${other.slug}`}
      className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
    >
      {t("categoryPage.seeAlso", { name: categoryName(other, i18n.language) })}
    </Link>
  );
}
