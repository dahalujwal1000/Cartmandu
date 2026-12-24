import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { DeliveryEstimate, Offer, ProductDetail } from "../../api/client";
import { Icon } from "../../components/icons";
import { formatNpr } from "../../lib/money";
import { productName } from "../../lib/productName";
import { useAddToCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { ProductImage } from "../catalog/ProductImage";
import { useDeliveryEstimates } from "../checkout/api";
import { useCompanions } from "./api";

type Named = Pick<ProductDetail, "slug" | "name_en" | "name_ne">;
type Line = {
  product: Named;
  image: ProductDetail["images"][number] | null | undefined;
  offerId: string;
  sellerId: string;
  price: number;
  fee: number;
};

/** The first line that did not go in the cart, and why. */
class NotAdded extends Error {
  constructor(
    readonly line: Line,
    readonly why: unknown,
  ) {
    super("not added");
  }
}

function useAddAll() {
  const add = useAddToCart();
  return useMutation({
    mutationFn: async (lines: Line[]) => {
      // One after the other: they all change the same cart.
      for (const line of lines) {
        await add.mutateAsync({ offerId: line.offerId }).catch((why: unknown) => {
          throw new NotAdded(line, why);
        });
      }
    },
  });
}

/** A shop sends its things in one parcel, for the highest of their fees (as in the cart). */
function deliveryOf(lines: Line[]): number {
  const fees = new Map<string, number>();
  for (const line of lines) {
    fees.set(line.sellerId, Math.max(line.fee, fees.get(line.sellerId) ?? 0));
  }
  return [...fees.values()].reduce((sum, fee) => sum + fee, 0);
}

type Props = {
  product: ProductDetail;
  offer: Offer;
  estimate: DeliveryEstimate | undefined;
  district: string;
  onNeedChoice: (() => void) | undefined;
};

/** What goes with the product, to put in the cart in one go (ADR 0045). */
export function Together({ product, offer, estimate, district, onNeedChoice }: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const companions = useCompanions(product.slug, offer.id).data ?? [];
  const estimates = useDeliveryEstimates(
    district,
    companions.map((one) => one.offer_id),
  );
  const [without, setWithout] = useState<string[]>([]);
  const add = useAddAll();
  if (companions.length === 0 || offer.stock <= 0) return null;

  const main: Line = {
    product,
    image: product.images[0],
    offerId: offer.id,
    sellerId: offer.seller_id,
    price: offer.sale_price_paisa ?? offer.price_paisa,
    fee: estimate?.fee_paisa ?? offer.delivery_fee_paisa,
  };
  const others = companions.map((one): Line => ({
    product: one.product,
    image: one.product.image,
    offerId: one.offer_id,
    sellerId: one.seller_id,
    price: one.price_paisa,
    fee: estimates.data?.get(one.offer_id)?.fee_paisa ?? one.delivery_fee_paisa,
  }));
  const chosen = [main, ...others.filter((line) => !without.includes(line.product.slug))];
  const items = chosen.reduce((sum, line) => sum + line.price, 0);
  const fee = deliveryOf(chosen);
  const oneParcel = chosen.length > 1 && chosen.every((line) => line.sellerId === main.sellerId);
  const bought = companions.every((one) => one.reason === "bought_together");
  const failed = add.error instanceof NotAdded ? add.error : null;

  function toggle(slug: string) {
    add.reset();
    setWithout((now) => (now.includes(slug) ? now.filter((s) => s !== slug) : [...now, slug]));
  }

  return (
    <section
      aria-labelledby="together-heading"
      className="space-y-4 border-t border-stone-200 pt-8"
    >
      <h2 id="together-heading" className="text-2xl font-semibold">
        {t(bought ? "together.bought" : "together.goesWith")}
      </h2>
      <div className="surface grid gap-5 p-4 sm:p-5 lg:grid-cols-[1fr_19rem] lg:items-center lg:gap-8">
        <ul className="divide-y divide-stone-100">
          {[main, ...others].map((line) => (
            <Row
              key={line.product.slug}
              line={line}
              checked={chosen.includes(line)}
              onToggle={line === main ? undefined : () => toggle(line.product.slug)}
            />
          ))}
        </ul>
        <div className="space-y-3 max-lg:border-t max-lg:border-stone-200 max-lg:pt-4">
          <div>
            <p className="money font-display text-2xl font-semibold text-stone-900">
              {formatNpr(items + fee, lang)}
            </p>
            <p className="text-sm text-stone-700">
              {t("together.breakdown", {
                items: formatNpr(items, lang),
                fee: formatNpr(fee, lang),
              })}
            </p>
            {oneParcel && (
              <p className="text-sm text-stone-700">
                {t(`together.oneParcel${chosen.length}`, { seller: offer.seller_name })}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={add.isPending}
            onClick={() => (onNeedChoice ? onNeedChoice() : add.mutate(chosen))}
            className="btn-secondary w-full"
          >
            {add.isPending ? t("cart.adding") : t(`together.add${chosen.length}`)}
          </button>
          <div aria-live="polite" className="empty:hidden">
            {add.isSuccess && (
              <p className="flex items-center justify-between gap-3 rounded-lg bg-juniper-50 pl-3 text-sm font-semibold text-juniper-800">
                <span className="flex items-center gap-2">
                  <Icon name="check" className="size-5 shrink-0" />
                  <span>{t("cart.added")}</span>
                </span>
                <Link
                  to="/cart"
                  className="inline-flex min-h-11 items-center px-3 underline underline-offset-4"
                >
                  {t("cart.view")}
                </Link>
              </p>
            )}
          </div>
          {failed && (
            <p role="alert" className="text-sm text-red-700">
              {t("together.notAdded", { name: productName(failed.line.product, lang) })}{" "}
              {t(cartErrorKey(failed.why))}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** One of the things. The product of the page itself is always in. */
function Row({
  line,
  checked,
  onToggle,
}: {
  line: Line;
  checked: boolean;
  onToggle: (() => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const name = productName(line.product, lang);
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      {onToggle ? (
        <label className="-m-2 grid size-11 shrink-0 cursor-pointer place-items-center">
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggle}
            aria-label={t("together.include", { name })}
            className="size-5 accent-brand-700"
          />
        </label>
      ) : (
        <span aria-hidden="true" className="-m-2 grid size-11 shrink-0 place-items-center">
          <Icon name="check" className="size-5 text-stone-500" />
        </span>
      )}
      <ProductImage image={line.image} size="thumb" className="size-16 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1">
        {onToggle ? (
          <Link
            to={`/products/${line.product.slug}`}
            className="line-clamp-2 font-medium hover:underline"
          >
            {name}
          </Link>
        ) : (
          <p className="line-clamp-2 font-medium">
            <span className="text-stone-600">{t("together.this")}</span> {name}
          </p>
        )}
      </div>
      <p className={`money shrink-0 font-semibold ${checked ? "" : "text-stone-500 line-through"}`}>
        {formatNpr(line.price, lang)}
      </p>
    </li>
  );
}
