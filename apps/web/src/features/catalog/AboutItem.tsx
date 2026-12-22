import { useTranslation } from "react-i18next";

import type { ProductDetail } from "../../api/client";
import { optionName } from "../../lib/options";

/**
 * "About this item": colour, material and SKU, then the feature bullets (one per line of the
 * description). They come from the source listing in English, so they are marked lang="en".
 */
export function AboutItem({
  product,
  variant,
  narrow = false,
  className = "",
}: {
  product: ProductDetail;
  variant?: ProductDetail["variants"][number];
  narrow?: boolean; // half the page wide, so the points stay in one column
  className?: string;
}) {
  const { t } = useTranslation();
  const bullets = (product.description ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const facts = [
    { label: t("catalog.colour"), value: product.colour },
    { label: t("catalog.material"), value: product.material },
    ...Object.entries(variant?.attributes ?? {}).map(([key, value]) => ({
      label: optionName(key, t),
      value,
    })),
    // Sellers quote the SKU to start selling a product the catalogue already has (CSV import).
    { label: t("catalog.sku"), value: variant?.sku },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  if (bullets.length === 0 && facts.length === 0) return null;

  return (
    <section
      aria-labelledby="about-heading"
      className={`space-y-3 border-t border-stone-200 pt-6 ${className}`}
    >
      <h2 id="about-heading" className="text-lg font-semibold text-stone-900 md:text-2xl">
        {t("catalog.aboutItem")}
      </h2>
      {facts.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 text-sm md:flex md:flex-wrap md:gap-x-8">
          {facts.map((fact) => (
            <div key={fact.label + fact.value} className="contents md:flex md:gap-2">
              <dt className="text-stone-500">{fact.label}</dt>
              <dd lang="en" className="text-stone-800">
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {bullets.length > 0 && (
        <ul
          lang="en"
          className={`list-disc space-y-1.5 pl-5 text-[0.95rem] leading-relaxed text-pretty text-stone-700 marker:text-stone-500 ${narrow ? "" : "md:columns-2 md:gap-x-10"}`}
        >
          {bullets.map((line) => (
            <li key={line} className="break-inside-avoid">
              {line}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
