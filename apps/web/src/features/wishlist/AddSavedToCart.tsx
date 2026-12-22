import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { Icon } from "../../components/icons";
import { useAddToCart } from "../cart/api";
import { cartErrorKey } from "../cart/errors";
import { productQuery } from "../catalog/api";
import { hasChoice } from "../catalog/choice";
import { cheapestFirst } from "../catalog/offers";

type Props = { slug: string; name: string };

/** Adds the offer behind the card's price. False when the buyer has to choose something first. */
function useAddProduct() {
  const queryClient = useQueryClient();
  const add = useAddToCart();
  return useMutation({
    mutationFn: async (slug: string) => {
      const { variants } = await queryClient.fetchQuery(productQuery(slug));
      const best = hasChoice(variants) ? undefined : cheapestFirst(variants[0]?.offers ?? [])[0];
      if (!best || best.stock <= 0) return false;
      await add.mutateAsync({ offerId: best.id });
      return true;
    },
  });
}

/** "Add to cart" on a saved item. Once added, the button makes way for the link to the cart. */
export function AddSavedToCart({ slug, name }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const add = useAddProduct();
  const cartLink = useRef<HTMLAnchorElement>(null);
  const added = add.data === true;

  // The pressed button is gone: the keyboard goes on from what took its place.
  useEffect(() => {
    if (added) cartLink.current?.focus({ preventScroll: true });
  }, [added]);

  function handleAdd() {
    add.mutate(slug, { onSuccess: (done) => void (done || navigate(`/products/${slug}`)) });
  }

  return (
    <>
      {added ? (
        <Link ref={cartLink} to="/cart" className="btn-secondary w-full">
          <Icon name="check" className="size-5 text-juniper-700" />
          {t("cart.view")}
        </Link>
      ) : (
        <button
          type="button"
          disabled={add.isPending}
          onClick={handleAdd}
          aria-label={t("cart.addNamed", { name })}
          className="btn-secondary w-full"
        >
          {add.isPending ? t("cart.adding") : t("cart.add")}
        </button>
      )}
      <p aria-live="polite" className="sr-only">
        {added && t("cart.added")}
      </p>
      {add.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(add.error))}
        </p>
      )}
    </>
  );
}
