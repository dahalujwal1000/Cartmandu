import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { components } from "../../api/schema";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { cartErrorKey } from "../cart/errors";
import { ProductCard } from "../catalog/ProductCard";
import { AddSavedToCart } from "./AddSavedToCart";
import { useSaved, useStockAlert, useToggleSaved } from "./api";

type Item = components["schemas"]["WishlistItemOut"];

export const GRID = "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4";

/**
 * The saved products. One that is taken off stays in its place until the shopper leaves the page:
 * the others do not move under the finger, and a wrong tap can be taken back.
 */
export function SavedProducts({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(items);
  const added = items.filter((i) => !shown.some((s) => s.product.slug === i.product.slug));
  if (added.length > 0) setShown([...added, ...shown]);

  if (shown.length === 0) {
    return (
      <div className="surface space-y-3 px-6 py-10 text-center text-stone-700">
        <p>{t("wishlist.empty")}</p>
        <Link to="/products" className="btn-primary">
          {t("catalog.allProducts")}
        </Link>
      </div>
    );
  }
  return (
    <ul className={GRID}>
      {shown.map((old) => (
        <SavedProduct
          key={old.product.slug}
          item={items.find((i) => i.product.slug === old.product.slug) ?? old}
        />
      ))}
    </ul>
  );
}

function SavedProduct({ item }: { item: Item }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { product, price_at_add_paisa: then } = item;
  const saved = useSaved(product.slug);
  const toggle = useToggleSaved();
  const name = productName(product, lang);
  const now = product.best_price_paisa;
  const cheaper = now != null && then != null && now < then;

  const footer = !saved ? (
    <button
      type="button"
      aria-label={t("wishlist.undoNamed", { name })}
      onClick={() => toggle.mutate({ slug: product.slug, saved: false })}
      className="btn-secondary w-full"
    >
      {t("cart.undo")}
    </button>
  ) : product.in_stock ? (
    <AddSavedToCart slug={product.slug} name={name} />
  ) : (
    <StockAlert item={item} />
  );

  return (
    <ProductCard
      product={product}
      note={cheaper ? t("wishlist.droppedFrom", { price: formatNpr(then, lang) }) : undefined}
      footer={footer}
      faded={!saved}
    />
  );
}

function StockAlert({ item }: { item: Item }) {
  const { t } = useTranslation();
  const alert = useStockAlert();
  return (
    <>
      <label className="flex min-h-11 items-center gap-2 text-sm text-stone-700">
        <input
          type="checkbox"
          checked={alert.isPending ? alert.variables.wanted : item.wants_stock_alert}
          onChange={(e) => alert.mutate({ slug: item.product.slug, wanted: e.target.checked })}
        />
        {t("wishlist.stockAlert")}
      </label>
      {alert.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(alert.error))}
        </p>
      )}
    </>
  );
}
