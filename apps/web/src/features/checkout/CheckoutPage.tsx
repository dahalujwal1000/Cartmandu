import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import type { AddressInput, Cart, CheckoutQuote, PlaceOrderRequest } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { useCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { goToPayment, usePlaceOrder } from "../orders/api";
import { useAddresses, useQuote, useSaveAddress } from "./api";
import { AddressForm } from "./AddressForm";
import { AddressSummary } from "./AddressSummary";
import { QualityHints } from "./QualityHints";

const NEW = "new";

export function CheckoutPage() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const cart = useCart();
  const isBuyer = user.data?.role === "buyer";
  const addresses = useAddresses(isBuyer);
  const saveAddress = useSaveAddress();
  const quote = useQuote();
  const [choice, setChoice] = useState<string>("");
  const [saveNew, setSaveNew] = useState(true);

  // Pre-select the default address once saved addresses arrive.
  const saved = useMemo(() => addresses.data ?? [], [addresses.data]);
  useEffect(() => {
    if (!choice && addresses.isSuccess) setChoice(saved[0]?.id ?? NEW);
  }, [choice, addresses.isSuccess, saved]);

  if (user.isPending || cart.isPending) {
    return <p aria-busy="true">{t("common.loading")}</p>;
  }
  if (user.data && !isBuyer) {
    return <Notice text={t("cart.errors.buyersOnly")} />;
  }
  if (cart.isError || !cart.data.can_checkout) {
    return (
      <Notice
        text={t("checkout.errors.cartNotReady")}
        link="/cart"
        linkText={t("checkout.backToCart")}
      />
    );
  }

  const mode = isBuyer ? choice || NEW : NEW;
  const error = quote.error ?? saveAddress.error;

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
      <h1 className="text-2xl font-bold">{t("checkout.title")}</h1>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          <section
            aria-labelledby="address-heading"
            className="space-y-4 rounded-lg border border-stone-200 bg-white p-4"
          >
            <h2 id="address-heading" className="text-lg font-semibold">
              {t("checkout.addressStep")}
            </h2>

            {!user.data && (
              <p className="text-sm text-stone-700">
                {t("checkout.guestNote")}{" "}
                <Link
                  to="/login"
                  state={{ from: "/checkout" }}
                  className="text-brand-700 underline"
                >
                  {t("checkout.signIn")}
                </Link>
              </p>
            )}

            {isBuyer && saved.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="sr-only">{t("checkout.savedAddresses")}</legend>
                {saved.map((address) => (
                  <label
                    key={address.id}
                    className={`flex cursor-pointer gap-3 rounded-md border p-3 ${
                      mode === address.id ? "border-brand-600 bg-brand-50" : "border-stone-200"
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
                  className={`flex cursor-pointer items-center gap-3 rounded-md border p-3 ${
                    mode === NEW ? "border-brand-600 bg-brand-50" : "border-stone-200"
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
                    <label className="flex items-center gap-2 text-sm">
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
                className="rounded-md bg-brand-700 px-5 py-2 font-medium text-white hover:bg-brand-900 disabled:opacity-60 max-sm:w-full"
              >
                {t("checkout.continue")}
              </button>
            )}

            {error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                {t(cartErrorKey(error))}
              </p>
            )}
          </section>

          {quote.data && quote.variables && (
            <Review
              key={quote.submittedAt}
              quote={quote.data}
              target={quote.variables}
              onRequote={() => quote.variables && quote.mutate(quote.variables)}
            />
          )}
        </div>
        <OrderAside cart={cart.data} />
      </div>
    </div>
  );
}

/** What is being bought, beside the steps on wide screens. Delivery is priced at review. */
function OrderAside({ cart }: { cart: Cart }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const items = cart.groups.flatMap((group) => group.items);

  return (
    <aside
      aria-labelledby="order-heading"
      className="hidden space-y-3 rounded-lg border border-stone-200 bg-white p-4 lg:sticky lg:top-4 lg:block"
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="order-heading" className="font-semibold">
          {t("cart.summary")}
        </h2>
        <Link to="/cart" className="text-sm text-brand-700 hover:underline">
          {t("checkout.editCart")}
        </Link>
      </div>
      <ul className="space-y-2 text-sm">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between gap-3">
            <span className="min-w-0 text-stone-700">
              <span className="line-clamp-2">{item.name_en}</span>
              <span className="text-xs text-stone-500">× {formatNumber(item.quantity, lang)}</span>
            </span>
            <span className="money">{formatNpr(item.line_total_paisa, lang)}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-medium">
        <span>{t("cart.subtotal")}</span>
        <span className="money">{formatNpr(cart.subtotal_paisa, lang)}</span>
      </div>
      <p className="text-xs text-stone-500">{t("checkout.deliveryAtReview")}</p>
    </aside>
  );
}

function Notice({ text, link, linkText }: { text: string; link?: string; linkText?: string }) {
  return (
    <div className="mx-auto max-w-md space-y-3 py-10 text-center">
      <p>{text}</p>
      {link && (
        <Link to={link} className="text-brand-700 underline">
          {linkText}
        </Link>
      )}
    </div>
  );
}

const REASON_KEYS = {
  cod_not_offered: "checkout.payment.codNotOffered",
  cod_not_in_area: "checkout.payment.codNotInArea",
  coming_soon: "checkout.payment.comingSoon",
  deposit_unavailable: "checkout.payment.depositUnavailable",
} as const;

type QuoteTarget = Pick<PlaceOrderRequest, "address_id" | "address">;

function Review({
  quote,
  target,
  onRequote,
}: {
  quote: CheckoutQuote;
  target: QuoteTarget;
  onRequote: () => void;
}) {
  const navigate = useNavigate();
  const place = usePlaceOrder();
  // One key per priced quote (Review remounts for each quote): a double click or a network
  // retry places the order once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const firstAvailable = quote.payment_options.find((o) => o.available)?.method;
  const [method, setMethod] = useState(firstAvailable ?? "");
  const deposit = quote.payment_options.find((o) => o.method === "cod")?.deposit_paisa ?? 0;
  const gateways = quote.payment_options.filter((o) => o.method !== "cod" && o.available);
  const [depositMethod, setDepositMethod] = useState(gateways[0]?.method ?? "");
  const needsDeposit = method === "cod" && deposit > 0;

  return (
    <section
      aria-labelledby="review-heading"
      className="space-y-5 rounded-lg border border-stone-200 bg-white p-4"
    >
      <h2 id="review-heading" className="text-lg font-semibold">
        {t("checkout.reviewStep")}
      </h2>

      <div className="space-y-2">
        <h3 className="text-sm font-medium text-stone-600">{t("checkout.deliveringTo")}</h3>
        <AddressSummary address={quote.address} />
        <QualityHints flags={quote.address.quality_flags} />
      </div>

      <ol className="space-y-3">
        {quote.shipments.map((shipment, index) => (
          <li key={shipment.seller_id} className="rounded-md border border-stone-200 p-3">
            <p className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-medium">
                {t("checkout.shipment", { n: index + 1, seller: shipment.seller_name })}
              </span>
              <span className="text-sm text-brand-800">
                {shipment.earliest_date === shipment.latest_date
                  ? t("checkout.arrivesOn", { date: formatDay(shipment.earliest_date, lang) })
                  : t("checkout.arrivesBetween", {
                      from: formatDay(shipment.earliest_date, lang),
                      to: formatDay(shipment.latest_date, lang),
                    })}
              </span>
            </p>
            <ul className="mt-2 space-y-1 text-sm text-stone-700">
              {shipment.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-3">
                  <span>
                    {item.name_en} × {formatNumber(item.quantity, lang)}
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
        <legend className="text-sm font-medium text-stone-600">{t("checkout.paymentStep")}</legend>
        {quote.payment_options.map((option) => (
          <label
            key={option.method}
            className={`flex items-center gap-3 rounded-md border p-3 text-sm ${
              option.available
                ? "cursor-pointer border-stone-200"
                : "border-stone-100 text-stone-500"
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
            <span className="flex-1 font-medium">{t(`checkout.payment.${option.method}`)}</span>
            {option.reason && <span className="text-xs">{t(REASON_KEYS[option.reason])}</span>}
          </label>
        ))}
        {needsDeposit && (
          <div className="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-950">
            <p>
              {t("checkout.depositNote", {
                deposit: formatNpr(deposit, lang),
                rest: formatNpr(quote.total_paisa - deposit, lang),
              })}
            </p>
            <label className="flex items-center gap-2">
              <span>{t("checkout.depositWith")}</span>
              <select
                value={depositMethod}
                onChange={(e) => setDepositMethod(e.target.value)}
                className="rounded-md border border-stone-300 bg-white px-2 py-1"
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

      <dl className="space-y-1.5 border-t border-stone-200 pt-3 text-sm [&_dd]:money">
        <div className="flex justify-between">
          <dt>{t("cart.subtotal")}</dt>
          <dd>{formatNpr(quote.subtotal_paisa, lang)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("cart.delivery")}</dt>
          <dd>{formatNpr(quote.delivery_fee_paisa, lang)}</dd>
        </div>
        <div className="flex justify-between text-base font-semibold">
          <dt>{t("cart.total")}</dt>
          <dd>{formatNpr(quote.total_paisa, lang)}</dd>
        </div>
      </dl>

      <div className="space-y-2">
        {place.error && (
          <div
            role="alert"
            className="space-y-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            <p>{t(cartErrorKey(place.error))}</p>
            {cartErrorKey(place.error) === "checkout.errors.priceChanged" && (
              <button type="button" onClick={onRequote} className="font-medium underline">
                {t("checkout.continue")}
              </button>
            )}
          </div>
        )}
        <button
          type="button"
          disabled={!method || place.isPending || place.isSuccess}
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
          className="w-full rounded-md bg-brand-700 px-4 py-2.5 font-medium text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {place.isPending ? t("checkout.placing") : t("checkout.placeOrder")}
        </button>
        <p id="place-order-note" className="text-center text-xs text-stone-600">
          {needsDeposit
            ? null
            : method === "cod"
              ? t("checkout.codNote")
              : method
                ? t("checkout.prepaidNote", { method: t(`checkout.payment.${method}`) })
                : null}
        </p>
      </div>
    </section>
  );
}
