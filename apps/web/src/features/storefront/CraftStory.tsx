import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ProductSummary } from "../../api/client";
import { DhakaBand } from "../../components/DhakaBand";
import { productName } from "../../lib/productName";
import { useProducts } from "../catalog/api";
import { CardPrice } from "../catalog/CardPrice";
import { ProductImage } from "../catalog/ProductImage";
import { CRAFTS } from "./HomeHero";

/** The large photo, then three small ones beside it. */
const PIECES = 4;
/** Whose photo carries a whole panel, best first. */
const LEADS = [
  "local-artisan-brass-butter-lamp-diyo",
  "local-artisan-handmade-tibetan-singing-bowl-5-inch",
  "local-artisan-thangka-wall-painting-small",
];

export interface Story {
  pieces: ProductSummary[];
  pending: boolean;
}

/** Handicrafts made in Nepal that are not on the page yet (`taken`). Fewer than a whole story
 * needs: none. The banner asks for the same products, so this is no request of its own. */
export function useCraftStory(taken: Set<string>, waiting: boolean): Story {
  const crafts = useProducts({ category: CRAFTS }, 12);
  const rank = (p: ProductSummary) =>
    LEADS.includes(p.slug) ? LEADS.indexOf(p.slug) : LEADS.length;
  const pieces = (crafts.data?.pages[0]?.items ?? [])
    .filter((p) => p.is_local_product && p.in_stock && !taken.has(p.id))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, PIECES);
  const pending = waiting || crafts.isPending;
  return { pieces: pending || pieces.length < PIECES ? [] : pieces, pending };
}

/** The one section that is not a grid of cards: a large photo, a few words and three pieces. */
export function CraftStory({ pieces }: { pieces: ProductSummary[] }) {
  const { t, i18n } = useTranslation();
  const [lead, ...others] = pieces;
  if (!lead) return null;
  return (
    <section
      aria-labelledby="crafts-heading"
      className="grid overflow-hidden rounded-2xl bg-cream-200 md:grid-cols-[1.15fr_1fr]"
    >
      <Link
        to={`/products/${lead.slug}`}
        className="group relative block overflow-hidden focus-visible:-outline-offset-4"
      >
        <ProductImage
          image={lead.image}
          size="full"
          className="aspect-video w-full object-cover sm:aspect-[4/3] md:absolute md:inset-0 md:aspect-auto md:h-full"
        />
        <span className="absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] rounded-lg bg-white px-3 py-2 text-sm font-semibold text-stone-900 group-hover:underline">
          {productName(lead, i18n.language)}
        </span>
      </Link>
      <div className="flex flex-col">
        <DhakaBand className="h-6 text-brand-900" />
        <div className="flex flex-1 flex-col p-4 sm:p-7">
          <h2 id="crafts-heading" className="text-2xl font-bold text-stone-900 sm:text-3xl">
            {t("home.crafts.title")}
          </h2>
          <p className="mt-2 max-w-[42ch] text-pretty text-stone-700">{t("home.crafts.text")}</p>
          <ul className="mt-4 divide-y divide-stone-300 border-y border-stone-300">
            {others.map((piece) => (
              <li key={piece.id}>
                <Link
                  to={`/products/${piece.slug}`}
                  className="group flex items-center gap-4 py-3 focus-visible:outline-offset-2"
                >
                  <ProductImage
                    image={piece.image}
                    size="thumb"
                    className="size-18 shrink-0 rounded-xl object-cover"
                  />
                  <span className="min-w-0">
                    <span className="line-clamp-2 leading-snug font-semibold text-stone-900 group-hover:underline">
                      {productName(piece, i18n.language)}
                    </span>
                    {piece.best_price_paisa != null && <CardPrice paisa={piece.best_price_paisa} />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to={`/c/${CRAFTS}`} className="btn-secondary mt-5 self-start">
            {t("home.crafts.all")}
          </Link>
        </div>
      </div>
    </section>
  );
}
