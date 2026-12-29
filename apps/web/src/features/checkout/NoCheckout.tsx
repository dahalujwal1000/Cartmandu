import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/EmptyState";
import type { useCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { KeepShopping } from "../storefront/KeepShopping";

/** Nothing to check out, a cart that needs a change, or a cart that could not be read. */
export function NoCheckout({ cart }: { cart: ReturnType<typeof useCart> }) {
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
