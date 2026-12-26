import { useId, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import type { Cart, DeliveryEstimate, Offer } from "../../api/client";
import { BuyerProtection } from "../../components/BuyerProtection";
import { Icon } from "../../components/icons";
import { formatNpr, formatNumber } from "../../lib/money";
import { useAddToCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { DistrictSelect } from "../checkout/DistrictSelect";
import { saleName } from "../sales/api";
import { FestivalArrival } from "../sales/FestivalArrival";
import { RecordLine } from "../shops/ShopRecord";
import { delivered, fitsSale } from "./offers";
import { EstimateText, ShopLink } from "./OfferParts";

/** The server's limit for one line of the cart. */
const MAX_QUANTITY = 10;

type Props = {
  phone: boolean;
  selected: boolean;
  offer: Offer;
  quantity: number;
  onQuantity: (quantity: number) => void;
  district: string;
  onDistrict: (district: string) => void;
  estimate: DeliveryEstimate | undefined;
  /** Set while the buyer still has to choose a size: the buttons ask for it. */
  onNeedChoice: (() => void) | undefined;
};

/**
 * The best offer, right under the price. On phones both buttons and their answer ride in a bar
 * fixed to the bottom of the screen, where a thumb reaches them; wider screens keep them in place.
 */
export function BuyBox({
  phone,
  selected,
  offer,
  quantity: wanted,
  onQuantity,
  district,
  onDistrict,
  estimate,
  onNeedChoice,
}: Props) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const add = useAddToCart();
  const inStock = offer.stock > 0;
  // Until a size is chosen nobody knows its stock.
  const most = onNeedChoice ? MAX_QUANTITY : Math.min(offer.stock, MAX_QUANTITY);
  const quantity = Math.min(wanted, Math.max(most, 1));
  const buying = add.variables?.buyNow === true;

  function handleAdd() {
    if (onNeedChoice) onNeedChoice();
    else add.mutate({ offerId: offer.id, quantity });
  }

  function handleBuyNow() {
    if (onNeedChoice) {
      onNeedChoice();
      return;
    }
    add.mutate(
      { offerId: offer.id, quantity, buyNow: true },
      { onSuccess: (cart) => void navigate(cart.can_checkout ? "/checkout" : "/cart") },
    );
  }

  const addButton = (
    <button
      type="button"
      disabled={!inStock || add.isPending}
      onClick={handleAdd}
      className={`btn-primary w-full ${phone ? "px-2" : ""}`}
    >
      {!inStock
        ? t("catalog.outOfStock")
        : add.isPending && !buying
          ? t("cart.adding")
          : t("cart.add")}
    </button>
  );
  const buyButton = inStock && (
    <button
      type="button"
      disabled={add.isPending}
      onClick={handleBuyNow}
      className={`btn-secondary w-full ${phone ? "px-2" : ""}`}
    >
      {t("shopUI.buyNow")}
    </button>
  );
  const answer = (
    <div aria-live="polite" className="empty:hidden">
      {add.isSuccess && !buying && <Added cart={add.data} offerId={offer.id} />}
      {add.isError && <p className="text-sm text-red-700">{t(cartErrorKey(add.error))}</p>}
    </div>
  );

  return (
    // gap, not space-y: the live message collapses when empty and must leave no margin.
    <div className="surface flex flex-col gap-4 p-4 sm:p-5">
      <p className="text-sm text-stone-700">
        {t(selected ? "sale.selected" : "catalog.bestOfferFrom")}{" "}
        <ShopLink offer={offer} className="font-semibold text-stone-900" />
        {offer.seller_verified && (
          <span className="text-stone-500"> · {t("catalog.verifiedSeller")}</span>
        )}
        {offer.seller_record && (
          <RecordLine record={offer.seller_record} className="block pt-0.5" />
        )}
      </p>
      <SaleNote offer={offer} quantity={quantity} />
      <DeliverTo district={district} onChange={onDistrict} estimate={estimate} offer={offer} />
      {inStock && (
        <QuantityPicker
          most={most}
          stock={onNeedChoice ? undefined : offer.stock}
          value={quantity}
          onChange={onQuantity}
        >
          {phone && quantity > 1 && (
            <p className="text-stone-600">
              <span className="money text-base font-semibold text-stone-900">
                {formatNpr(delivered(offer, estimate, quantity), lang)}
              </span>{" "}
              {estimate ? t("shopUI.delivered", { district }) : t("shopUI.estimated")}
            </p>
          )}
        </QuantityPicker>
      )}
      {!phone && addButton}
      {!phone && buyButton}
      {!phone && answer}
      {phone && (
        <div className="page-actions flex flex-col gap-2">
          {answer}
          <div className="grid auto-cols-fr grid-flow-col gap-3">
            {buyButton}
            {addButton}
          </div>
        </div>
      )}
      <BuyerProtection />
    </div>
  );
}

/** What just happened, how many the cart now holds, and the way there. */
function Added({ cart, offerId }: { cart: Cart; offerId: string }) {
  const { t, i18n } = useTranslation();
  const count =
    cart.groups.flatMap((g) => g.items).find((i) => i.offer_id === offerId)?.quantity ?? 1;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-juniper-50 pr-1 pl-3 text-sm text-juniper-800">
      <p className="flex items-center gap-2 py-1.5 font-semibold">
        <Icon name="check" className="size-5 shrink-0" />
        <span>
          {count > 1
            ? t("cart.addedTotal", { n: formatNumber(count, i18n.language) })
            : t("cart.added")}
        </span>
      </p>
      <Link
        to="/cart"
        className="inline-flex min-h-11 shrink-0 items-center px-2 font-semibold underline underline-offset-4"
      >
        {t("cart.view")}
      </Link>
    </div>
  );
}

