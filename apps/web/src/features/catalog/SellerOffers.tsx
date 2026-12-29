import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { Offer } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { useAddToCart, useCanBuy } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { ChatButton } from "../chat/ChatButton";
import { RecordLine } from "../shops/ShopRecord";
import { delivered } from "./offers";
import { DeliveryTerms, type DeliveryWords, ShopLink } from "./OfferParts";

type Props = {
  offers: Offer[];
  cheapest: Offer | undefined;
  delivery: (offer: Offer) => DeliveryWords;
  productSlug: string;
  /** Set while the buyer still has to choose a size: the buttons ask for it. */
  onNeedChoice: (() => void) | undefined;
};

/** Every seller of the product, the cheapest at the buyer's door first. */
export function SellerOffers({ offers, cheapest, delivery, productSlug, onNeedChoice }: Props) {
  const { t } = useTranslation();
  const anyRecord = offers.some((o) => o.seller_record);
  return (
    <section aria-labelledby="offers-heading" className="space-y-3">
      <h2 id="offers-heading" className="scroll-mt-36 text-2xl font-semibold">
        {t("catalog.compareSellers", { count: offers.length })}
      </h2>
      {offers.length === 0 ? (
        <p className="text-stone-600">{t("catalog.noOffers")}</p>
      ) : (
        <>
          <ul className="surface divide-y divide-stone-200">
            {offers.map((offer) => (
              <OfferRow
                key={offer.id}
                offer={offer}
                best={offer === cheapest}
                delivery={delivery(offer)}
                productSlug={productSlug}
                onNeedChoice={onNeedChoice}
                comparesRecords={anyRecord}
              />
            ))}
          </ul>
          {offers.some((o) => o.seller_verified) && (
            <p className="text-xs text-pretty text-stone-600">{t("catalog.verifiedNote")}</p>
          )}
        </>
      )}
    </section>
  );
}

type RowProps = {
  offer: Offer;
  best: boolean;
  delivery: DeliveryWords;
  productSlug: string;
  onNeedChoice: (() => void) | undefined;
  /** Another seller here has a record, so a missing one needs a word. */
  comparesRecords: boolean;
};

function OfferRow({ offer, best, delivery, productSlug, onNeedChoice, comparesRecords }: RowProps) {
  const { district, estimate } = delivery;
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const add = useAddToCart();
  const canBuy = useCanBuy();
  const [added, setAdded] = useState(false);
  const inStock = offer.stock > 0;
  const unit = offer.sale_price_paisa ?? offer.price_paisa; // a running festival sale (N9)

  function handleAdd() {
    if (onNeedChoice) onNeedChoice();
    else add.mutate({ offerId: offer.id }, { onSuccess: () => setAdded(true) });
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
      <div className="space-y-0.5">
        <p className="font-medium">
          <ShopLink offer={offer} />
          {offer.seller_verified && (
            <span className="ml-2 text-xs font-medium text-stone-500">
              {t("catalog.verifiedSeller")}
            </span>
          )}
        </p>
        {comparesRecords && (
          <p className="text-sm text-stone-700">
            {offer.seller_record ? (
              <RecordLine record={offer.seller_record} />
            ) : (
              t("shops.record.tooFew")
            )}
          </p>
        )}
        <p className="text-xs text-stone-600">
          {formatNpr(unit, lang)}
          {!estimate && !district && (
            <>
              {" + "}
              {offer.delivery_fee_paisa > 0
                ? t("catalog.deliveryFee", { fee: formatNpr(offer.delivery_fee_paisa, lang) })
                : t("catalog.freeDelivery")}
            </>
          )}
          {" · "}
          {!inStock
            ? t("catalog.outOfStock")
            : onNeedChoice // The count would be of one size, and nobody can tell which.
              ? t("options.inStock")
              : t("catalog.inStock", { count: offer.stock })}
        </p>
        {inStock && (
          <p className="text-xs text-stone-600">
            <DeliveryTerms offer={offer} delivery={delivery} />
          </p>
        )}
      </div>
      <div className="flex items-center gap-4">
        <div className="text-right">
          {/* With a district chosen, the total uses that area's delivery fee. */}
          <p className={`money font-semibold ${district && !estimate ? "opacity-50" : ""}`}>
            {formatNpr(delivered(offer, estimate), lang)}
          </p>
          {best && (
            <p className="text-xs font-semibold text-juniper-700">{t("catalog.bestPrice")}</p>
          )}
        </div>
        {canBuy && (
          <button
            type="button"
            disabled={!inStock || add.isPending}
            onClick={handleAdd}
            className="btn-secondary"
          >
            {add.isPending ? t("cart.adding") : t("cart.add")}
          </button>
        )}
        <ChatButton
          body={{ seller_id: offer.seller_id, product_slug: productSlug }}
          seller={offer.seller_name}
          className="min-h-11 px-1 text-sm font-medium text-brand-700 underline underline-offset-4"
        />
      </div>
      <p aria-live="polite" className="w-full text-sm empty:hidden">
        {added && !add.isError && (
          <span className="text-juniper-700">
            {t("cart.added")}{" "}
            <Link to="/cart" className="font-medium underline">
              {t("cart.view")}
            </Link>
          </span>
        )}
        {add.isError && <span className="text-red-700">{t(cartErrorKey(add.error))}</span>}
      </p>
    </li>
  );
}
