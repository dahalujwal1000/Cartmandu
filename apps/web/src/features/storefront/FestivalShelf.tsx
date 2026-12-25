import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api, toApiError, type FestivalGift, type FestivalPick } from "../../api/client";
import { Loading } from "../../components/Skeletons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { ProductCard } from "../catalog/ProductCard";
import { HOME_GRID, SkeletonCards } from "../catalog/SkeletonCards";
import { useDeliveryDistrict } from "../checkout/api";
import { DistrictSelect } from "../checkout/DistrictSelect";
import {
  arriveBy,
  festivalsAhead,
  giftsPath,
  type FestivalDate,
  type FestivalTheme,
  type ShopFestival,
} from "../sales/festivalCalendar";
import { FIRST_DISTRICT, giftNote, useFestivalGifts } from "./festivalGifts";

export const SHELF_ID = "festival-ideas";
/** Cards on the shelf: two rows on a computer and on a phone. */
export const SHELF_CARDS = 8;
const PHONE_CARDS = 4;
/** Asked for beyond the shelf: the banner's gifts, and what takes the place of a product that has
 * a paid place further down the page. The API gives at most 12. */
const SPARE_CARDS = 4;
/** Links to the gifts of the festivals that come after this one. */
const NEXT_FESTIVALS = 2;

export interface Shelf {
  theme: FestivalTheme;
  date?: FestivalDate;
  /** The day things must have arrived by. Without one the shelf shows ideas without dates. */
  by?: string;
  /** Nothing can be there by then any more: each gift says when it should arrive instead. */
  late: boolean;
  /** The district the shopper chose, and the one the dates on show are for: the old one until
   * the new dates arrive. */
  district: string;
  datesFor: string;
  chooseDistrict: (district: string) => void;
  items: (FestivalPick | FestivalGift)[];
  /** For the banner: gifts that are not on the shelf, so that no product is there twice. */
  spare: (FestivalPick | FestivalGift)[];
  /** Other festivals to show the way to: of the same day, or the next once this one is too near. */
  others: FestivalTheme[];
  pending: boolean;
  /** Another district's dates are on their way. */
  updating: boolean;
}

/**
 * Things for the festival the shop wears, each with the last day to order it (ADR 0038). Once
 * nothing can arrive in time, and on the day itself, they say when they should arrive (ADR 0048).
 * There is no shelf without a festival, or when no product fits. `festivals` are the ones to greet
 * for today, the one the shop wears first; `paid` are the products with a paid place on the page,
 * unknown until the ads are.
 */
