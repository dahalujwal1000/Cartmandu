import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { AddressInput } from "../../api/client";
import { EmptyState } from "../../components/EmptyState";
import { Box, Loading, TitleBox } from "../../components/Skeletons";
import { moveTo } from "../../lib/moveTo";
import { useCurrentUser } from "../auth/api";
import { SignInLink } from "../auth/login/LoginDialog";
import { useCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { useCartDelivery } from "../cart/parcels";
import { AddressForm } from "./AddressForm";
import { AddressSummary } from "./AddressSummary";
import { useAddresses, useQuote, useSaveAddress } from "./api";
import { CouponBox } from "./CouponBox";
import type { GiftState } from "./GiftOption";
import { NoCheckout } from "./NoCheckout";
import { OrderAside, PhoneSummary } from "./OrderSummary";
import { Review } from "./Review";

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
  const [feeToDoor, setFeeToDoor] = useState(0);
  const [gift, setGift] = useState<GiftState>({ gift: false, message: "" });
  const addressStep = useRef<HTMLHeadingElement>(null);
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

  // Until the buyer picks one, the first saved address in the district they shop for: the default
  // one, if it is there. When all are somewhere else only the buyer knows which place is meant.
  const there = saved.filter((one) => !inCart.district || one.district === inCart.district);
  const mode = isBuyer && saved.length > 0 ? choice || there[0]?.id : NEW;
  const error = quote.error ?? saveAddress.error;
  // A code that did not apply leaves the plain quote in charge: it is never sent with the order.
  const withCoupon = couponQuote.data?.coupon?.applied ? couponQuote : null;
  const shown = withCoupon?.data ?? quote.data;
  const shownTarget = withCoupon?.variables ?? quote.variables;

  const price = (to: Parameters<typeof quote.mutate>[0]) =>
    quote.mutate(to, {
      onSuccess: (priced) =>
        priced.address.pickup_point ? undefined : setFeeToDoor(priced.delivery_fee_paisa),
    });

  // Door or pickup point (N13): re-price the same address; a typed coupon is dropped and can be
  // applied again to the new price.
  function choosePickup(pointId: string | null) {
    const base = quote.variables;
    if (!base) return;
    const address =
      "address_id" in base ? { address_id: base.address_id } : { address: base.address };
    price(pointId ? { ...address, pickup_point_id: pointId } : address);
  }

  function quoteTyped(address: AddressInput) {
    if (isBuyer && saveNew) {
      saveAddress.mutate(
        { body: { ...address, is_default: saved.length === 0 } },
        {
          onSuccess: (created) => {
            setChoice(created.id);
            price({ address_id: created.id });
          },
        },
      );
    } else {
      price({ address });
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
            <h2
              id="address-heading"
              ref={addressStep}
              tabIndex={-1}
              className="scroll-mt-28 text-xl font-semibold focus:outline-none"
            >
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
              <>
                {!mode && (
                  <p className="rounded-lg bg-brass-50 px-4 py-3 text-sm ring-1 ring-brass-200">
                    {t("checkout.whichPlace", { district: inCart.district })}
                  </p>
                )}
                <button
                  type="button"
                  disabled={quote.isPending || !mode}
                  onClick={() => mode && price({ address_id: mode })}
                  className="btn-primary px-6 max-sm:w-full"
                >
                  {t("checkout.continue")}
                </button>
              </>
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
              cart={cart.data}
              chosenDistrict={inCart.district}
              estimatedFee={inCart.fee}
              feeToDoor={shown.address.pickup_point ? feeToDoor : shown.delivery_fee_paisa}
              quote={shown}
              target={shownTarget}
              gift={gift}
              onGift={setGift}
              busy={quote.isPending || couponQuote.isPending}
              onAddress={() => moveTo(addressStep.current, "start")}
              onPickup={choosePickup}
              onRequote={() =>
                withCoupon?.variables
                  ? couponQuote.mutate(withCoupon.variables)
                  : quote.variables && price(quote.variables)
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
