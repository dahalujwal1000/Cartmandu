import { BuyerProtection } from "../../components/BuyerProtection";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import type { AddressInput, Cart, CheckoutQuote, PlaceOrderRequest } from "../../api/client";
import { MoneyThread } from "../../components/MoneyThread";
import { Box, Loading, TitleBox } from "../../components/Skeletons";
import { formatDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { moveTo } from "../../lib/moveTo";
import { useCurrentUser } from "../auth/api";
import { useCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { useCartDelivery } from "../cart/parcels";
import { KeepShopping } from "../storefront/KeepShopping";
import { EmptyState } from "../../components/EmptyState";
import { OptionText } from "../../components/OptionText";
import { tickedCount, tickedItems } from "../cart/ticked";
import { goToPayment, usePlaceOrder } from "../orders/api";
import { useAddresses, useQuote, useSaveAddress } from "./api";
import { AddressForm } from "./AddressForm";
import { AddressSummary } from "./AddressSummary";
import { CouponBox } from "./CouponBox";
import { GiftOption, type GiftState } from "./GiftOption";
import { DeliveryChoice, PickupSummary } from "./pickup";
import { QualityHints } from "./QualityHints";
import { SignInLink } from "../auth/login/LoginDialog";

const NEW = "new";

export function CheckoutPage() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const cart = useCart();
  const inCart = useCartDelivery(cart.data);
  const isBuyer = user.data?.role === "buyer";
  const addresses = useAddresses(isBuyer);
  const saveAddress = useSaveAddress();
  const quote = useQuote();
  // Re-prices the same address with a coupon code, so the review stays on screen meanwhile.
  const couponQuote = useQuote();
  const resetCoupon = couponQuote.reset;
  useEffect(() => resetCoupon(), [quote.submittedAt, resetCoupon]);
  const [choice, setChoice] = useState<string>("");
  const [saveNew, setSaveNew] = useState(true);

  const saved = addresses.data ?? [];

  // A buyer's saved addresses come first: an empty form that then turns into them would jump.
  if (user.isPending || cart.isPending || (isBuyer && addresses.isPending)) {
    return (
      <Loading className="space-y-6">
        <TitleBox />
        <Box className="h-8 rounded" />
        <div className="grid gap-6 lg:grid-cols-[1fr_21rem] lg:items-start">
          <Box className="h-108 rounded-xl" />
          <Box className="h-84 rounded-xl max-lg:hidden" />
        </div>
      </Loading>
    );
  }
  if (user.data && !isBuyer) return <EmptyState level={1} title={t("cart.errors.buyersOnly")} />;
  if (cart.isError || !cart.data.can_checkout) return <NoCheckout cart={cart} />;

  // Until the buyer picks one, the first saved address: the default.
  const mode = isBuyer ? choice || (saved[0]?.id ?? NEW) : NEW;
  const error = quote.error ?? saveAddress.error;
  // A code that did not apply leaves the plain quote in charge: it is never sent with the order.
  const withCoupon = couponQuote.data?.coupon?.applied ? couponQuote : null;
  const shown = withCoupon?.data ?? quote.data;
  const shownTarget = withCoupon?.variables ?? quote.variables;

  // Door or pickup point (N13): re-price the same address; a typed coupon is dropped and can be
  // applied again to the new price.
  function choosePickup(pointId: string | null) {
    const base = quote.variables;
    if (!base) return;
    const address =
      "address_id" in base ? { address_id: base.address_id } : { address: base.address };
    quote.mutate(pointId ? { ...address, pickup_point_id: pointId } : address);
  }

  function quoteTyped(address: AddressInput) {
    if (isBuyer && saveNew) {
      saveAddress.mutate(
        { body: { ...address, is_default: saved.length === 0 } },
        {
          onSuccess: (created) => {
            setChoice(created.id);
            quote.mutate({ address_id: created.id });
          },
        },
      );
    } else {
      quote.mutate({ address });
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">{t("checkout.title")}</h1>
      <ol aria-label={t("checkout.title")} className="grid grid-cols-3 gap-2 text-sm font-medium">
        {(["cart", "delivery", "review"] as const).map((step, index) => {
          const current = shown ? 2 : 1;
          return (
            <li
              key={step}
              aria-current={current === index ? "step" : undefined}
              className={`border-t-[3px] pt-2 ${index === current ? "border-brand-700 font-semibold text-brand-900" : index < current ? "border-juniper-700 text-juniper-800" : "border-stone-200 text-stone-600"}`}
            >
              {t("checkout.steps." + step)}
            </li>
          );
        })}
      </ol>
      <PhoneSummary cart={cart.data} quote={shown} />

      <div className="grid gap-6 lg:grid-cols-[1fr_21rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <section aria-labelledby="address-heading" className="surface space-y-4 p-4 sm:p-6">
            <h2 id="address-heading" className="text-xl font-semibold">
              {t("checkout.addressStep")}
            </h2>

            {!user.data && (
              <p className="text-sm text-stone-700">
                {t("checkout.guestNote")}{" "}
                <SignInLink from="/checkout" className="font-medium text-brand-700 underline">
                  {t("checkout.signIn")}
                </SignInLink>
              </p>
            )}

            {isBuyer && saved.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="sr-only">{t("checkout.savedAddresses")}</legend>
                {saved.map((address) => (
                  <label
                    key={address.id}
                    className={`flex cursor-pointer gap-3 rounded-lg border p-3.5 ${
                      mode === address.id
                        ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600"
                        : "border-stone-200 hover:border-stone-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="address"
                      value={address.id}
                      checked={mode === address.id}
                      onChange={() => {
                        setChoice(address.id);
                        quote.reset();
                      }}
                      className="mt-1"
                    />
                    <span className="flex-1">
                      <AddressSummary address={address} />
                      {address.is_default && (
                        <span className="mt-1 inline-block text-xs font-medium text-brand-700">
                          {t("address.default")}
                        </span>
                      )}
                    </span>
                  </label>
                ))}
                <label
                  className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border p-3.5 ${
                    mode === NEW
                      ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600"
                      : "border-stone-200 hover:border-stone-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="address"
                    value={NEW}
                    checked={mode === NEW}
                    onChange={() => {
                      setChoice(NEW);
                      quote.reset();
                    }}
                  />
                  <span className="text-sm font-medium">{t("checkout.newAddress")}</span>
                </label>
              </fieldset>
            )}

            {mode === NEW ? (
              <AddressForm
                submitLabel={t("checkout.continue")}
                busy={quote.isPending || saveAddress.isPending}
                onSubmit={quoteTyped}
                onEdit={() => quote.data && quote.reset()}
                extra={
                  isBuyer && (
                    <label className="flex min-h-11 items-center gap-2.5 text-sm">
                      <input
                        type="checkbox"
                        checked={saveNew}
                        onChange={(e) => setSaveNew(e.target.checked)}
                      />
                      {t("checkout.saveAddress")}
                    </label>
                  )
                }
              />
            ) : (
              <button
                type="button"
                disabled={quote.isPending}
                onClick={() => quote.mutate({ address_id: mode })}
                className="btn-primary px-6 max-sm:w-full"
              >
                {t("checkout.continue")}
              </button>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
                {t(cartErrorKey(error))}
              </p>
            )}
          </section>

          {shown && shownTarget && (
            <Review
              key={quote.submittedAt}
              estimatedFee={inCart.fee}
              quote={shown}
              target={shownTarget}
              busy={quote.isPending || couponQuote.isPending}
              onPickup={choosePickup}
              onRequote={() =>
                withCoupon?.variables
                  ? couponQuote.mutate(withCoupon.variables)
                  : quote.variables && quote.mutate(quote.variables)
              }
              coupon={
                <CouponBox
                  key={couponQuote.data?.coupon?.applied ? "applied" : "entry"}
                  result={couponQuote.data?.coupon ?? undefined}
                  busy={couponQuote.isPending}
                  failed={couponQuote.isError}
                  onApply={(code) =>
                    quote.variables && couponQuote.mutate({ ...quote.variables, coupon_code: code })
                  }
                  onRemove={() => couponQuote.reset()}
                />
              }
            />
          )}
        </div>
        <OrderAside cart={cart.data} quote={shown} />
      </div>
    </div>
  );
}

/** What is being bought, beside the steps on wide screens. Delivery is priced at review. */
function OrderAside({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t } = useTranslation();

  return (
    <aside
      aria-labelledby="order-heading"
      className="surface hidden space-y-3 p-5 lg:sticky lg:top-24 lg:block"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="order-heading" className="text-lg font-semibold">
          {t("cart.summary")}
        </h2>
        <Link to="/cart" className="text-sm font-medium text-brand-700 hover:underline">
          {t("checkout.editCart")}
        </Link>
      </div>
      <SummaryItems cart={cart} />
      <SummaryTotals cart={cart} quote={quote} />
      {!quote && <p className="text-xs text-stone-600">{t("checkout.deliveryAtReview")}</p>}
    </aside>
  );
}

/** Phones: the total stays in view at the top, with the items one tap away. */
function PhoneSummary({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <details className="surface group lg:hidden">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-medium">
          {quote ? t("cart.summary") : t("shopUI.subtotal")}{" "}
          <span className="text-sm font-normal text-stone-600">
            {t("cart.itemCount", { count: tickedCount(cart) })}
          </span>
          {!quote && (
            <span className="block pb-2 text-xs font-normal text-stone-600">
              {t("checkout.deliveryAtReview")}
            </span>
          )}
        </span>
        <span className="flex items-center gap-2">
          <span className="money font-display text-lg font-semibold">
            {formatNpr(quote ? quote.total_paisa : cart.subtotal_paisa, lang)}
          </span>
          <svg
            viewBox="0 0 16 16"
            className="h-4 w-4 text-stone-500 transition-transform group-open:rotate-180"
            fill="none"
            aria-hidden="true"
          >
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </span>
      </summary>
      <div className="space-y-3 border-t border-stone-200 px-4 py-3">
        <SummaryItems cart={cart} />
        <SummaryTotals cart={cart} quote={quote} />
      </div>
    </details>
  );
}

function SummaryItems({ cart }: { cart: Cart }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const items = tickedItems(cart);
  const others = cart.groups.some((group) => group.items.some((i) => !items.includes(i)));
  return (
    <>
      <ul className="space-y-2 text-sm">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3">
            <span className="min-w-0 text-stone-700">
              <span className="line-clamp-2">{productName(item, lang)}</span>
              <OptionText
                attributes={item.variant_attributes}
                className="block text-xs text-stone-600"
              />
              <span className="text-xs text-stone-500">× {formatNumber(item.quantity, lang)}</span>
            </span>
            <span className="money">{formatNpr(item.line_total_paisa, lang)}</span>
          </li>
        ))}
      </ul>
      {others && <p className="text-xs text-stone-600">{t("checkout.othersStay")}</p>}
    </>
  );
}

function SummaryTotals({ cart, quote }: { cart: Cart; quote: CheckoutQuote | undefined }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <dl className="space-y-1.5 border-t border-stone-200 pt-2.5 text-sm [&_dd]:money">
      <div className="flex justify-between">
        <dt>{t("cart.subtotal")}</dt>
        <dd>{formatNpr(quote ? quote.subtotal_paisa : cart.subtotal_paisa, lang)}</dd>
      </div>
      {quote && (
        <>
          <div className="flex justify-between">
            <dt>{t("cart.delivery")}</dt>
            <dd>{formatNpr(quote.delivery_fee_paisa, lang)}</dd>
          </div>
          <DiscountRow quote={quote} />
          <div className="flex justify-between text-base font-semibold">
            <dt>{t("cart.total")}</dt>
            <dd>{formatNpr(quote.total_paisa, lang)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

function DiscountRow({ quote }: { quote: CheckoutQuote }) {
  const { t, i18n } = useTranslation();
  if (!quote.discount_paisa || !quote.coupon?.applied) return null;
  return (
    <div className="flex justify-between text-juniper-800">
      <dt>{t("checkout.coupon.row", { code: quote.coupon.code })}</dt>
      <dd>−{formatNpr(quote.discount_paisa, i18n.language)}</dd>
    </div>
  );
}

/** Nothing to check out, a cart that needs a change, or a cart that could not be read. */
function NoCheckout({ cart }: { cart: ReturnType<typeof useCart> }) {
  const { t } = useTranslation();
  const back = { to: "/cart", label: t("checkout.backToCart") };
  if (cart.isError)
    return <EmptyState level={1} title={t(cartErrorKey(cart.error))} action={back} />;
  if (cart.data?.groups.length) {
    return (
      <EmptyState
        level={1}
        title={t("checkout.notReady.title")}
        hint={t("checkout.notReady.hint")}
        action={back}
      />
    );
  }
  return (
    <div className="space-y-8">
      <EmptyState
        level={1}
        title={t("checkout.nothing.title")}
        hint={t("checkout.nothing.hint")}
        action={{ to: "/products", label: t("cart.browse") }}
      />
      <KeepShopping />
    </div>
  );
}

/** Before the buyer commits: where their money goes next, on the money thread. */
function WhatNext({ method, total }: { method: string; total: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cod = method === "cod";
  return (
    <div className="-mx-4 border-y border-brass-200 bg-brass-50 px-4 py-5 sm:-mx-6 sm:px-6">
      <h3 className="font-display text-lg font-semibold text-brass-900">
        {t("checkout.next.title")}
      </h3>
      <MoneyThread
        current={-1}
        className="mt-4"
        steps={
          cod
            ? [
                {
                  key: "place",
                  label: t("checkout.next.place"),
                  detail: t("checkout.next.codPlace"),
                },
                {
                  key: "door",
                  label: t("checkout.next.door"),
                  detail: t("checkout.next.doorDetail"),
                },
                {
                  key: "code",
                  label: t("checkout.next.code"),
                  detail: t("checkout.next.codCode", { amount: formatNpr(total, lang) }),
                },
              ]
            : [
                {
                  key: "place",
                  label: t("checkout.next.pay"),
                  detail: t("checkout.next.prepaidPay"),
                },
                {
                  key: "door",
                  label: t("checkout.next.door"),
                  detail: t("checkout.next.doorDetail"),
                },
                {
                  key: "code",
                  label: t("checkout.next.code"),
                  detail: t("checkout.next.prepaidCode"),
                },
              ]
        }
      />
    </div>
  );
}

const REASON_KEYS = {
  cod_not_offered: "checkout.payment.codNotOffered",
  cod_not_in_area: "checkout.payment.codNotInArea",
  coming_soon: "checkout.payment.comingSoon",
  deposit_unavailable: "checkout.payment.depositUnavailable",
} as const;

type QuoteTarget = Pick<
  PlaceOrderRequest,
  "address_id" | "address" | "coupon_code" | "pickup_point_id"
>;

function Review({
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
  coupon: React.ReactNode;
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
  const depositReasons = codOption?.deposit_reasons ?? [];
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

      <ol className="divide-y divide-stone-200 border-y border-stone-200">
        {quote.shipments.map((shipment, index) => (
          <li key={shipment.seller_id} className="py-3.5">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">
                {t("checkout.shipment", { n: index + 1, seller: shipment.seller_name })}
              </span>
              <span className="text-sm font-medium text-juniper-700">
                {shipment.earliest_date === shipment.latest_date
                  ? t("checkout.arrivesOn", {
                      date: formatDay(shipment.earliest_date, lang, { bs: true }),
                    })
                  : t("checkout.arrivesBetween", {
                      from: formatDay(shipment.earliest_date, lang, { bs: true }),
                      to: formatDay(shipment.latest_date, lang, { bs: true }),
                    })}
              </span>
            </p>
            <ul className="mt-2 space-y-1 text-sm text-stone-700">
              {shipment.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span>
                    {productName(item, lang)} × {formatNumber(item.quantity, lang)}
                    <OptionText
                      attributes={item.variant_attributes}
                      className="block font-medium text-stone-800"
                    />
                  </span>
                  <span className="money">{formatNpr(item.line_total_paisa, lang)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 text-stone-600">
                <span>
                  {t("checkout.deliveryFrom", { district: shipment.ships_from_district })}
                </span>
                <span>
                  {shipment.delivery_fee_paisa > 0
                    ? formatNpr(shipment.delivery_fee_paisa, lang)
                    : t("cart.freeDelivery")}
                </span>
              </li>
            </ul>
          </li>
        ))}
      </ol>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold text-stone-600">
          {t("checkout.paymentStep")}
        </legend>
        {quote.payment_options.map((option) => (
          <label
            key={option.method}
            className={`flex min-h-13 items-center gap-3 rounded-lg border px-3.5 py-3 ${
              !option.available
                ? "border-stone-200 bg-stone-50 text-stone-500"
                : method === option.method
                  ? "cursor-pointer border-brand-600 bg-brand-50 ring-1 ring-brand-600"
                  : "cursor-pointer border-stone-200 hover:border-stone-300"
            }`}
          >
            <input
              type="radio"
              name="payment"
              value={option.method}
              disabled={!option.available}
              checked={method === option.method}
              onChange={() => setMethod(option.method)}
            />
            <span className="flex-1 font-semibold">{t(`checkout.payment.${option.method}`)}</span>
            {option.reason && (
              <span className="text-right text-xs">{t(REASON_KEYS[option.reason])}</span>
            )}
          </label>
        ))}
        {needsDeposit && (
          <div className="space-y-2 rounded-lg border border-brass-200 bg-brass-50 p-3.5 text-sm text-brass-900">
            <p>
              {t("checkout.depositNote", {
                deposit: formatNpr(deposit, lang),
                rest: formatNpr(quote.total_paisa - deposit, lang),
              })}
            </p>
            {depositReasons.length > 0 && (
              <div>
                <p>{t("checkout.depositWhy")}</p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {depositReasons.map((code) => (
                    <li key={code}>{t(`risk.reasons.${code}`)}</li>
                  ))}
                </ul>
              </div>
            )}
            <label className="flex items-center gap-2">
              <span>{t("checkout.depositWith")}</span>
              <select
                value={depositMethod}
                onChange={(e) => setDepositMethod(e.target.value)}
                className="field w-auto"
              >
                {gateways.map((g) => (
                  <option key={g.method} value={g.method}>
                    {t(`checkout.payment.${g.method}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </fieldset>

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
