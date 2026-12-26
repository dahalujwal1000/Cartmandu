import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { DhakaBand } from "../../components/DhakaBand";
import { Loading, TitleBox } from "../../components/Skeletons";
import { fillRows, useColumns } from "../../hooks/useColumns";
import { useCurrentUser } from "../auth/api";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { isPersonal, useShopperRecommendations } from "../recommendations/api";
import { RecommendationRow } from "../recommendations/RecommendationRow";
import { BuyAgainNotice } from "./BuyAgainNotice";
import { CART_TITLE_ID } from "./RemovedNotice";

/** Not a dead end: two ways on, and products to start from unless saved ones follow. */
export function EmptyCart({ suggest }: { suggest: boolean }) {
  const { t } = useTranslation();

  return (
    <>
      <div className="mx-auto max-w-md space-y-4 pt-8 pb-4 text-center sm:pt-12">
        <DhakaBand className="mx-auto h-6 max-w-48 text-brand-900" />
        <h1 id={CART_TITLE_ID} tabIndex={-1} className="text-3xl font-semibold">
          {t("cart.title")}
        </h1>
        <BuyAgainNotice />
        <p className="text-pretty text-stone-600">{t("cart.empty")}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/products" className="btn-primary">
            {t("cart.browse")}
          </Link>
          <Link to="/deals" className="btn-secondary">
            {t("cart.deals")}
          </Link>
        </div>
      </div>
      {suggest && <Suggestions />}
    </>
  );
}

/** Before the last row is filled. */
const SUGGESTED = 8;

function Suggestions() {
  const { t } = useTranslation();
  const me = useCurrentUser();
  const shopper = me.isSuccess && (!me.data || me.data.role === "buyer");
  const recommendations = useShopperRecommendations(
    shopper,
    fillRows(SUGGESTED, useColumns("reading")),
  );

  if (me.isPending || (shopper && recommendations.isPending)) {
    return (
      <Loading className="space-y-4">
        <TitleBox />
        <SkeletonCards count={SUGGESTED} room="reading" />
      </Loading>
    );
  }
  const items = recommendations.data?.items ?? [];
  return (
    <RecommendationRow
      id="cart-suggestions"
      title={t(isPersonal(items) ? "home.picked" : "home.popular")}
      items={items}
      notes="where-they-differ"
    />
  );
}
