import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { CheckoutQuote } from "../../api/client";
import { useCurrentUser } from "../auth/api";
import { SignInLink } from "../auth/login/LoginDialog";

const LESS_IN_THE_CART = ["high_order_value", "many_items"];
const STEP = "inline-flex min-h-11 items-center font-semibold text-brand-700 underline";

/** Why nothing can be paid with, and what can change that. [id] is for the button that waits. */
export function NoPayment({
  id,
  quote,
  onCollect,
  onAddress,
}: {
  id: string;
  quote: CheckoutQuote;
  onCollect: () => void;
  onAddress: () => void;
}) {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const cod = quote.payment_options.find((option) => option.method === "cod");
  const reasons: string[] = cod?.deposit_reasons ?? [];
  const district = quote.address.pickup_point?.district ?? quote.address.district;
  const sellers = quote.shipments.filter((s) => !s.cod_available).map((s) => s.seller_name);
  const nobodyThere = cod?.reason === "cod_not_in_area";
  const why = nobodyThere
    ? t("checkout.noPayment.area", { district })
    : cod?.reason === "cod_not_offered"
      ? t("checkout.noPayment.seller", { seller: sellers.join(", ") })
      : t(
          cod?.reason === "deposit_unavailable"
            ? "checkout.noPayment.deposit"
            : "checkout.noPayment.none",
        );
  const signIn = !user.data && reasons.includes("guest_checkout");
  const change = nobodyThere || reasons.includes("incomplete_address");
  const lessInCart = LESS_IN_THE_CART.some((reason) => reasons.includes(reason));
  return (
    <div className="space-y-1 rounded-lg bg-brass-50 px-4 py-3 text-sm text-brass-900 ring-1 ring-brass-200">
      <p id={id}>{why}</p>
      {reasons.length > 0 && (
        <>
          <p>{t("checkout.depositWhy")}</p>
          <ul className="list-disc pl-5">
            {reasons.map((reason) => (
              <li key={reason}>{t(`risk.reasons.${reason}`)}</li>
            ))}
          </ul>
        </>
      )}
      <div className="flex flex-wrap gap-x-5">
        {nobodyThere && (
          <button type="button" onClick={onCollect} className={STEP}>
            {t("checkout.pickup.collect")}
          </button>
        )}
        {change && (
          <button type="button" onClick={onAddress} className={STEP}>
            {t("checkout.noPayment.change")}
          </button>
        )}
        {signIn && (
          <SignInLink from="/checkout" className={STEP}>
            {t("auth.login.submit")}
          </SignInLink>
        )}
        {(lessInCart || (!change && !signIn)) && (
          <Link to="/cart" className={STEP}>
            {t("checkout.backToCart")}
          </Link>
        )}
      </div>
    </div>
  );
}