export function useFestivalShelf(
  festivals: ShopFestival[],
  paid: Set<string>,
  paidPending: boolean,
): Shelf | undefined {
  const phone = useMediaQuery("(width < 40rem)", false);
  const [chosen, setChosen] = useDeliveryDistrict();
  const district = chosen || FIRST_DISTRICT;
  const [asked, setAsked] = useState(false);
  const { theme, date } = festivals[0] ?? {};
  const today = kathmanduIsoDay(new Date());
  const by = date && arriveBy(date);
  const possible = !by || by >= today;
  const picks = useQuery({
    enabled: !!theme && possible,
    queryKey: ["festival", "picks", theme, by, district],
    queryFn: async () => {
      const { data, error, response } = await api.GET("/api/v1/festival/picks", {
        params: { query: { theme: theme!, by, district, limit: SHELF_CARDS + SPARE_CARDS } },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    // Another district keeps the old cards until its own arrive, so the page stands still.
    placeholderData: (previous, last) => (last?.queryKey[2] === theme ? previous : undefined),
    staleTime: 5 * 60_000,
    retry: false, // Extra: the rest of the page does not wait for a second try.
  });
  // Emptied by the district just chosen, the shelf says so and stays, to choose again.
  const late = !!by && (!possible || (picks.data?.items.length === 0 && !asked));
  const gifts = useFestivalGifts(
    { theme: theme ?? "dashain", district },
    { enabled: !!theme && late, retry: false },
  );
  const source = late ? gifts : picks;
  if (!theme || source.isError) return undefined;

  const answer = late ? gifts.data?.pages[0] : picks.data;
  const pending = source.isPending || paidPending;
  const found = pending ? [] : (answer?.items ?? []).filter((g) => !paid.has(g.product.id));
  if (!pending && !found.length && (late || !asked)) return undefined;
  const cards = phone ? PHONE_CARDS : SHELF_CARDS;
  const sameDay = festivals.slice(1).map((festival) => festival.theme);
  const next = festivalsAhead(today)
    .filter((f) => f.theme !== theme && !sameDay.includes(f.theme) && arriveBy(f) >= today)
    .map((f) => f.theme);
  return {
    theme,
    date,
    by,
    late,
    district,
    datesFor: answer?.district ?? district,
    chooseDistrict: (chosen) => {
      setAsked(true);
      setChosen(chosen);
    },
    items: found.slice(0, cards),
    spare: found.slice(cards, cards + SPARE_CARDS),
    others: [...sameDay, ...(late ? next.slice(0, NEXT_FESTIVALS) : [])],
    pending,
    updating: source.isPlaceholderData,
  };
}

export function FestivalShelf({ shelf }: { shelf: Shelf }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const id = useId();
  const phone = useMediaQuery("(width < 40rem)", false);
  const today = kathmanduIsoDay(new Date());
  const { by, late, items } = shelf;
  const festival = t(`festival.names.${shelf.theme}`);
  const none = !shelf.pending && !items.length;

  return (
    <section aria-labelledby={SHELF_ID} className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2
          id={SHELF_ID}
          className="scroll-mt-[4.5rem] text-xl leading-snug font-bold text-stone-900 min-[23rem]:text-2xl lg:scroll-mt-24"
        >
          {late ? t("festival.gifts.late") : t("festival.shelf.title", { festival })}
        </h2>
        {by && (
          <div className="flex items-center gap-2 text-sm max-sm:order-1 max-sm:w-full">
            <label htmlFor={id} className="font-medium text-stone-800">
              {t("delivery.deliverTo")}
            </label>
            <DistrictSelect
              id={id}
              value={shelf.district}
              onChange={(e) => shelf.chooseDistrict(e.target.value)}
              placeholder={t("delivery.chooseDistrict")}
              className="field min-h-11 w-48 min-w-0 text-sm max-sm:flex-1"
            />
          </div>
        )}
        {by && (
          <p aria-live="polite" className="w-full text-sm text-pretty text-stone-700">
            {t(late ? "festival.gifts.lateHint" : `festival.shelf.${none ? "none" : "by"}`, {
              // The day Dashain's things are needed by is not its first (festivalCalendar.ts).
              context: !none && shelf.date?.needed ? "tika" : undefined,
              festival,
              district: shelf.datesFor,
              date: formatDay(by, lang),
            })}
          </p>
        )}
      </div>
      {shelf.pending ? (
        <Loading>
          <SkeletonCards grid={HOME_GRID} count={phone ? PHONE_CARDS : SHELF_CARDS} />
        </Loading>
      ) : (
        <ul aria-busy={shelf.updating} className={HOME_GRID + " aria-busy:opacity-60"}>
          {items.map((pick) => (
            <ProductCard
              key={pick.product.id}
              product={pick.product}
              offerId={pick.offer_id}
              note={giftNote(pick, today, t, lang, late)}
            />
          ))}
        </ul>
      )}
      <p className="flex flex-wrap gap-x-6">
        {[shelf.theme, ...shelf.others].map((theme, i) => (
          <Link
            key={theme}
            to={giftsPath(theme)}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
          >
            {i === 0
              ? t("festival.gifts.all")
              : t("festival.gifts.name", { festival: t(`festival.names.${theme}`) })}
          </Link>
        ))}
      </p>
    </section>
  );
}
