import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { CartItem } from "../../api/client";
import { FloatingNotice, NOTICE_ACTION } from "../../components/FloatingNotice";
import { productName } from "../../lib/productName";
import { usePutBack } from "./api";
import { cartErrorKey } from "./errors";

type Props = { item: CartItem; onClose: () => void };

/** The cart page's heading, where the keyboard goes when this notice closes. */
export const CART_TITLE_ID = "cart-title";

/**
 * What was just taken out of the cart, with the way back. It also shows when the cart is now
 * empty, and stays until the buyer undoes, closes it or leaves the page.
 */
export function RemovedNotice({ item, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const putBack = usePutBack();

  // "Remove" went away together with its line, so the keyboard would be lost.
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => document.getElementById(CART_TITLE_ID)?.focus({ preventScroll: true });
  }, []);

  return (
    <FloatingNotice
      boxRef={box}
      role="status"
      title={t("cart.removed")}
      onClose={onClose}
      action={
        <button
          type="button"
          disabled={putBack.isPending}
          onClick={() => putBack.mutate(item, { onSuccess: onClose })}
          className={NOTICE_ACTION}
        >
          {t("cart.undo")}
        </button>
      }
    >
      <p className="truncate text-sm text-brand-100">{productName(item, i18n.language)}</p>
      {putBack.isError && (
        <p role="alert" className="text-sm text-pretty text-white">
          {t(cartErrorKey(putBack.error))}
        </p>
      )}
    </FloatingNotice>
  );
}
