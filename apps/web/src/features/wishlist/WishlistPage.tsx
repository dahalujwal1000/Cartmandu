import { useTranslation } from "react-i18next";

import { Loading } from "../../components/Skeletons";
import { cartErrorKey } from "../cart/errors";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { useWishlist } from "./api";
import { GRID, SavedProducts } from "./SavedProducts";

/** Saved products, with what changed since saving (M6). */
export function WishlistPage() {
  const { t } = useTranslation();
  const wishlist = useWishlist();

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("wishlist.title")}
        </h1>
        <details className="max-w-[65ch] text-sm text-stone-600">
          <summary className="cursor-pointer py-3 font-medium text-brand-700">
            {t("wishlist.alertHelp")}
          </summary>
          {t("wishlist.intro")}
        </details>
      </div>
      {wishlist.isPending ? (
        <Loading>
          <SkeletonCards grid={GRID} action />
        </Loading>
      ) : wishlist.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(wishlist.error))}
        </p>
      ) : (
        <SavedProducts items={wishlist.data.items} />
      )}
    </div>
  );
}
