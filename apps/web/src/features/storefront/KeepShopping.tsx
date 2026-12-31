import { useTranslation } from "react-i18next";

import type { Category, ProductSummary } from "../../api/client";
import { Loading } from "../../components/Skeletons";
import { fillRows, type Room, useColumns } from "../../hooks/useColumns";
import { categoryName, findCategory, useCategories, useProducts } from "../catalog/api";
import { CardGrid } from "../catalog/CardGrid";
import { ProductCard } from "../catalog/ProductCard";
import { SkeletonCards } from "../catalog/SkeletonCards";
import { CategoryTiles } from "./CategoryTiles";

/** One row, before it is filled. */
const COUNT = 4;

interface Props {
  room?: Room;
  /** The category that was looked at: whoever wants clothes for a child gets no khukuri. */
  category?: string;
}

/** Under a dead end: products to go on with, from the same department if it has any. */
export function KeepShopping({ room = "reading", category }: Props) {
  const categories = useCategories();
  const department = findCategory(categories.data ?? [], category)?.top;
  const theirs = useProducts(
    { sort: "varied", category: department?.slug },
    fillRows(COUNT, useColumns(room)),
    !!department,
  );
  if (category && (categories.isPending || (department && theirs.isPending))) {
    return (
      <Loading>
        <SkeletonCards count={COUNT} room={room} />
      </Loading>
    );
  }
  const items = theirs.data?.pages[0]?.items ?? [];
  if (department && items.length > 0) return <MoreIn department={department} items={items} />;
  return <WholeShop room={room} />;
}

function MoreIn({ department, items }: { department: Category; items: ProductSummary[] }) {
  const { t, i18n } = useTranslation();
  const name = categoryName(department, i18n.language);
  return <Row title={t("catalog.moreIn", { name })} items={items} />;
}

function Row({ title, items }: { title: string; items: ProductSummary[] }) {
  return (
    <section aria-labelledby="keep-shopping" className="space-y-4">
      <h2 id="keep-shopping" className="text-xl font-bold text-stone-900 sm:text-2xl">
        {title}
      </h2>
      <CardGrid>
        {items.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </CardGrid>
    </section>
  );
}

/** The categories, and new products from several of them. */
function WholeShop({ room }: { room: Room }) {
  const { t } = useTranslation();
  const newest = useProducts({ sort: "varied" }, fillRows(COUNT, useColumns(room)));
  const items = newest.data?.pages[0]?.items ?? [];
  return (
    <div className="space-y-8">
      <CategoryTiles />
      {newest.isPending ? (
        <Loading>
          <SkeletonCards count={COUNT} room={room} />
        </Loading>
      ) : (
        items.length > 0 && <Row title={t("catalog.newArrivals")} items={items} />
      )}
    </div>
  );
}
