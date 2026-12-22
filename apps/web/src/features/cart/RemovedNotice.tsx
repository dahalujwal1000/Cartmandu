import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { CartItem } from "../../api/client";
import { Icon } from "../../components/icons";
import { productName } from "../../lib/productName";
import { usePutBack } from "./api";
import { cartErrorKey } from "./errors";

type Props = { item: CartItem; onClose: () => void };

/** The cart page's heading, where the keyboard goes when this notice closes. */
export const CART_TITLE_ID = "cart-title";

/**
 * What was just taken out of the cart, with the way back. It floats above the checkout bar, so it
 * shows wherever the buyer had scrolled to, and also when the cart is now empty. There is no
 * timer: it stays until the buyer undoes, closes it or leaves the page.
 */
export function RemovedNotice({ item, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const putBack = usePutBack();

  // "Remove" went away together with its line, so the keyboard would be lost.
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    return () => document.getElementById(CART_TITLE_ID)?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={box}
      role="status"
      tabIndex={-1}
      aria-labelledby={titleId}
      className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-1 rounded-xl bg-brand-900 py-1 pr-1 pl-4 text-white shadow-[var(--shadow-float)] motion-safe:animate-pop-in sm:bottom-6"
    >
      <div className="min-w-0 flex-1 py-1.5">
        <p id={titleId} className="font-semibold">
          {t("cart.removed")}
        </p>
        <p className="truncate text-sm text-brand-100">{productName(item, i18n.language)}</p>
        {putBack.isError && (
          <p role="alert" className="text-sm text-pretty text-white">
            {t(cartErrorKey(putBack.error))}
          </p>
        )}
      </div>
      <button
        type="button"
        disabled={putBack.isPending}
        onClick={() => putBack.mutate(item, { onSuccess: onClose })}
        className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 font-semibold underline press-navy focus-visible:outline-brass-300 disabled:opacity-60"
      >
        {t("cart.undo")}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={t("common.close")}
        className="grid size-11 shrink-0 place-items-center rounded-lg text-brand-100 press-navy hover:text-white focus-visible:outline-brass-300"
      >
        <Icon name="cross" />
      </button>
    </div>
  );
}
