import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Box, Loading } from "../../components/Skeletons";
import { categoryName, useCategories } from "../catalog/api";
import shopFor from "./shopFor.json";

/** A part of the photo in this width. Unsplash cuts and compresses it. */
const cut = (photo: string, width: number) =>
  `${photo}&auto=format&fit=crop&w=${width}&h=${(width * 2) / 3}&q=75`;

const FRAME =
  "aspect-[4/3] w-full bg-stone-100 object-cover sm:aspect-[5/2] lg:aspect-auto lg:h-22 lg:w-2/5";

/** Women, men and children, side by side also on a phone. Which photo and which category each has
 * is in shopFor.json, which the Android app packs too. A category that an admin hides has no tile,
 * and the others keep their size. On a computer the word stands beside the photo, so that it is on
 * the first screen of a laptop. */
export function ShopFor() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();
  const tiles = shopFor.tiles.flatMap((tile) => {
    const category = categories.data?.find(({ slug }) => slug === tile.slug);
    return category ? [{ ...tile, category }] : [];
  });
  const grid = "grid grid-cols-3 gap-2 sm:gap-4 lg:-mt-4";

  if (categories.isPending)
    return (
      <Loading className={grid}>
        {shopFor.tiles.map(({ slug }) => (
          <Box key={slug} className="h-[calc((100vw-3rem)/4+2.75rem)] rounded-xl sm:h-48 lg:h-22" />
        ))}
      </Loading>
    );
  if (tiles.length === 0) return null;
  return (
    <nav aria-label={t("home.shopFor")}>
      <ul className={grid}>
        {tiles.map(({ slug, name, photo, category }) => (
          <li key={slug} className="min-w-0">
            <Link
              to={`/c/${slug}`}
              aria-label={`${t(name)} · ${categoryName(category, i18n.language)}`}
              className="press group block overflow-hidden lg:flex lg:items-center rounded-xl border border-stone-200 bg-white hover:border-brand-700 active:bg-stone-100"
            >
              <img
                src={cut(photo, 480)}
                srcSet={[240, 480, 960].map((width) => `${cut(photo, width)} ${width}w`).join(", ")}
                sizes="(width >= 64rem) 12rem, 33vw"
                alt=""
                decoding="async"
                className={FRAME}
              />
              <span className="flex min-h-11 items-center justify-center px-2 text-center font-semibold text-brand-900 group-hover:underline sm:text-lg lg:px-5 lg:text-xl">
                {t(name)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
