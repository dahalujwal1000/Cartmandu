import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { api, toApiError, type FestivalPick } from "../../api/client";
import { Loading } from "../../components/Skeletons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { ProductCard } from "../catalog/ProductCard";
import { HOME_GRID, SkeletonCards } from "../catalog/SkeletonCards";
import { useDeliveryDistrict } from "../checkout/api";
import { DistrictSelect } from "../checkout/DistrictSelect";
import {
  arriveBy,
  type FestivalDate,
  type FestivalTheme,
  type ShopFestival,
} from "../sales/festivalCalendar";

export const SHELF_ID = "festival-ideas";
/** Cards on the shelf: two rows on a computer and on a phone. */
export const SHELF_CARDS = 8;
const PHONE_CARDS = 4;
/** A paid place for the same product further down the page takes its place here. The API gives at
 * most 12. */
const SPARE_CARDS = 4;
/** Where most orders go: the dates' district until the shopper names their own. */
const FIRST_DISTRICT = "Kathmandu";
/** Nothing arrives sooner than in one to two days. */
const QUICKEST_DELIVERY_MS = 2 * 24 * 60 * 60 * 1000;

export interface Shelf {
  theme: FestivalTheme;
  date?: FestivalDate;
  /** The day things must have arrived by. Without one the shelf shows ideas without dates. */
  by?: string;
  /** The district the shopper chose, and the one the dates on show are for: the old one until
   * the new dates arrive. */
  district: string;
  datesFor: string;
  chooseDistrict: (district: string) => void;
  items: FestivalPick[];
  pending: boolean;
  /** Something ordered now can still arrive in time, so the page keeps room for the shelf. */
  likely: boolean;
  /** Another district's dates are on their way. */
  updating: boolean;
}

/**
 * Things for the festival the shop wears, each with the last day to order it (ADR 0038). There is
 * no shelf when there is no festival, when nothing ordered now can arrive in time, or when no
 * product fits. `paid` are the products with a paid place on the page, unknown until the ads are.
 */
export function useFestivalShelf(
  festival: ShopFestival | undefined,
  paid: Set<string>,
  paidPending: boolean,
): Shelf | undefined {
  const phone = useMediaQuery("(width < 40rem)", false);
  const [chosen, setChosen] = useDeliveryDistrict();
  const district = chosen || FIRST_DISTRICT;
  const [asked, setAsked] = useState(false);
  const { theme, date } = festival ?? {};
  const by = date && arriveBy(date);
  const enabled = !!theme && (!by || by >= kathmanduIsoDay(new Date()));
  const picks = useQuery({
    enabled,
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
  if (!enabled || picks.isError) return undefined;

  const pending = picks.isPending || paidPending;
  const items = pending
    ? []
    : picks.data.items
        .filter((pick) => !paid.has(pick.product.id))
        .slice(0, phone ? PHONE_CARDS : SHELF_CARDS);
  // Empty from the start: no shelf. Emptied by the district just chosen: it stays, to choose again.
  if (!pending && !items.length && !asked) return undefined;
  return {
    theme,
    date,
    by,
    district,
    datesFor: picks.data?.district ?? district,
    chooseDistrict: (next) => {
      setAsked(true);
      setChosen(next);
    },
    items,
    pending,
    likely: !by || by >= kathmanduIsoDay(new Date(Date.now() + QUICKEST_DELIVERY_MS)),
    updating: picks.isPlaceholderData,
  };
}

export function FestivalShelf({ shelf }: { shelf: Shelf }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const id = useId();
  const phone = useMediaQuery("(width < 40rem)", false);
  const today = kathmanduIsoDay(new Date());
  const { by, items } = shelf;
  const none = !shelf.pending && !items.length;

  return (
    <section aria-labelledby={SHELF_ID} className="space-y-3 sm:space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <h2
          id={SHELF_ID}
          className="scroll-mt-[4.5rem] text-xl leading-snug font-bold text-stone-900 min-[23rem]:text-2xl lg:scroll-mt-24"
        >
          {t("festival.shelf.title", { festival: t(`festival.names.${shelf.theme}`) })}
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
            {t(none ? "festival.shelf.none" : "festival.shelf.by", {
              // The day Dashain's things are needed by is not its first (festivalCalendar.ts).
              context: !none && shelf.date?.needed ? "tika" : undefined,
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
              note={
                pick.order_by
                  ? pick.order_by <= today
                    ? t("festival.shelf.orderToday")
                    : t("festival.shelf.orderBy", { date: formatDay(pick.order_by, lang) })
                  : undefined
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}
