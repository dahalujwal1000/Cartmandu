import { useTranslation } from "react-i18next";

import { Loading } from "../../components/Skeletons";
import { useProducts } from "../catalog/api";
import { CardGrid } from "../catalog/CardGrid";
import { ProductCard } from "../catalog/ProductCard";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { CategoryTiles } from "./CategoryTiles";

const COUNT = 4;

/** Under a dead end: the categories and new products from several of them, to go on with. */
export function KeepShopping() {
  const { t } = useTranslation();
  const newest = useProducts({ sort: "varied" }, COUNT);
  const items = newest.data?.pages[0]?.items ?? [];
  return (
    <div className="space-y-8">
      <CategoryTiles />
      {newest.isPending ? (
        <Loading>
          <SkeletonCards count={COUNT} />
        </Loading>
      ) : (
        items.length > 0 && (
          <section aria-labelledby="keep-shopping" className="space-y-4">
            <h2 id="keep-shopping" className="text-xl font-bold text-stone-900 sm:text-2xl">
              {t("catalog.newArrivals")}
            </h2>
            <CardGrid>
              {items.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </CardGrid>
          </section>
        )
      )}
    </div>
  );
}
