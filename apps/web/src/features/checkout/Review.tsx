import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { CheckoutQuote, PlaceOrderRequest } from "../../api/client";
import { BuyerProtection } from "../../components/BuyerProtection";
import { formatNpr } from "../../lib/money";
import { moveTo } from "../../lib/moveTo";
import { cartErrorKey } from "../cart/errors";
import { goToPayment, usePlaceOrder } from "../orders/api";
import { AddressSummary } from "./AddressSummary";
import { GiftOption, type GiftState } from "./GiftOption";
import { DiscountRow } from "./OrderSummary";
import { PaymentChoice } from "./PaymentChoice";
import { DeliveryChoice, PickupSummary } from "./pickup";
import { QualityHints } from "./QualityHints";
import { Shipments } from "./Shipments";
import { WhatNext } from "./WhatNext";

type QuoteTarget = Pick<
  PlaceOrderRequest,
  "address_id" | "address" | "coupon_code" | "pickup_point_id"
>;

export function Review({
  estimatedFee,
  quote,
  target,
  busy,
  onPickup,
  onRequote,
  coupon,
}: {
  /** What the cart said, if it knew. */
  estimatedFee: number | undefined;
  quote: CheckoutQuote;
  target: QuoteTarget;
  busy: boolean;
  onPickup: (pointId: string | null) => void;
  onRequote: () => void;
  coupon: ReactNode;
}) {
  const navigate = useNavigate();
  const place = usePlaceOrder();
  // One key per priced quote (a new address remounts Review; a coupon changes the quote): a
  // double click or a network retry places the order once.
  const idempotencyKey = useMemo(() => (quote ? crypto.randomUUID() : ""), [quote]);
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const firstAvailable = quote.payment_options.find((o) => o.available)?.method;
  const [method, setMethod] = useState(firstAvailable ?? "");
  const codOption = quote.payment_options.find((o) => o.method === "cod");
  const deposit = codOption?.deposit_paisa ?? 0;
  const gateways = useMemo(
    () => quote.payment_options.filter((o) => o.method !== "cod" && o.available),
    [quote],
  );
  const [depositMethod, setDepositMethod] = useState(gateways[0]?.method ?? "");
  const needsDeposit = method === "cod" && deposit > 0;
  useEffect(() => {
    if (!quote.payment_options.some((option) => option.method === method && option.available))
      setMethod(firstAvailable ?? "");
    if (!gateways.some((option) => option.method === depositMethod))
      setDepositMethod(gateways[0]?.method ?? "");
  }, [quote, firstAvailable, method, depositMethod, gateways]);
  const [gift, setGift] = useState<GiftState>({ gift: false, message: "" });
  const [collecting, setCollecting] = useState(Boolean(quote.address.pickup_point));
  // Without a chosen point the order would go to the door, which is not what the buyer asked for.
  const pointMissing = collecting && !quote.address.pickup_point;
  const heading = useRef<HTMLHeadingElement>(null);

  // A new quote means the buyer just pressed Continue: bring the review into view (on a phone
  // it is below the whole address form) and move focus to it for keyboard and screen readers.
  useEffect(() => {
    moveTo(heading.current, "start");
  }, []);

  return (
    <section aria-labelledby="review-heading" className="surface scroll-mt-4 space-y-6 p-4 sm:p-6">
      <h2
        id="review-heading"
        ref={heading}
        tabIndex={-1}
        className="scroll-mt-28 text-xl font-semibold focus:outline-none"
      >
        {t("checkout.reviewStep")}
      </h2>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold text-stone-600">{t("checkout.deliveringTo")}</h3>
        <AddressSummary address={quote.address} />
        {!quote.address.pickup_point && <QualityHints flags={quote.address.quality_flags} />}
      </div>

      {estimatedFee != null && quote.delivery_fee_paisa !== estimatedFee && (
        <p
          role="status"
          className="rounded-lg bg-brass-50 px-4 py-3 text-sm text-stone-800 ring-1 ring-brass-200"
        >
          {t("checkout.changedFee", {
            before: formatNpr(estimatedFee, lang),
            after: formatNpr(quote.delivery_fee_paisa, lang),
          })}
        </p>
      )}
      <DeliveryChoice
        quote={quote}
        busy={busy}
        collecting={collecting}
        onCollecting={setCollecting}
        onChoose={onPickup}
      />
      {quote.address.pickup_point && (
        <PickupSummary point={quote.address.pickup_point} heading={t("checkout.pickup.at")} />
      )}

      <Shipments quote={quote} />

      <PaymentChoice
        quote={quote}
        method={method}
        onMethod={setMethod}
        gateways={gateways}
        depositMethod={depositMethod}
        onDepositMethod={setDepositMethod}
      />

      <GiftOption
        value={gift}
        onChange={setGift}
        codTotal={method === "cod" ? quote.total_paisa - (needsDeposit ? deposit : 0) : null}
      />

      {coupon}

      <dl className="space-y-1.5 border-t border-stone-200 pt-3 text-sm [&_dd]:money">
        <div className="flex justify-between">
          <dt>{t("cart.subtotal")}</dt>
          <dd>{formatNpr(quote.subtotal_paisa, lang)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("cart.delivery")}</dt>
          <dd>{formatNpr(quote.delivery_fee_paisa, lang)}</dd>
        </div>
        <DiscountRow quote={quote} />
        <div className="flex items-baseline justify-between pt-1 text-lg font-semibold">
          <dt>{t("cart.total")}</dt>
          <dd className="font-display text-2xl">{formatNpr(quote.total_paisa, lang)}</dd>
        </div>
      </dl>

      {method && (
        <WhatNext method={method} total={quote.total_paisa - (needsDeposit ? deposit : 0)} />
      )}

      <div className="space-y-2">
        {place.error && (
          <div
            role="alert"
            className="space-y-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800"
          >
            <p>{t(cartErrorKey(place.error))}</p>
            {["checkout.errors.priceChanged", "checkout.errors.couponGone"].includes(
              cartErrorKey(place.error),
            ) && (
              <button
                type="button"
                onClick={onRequote}
                className="inline-flex min-h-11 items-center font-semibold underline"
              >
                {t("checkout.continue")}
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          disabled={
            busy ||
            pointMissing ||
            !quote.payment_options.some((option) => option.method === method && option.available) ||
            (needsDeposit && !gateways.some((option) => option.method === depositMethod)) ||
            place.isPending ||
            place.isSuccess
          }
          aria-describedby="place-order-note"
          onClick={() =>
            place.mutate(
              {
                key: idempotencyKey,
                body: {
                  ...target,
                  payment_method: method as PlaceOrderRequest["payment_method"],
                  expected_total_paisa: quote.total_paisa,
                  ...(needsDeposit
                    ? { deposit_method: depositMethod as PlaceOrderRequest["deposit_method"] }
                    : {}),
                  gift: gift.gift,
                  ...(gift.gift ? { gift_message: gift.message.trim() || null } : {}),
                },
              },
              {
                onSuccess: (result) => {
                  if (result.payment) {
                    goToPayment(result.payment);
                    return;
                  }
                  navigate(
                    `/orders?placed=${encodeURIComponent(result.number)}&method=${result.payment_method}`,
                  );
                },
              },
            )
          }
          className="btn-primary min-h-13 w-full text-base"
        >
          {place.isPending ? (
            t("checkout.placing")
          ) : (
            <>
              {t("checkout.placeOrder")}
              {/* The amount rides on the button for sighted buyers; the total row above names
                  it for everyone, so the button's accessible name stays "Place order". */}
              <span aria-hidden="true" className="money font-normal opacity-85">
                · {formatNpr(quote.total_paisa, lang)}
              </span>
            </>
          )}
        </button>
        <p id="place-order-note" className="text-center text-sm text-pretty text-stone-600">
          {busy
            ? t("checkout.coupon.checking")
            : pointMissing
              ? t("checkout.pickup.choose")
              : needsDeposit
                ? null
                : method === "cod"
                  ? t("checkout.codNote")
                  : method
                    ? t("checkout.prepaidNote", { method: t(`checkout.payment.${method}`) })
                    : null}
        </p>
        <div className="text-center">
          <BuyerProtection />
        </div>
      </div>
    </section>
  );
}
