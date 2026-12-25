import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { mismatched } from "../catalog/ProductImage";
import { useSale } from "../sales/api";

export type HeroItem = { product: ProductSummary; offer_id?: string };

/** Only participating offers belong beside a sale. No unrelated catalogue fallbacks. */
export function SaleShowcase({ slug, desktop }: { slug: string; desktop: boolean }) {
  const sale = useSale(slug).data;
  if (sale?.event.status !== "running") return null;
  return (
    <HeroShowcase
      items={sale.items.filter((item) => item.units_left > 0)}
      count={desktop ? 3 : 1}
    />
  );
}

/** Keep the campaign link available if a photo fails. A backup must come from the same set.
 * `prices`: each photo says what the product costs, delivery included. */
export function HeroShowcase({
  items,
  count,
  prices = false,
}: {
  items: HeroItem[];
  count: number;
  prices?: boolean;
}) {
  const { i18n } = useTranslation();
  const [failed, setFailed] = useState<string[]>([]);
  const photos: HeroItem[] = [];
  for (const item of items) {
    const { image, slug, in_stock } = item.product;
    if (!in_stock || !image?.thumb || failed.includes(image.thumb)) continue;
    if (image.url && mismatched(image)) continue;
    if (photos.some(({ product }) => product.slug === slug || product.image?.thumb === image.thumb))
      continue;
    photos.push(item);
    if (photos.length === count) break;
  }

  if (!photos.length) return null;
  return (
    <div className="showcase">
      {photos.map(({ product, offer_id }) => {
        const image = product.image!;
        return (
          <Link
            key={product.slug}
            draggable={false}
            to={
              "/products/" +
              product.slug +
              (offer_id ? "?offer=" + encodeURIComponent(offer_id) : "")
            }
            className="relative min-w-0 overflow-hidden rounded-lg bg-white focus-visible:outline-4 focus-visible:-outline-offset-4 focus-visible:outline-brass-300 md:rounded-xl"
          >
            <img
              src={image.thumb}
              alt={productName(product, i18n.language)}
              draggable={false}
              decoding="async"
              onError={() => setFailed((prev) => [...prev, image.thumb])}
              className={
                "absolute inset-0 size-full " +
                (image.source === "abo" ? "object-contain p-[7%]" : "object-cover")
              }
            />
            {prices && product.best_price_paisa != null && (
              <span className="absolute bottom-1.5 left-1.5 rounded-md bg-white px-2 py-0.5 text-sm font-bold whitespace-nowrap text-stone-900 md:bottom-2 md:left-2 md:text-base">
                {formatNpr(product.best_price_paisa, i18n.language)}
              </span>
            )}
          </Link>
        );
      })}
    </div>
  );
}