/** A running festival sale. It covers a line only if all of it fits in what the sale has left. */
function SaleNote({ offer, quantity }: { offer: Offer; quantity: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  if (!offer.sale || offer.sale_price_paisa == null) return null;
  const usual = formatNpr(offer.price_paisa, lang);
  return (
    <div className="space-y-1 rounded-lg bg-brass-50 px-3 py-2 text-sm text-stone-800">
      <p>
        <Link to={`/sale/${offer.sale.slug}`} className="font-semibold text-brand-800 underline">
          {saleName(offer.sale, lang)}
        </Link>{" "}
        {t("sale.offerNote", {
          price: formatNpr(offer.sale_price_paisa, lang),
          usual,
          count: offer.sale.units_left,
          n: formatNumber(offer.sale.units_left, lang),
        })}
      </p>
      <p aria-live="polite" className="font-semibold empty:hidden">
        {!fitsSale(offer, quantity) &&
          t("sale.tooMany", { n: formatNumber(quantity, lang), price: usual })}
      </p>
    </div>
  );
}

type QuantityProps = {
  /** What several pieces cost together. */
  children: ReactNode;
  most: number;
  stock: number | undefined;
  value: number;
  onChange: (quantity: number) => void;
};

function QuantityPicker({ most, stock, value, onChange, children }: QuantityProps) {
  const { t, i18n } = useTranslation();
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor={id} className="font-medium text-stone-800">
        {t("cart.quantityLabel")}
      </label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="field w-auto min-w-18 text-sm"
      >
        {Array.from({ length: most }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {formatNumber(n, i18n.language)}
          </option>
        ))}
      </select>
      {stock != null && (
        <span className="text-stone-600">{t("catalog.inStock", { count: stock })}</span>
      )}
      <div aria-live="polite" className="empty:hidden">
        {children}
      </div>
    </div>
  );
}

function DeliverTo({
  district,
  onChange,
  estimate,
  offer,
}: {
  district: string;
  onChange: (district: string) => void;
  estimate: DeliveryEstimate | undefined;
  offer: Offer;
}) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="font-medium text-stone-800">
          {t("delivery.deliverTo")}
        </label>
        <DistrictSelect
          id={id}
          value={district}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t("delivery.chooseDistrict")}
          className="field min-w-0 flex-1 text-sm"
        />
      </div>
      <div className="space-y-1 text-stone-700" aria-live="polite">
        <p>
          {estimate ? (
            <EstimateText estimate={estimate} />
          ) : (
            <>
              {t("catalog.deliveryDays", {
                min: offer.delivery_days_min,
                max: offer.delivery_days_max,
              })}
              {offer.cod_available && ` · ${t("catalog.cod")}`}
            </>
          )}
        </p>
        {district && offer.stock > 0 && <FestivalArrival estimate={estimate} />}
      </div>
    </div>
  );
}
