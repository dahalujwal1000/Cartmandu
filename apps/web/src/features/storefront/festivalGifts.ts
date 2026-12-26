import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";

import { api, toApiError, type FestivalGift, type FestivalPick } from "../../api/client";
import { formatDay } from "../../lib/dates";
import type { FestivalTheme } from "../sales/festivalCalendar";

/** The gifts of a festival (ADR 0048): the gift page, and the home page once nothing can arrive in
 * time any more. */

export const PEOPLE = ["her", "him", "kids", "home"] as const;
export type Person = (typeof PEOPLE)[number];

/** Where most orders go: the dates' district until the shopper names their own. */
export const FIRST_DISTRICT = "Kathmandu";
/** Gifts on one page, before the last row is filled. */
export const GIFTS = 12;

export interface GiftQuery {
  theme: FestivalTheme;
  /** The day a gift must have arrived by. Without one the list holds every gift. */
  by?: string;
  district: string;
  who?: Person;
  maxPaisa?: number;
  limit: number;
}

export function useFestivalGifts(
  { theme, by, district, who, maxPaisa, limit }: GiftQuery,
  { enabled = true, ...options }: { enabled?: boolean; retry?: false } = {},
) {
  return useInfiniteQuery({
    enabled,
    queryKey: ["festival", "gifts", theme, by, district, who, maxPaisa, limit],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const query = { theme, by, district, who, max_price: maxPaisa };
      const { data, error, response } = await api.GET("/api/v1/festival/gifts", {
        params: { query: { ...query, offset: pageParam, limit } },
      });
      if (!data) throw toApiError(error, response.status);
      return data;
    },
    getNextPageParam: (page, _pages, offset) =>
      offset + limit < page.total ? offset + limit : undefined,
    // Another person, budget or district keeps the old cards until its own arrive.
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    ...options,
  });
}

/** The line under a card: until when to order it, or the day it should be there. */
export function giftNote(
  gift: FestivalPick | FestivalGift,
  today: string,
  t: TFunction,
  language: string,
  late = false,
): string | undefined {
  if (late && "arrives" in gift)
    return t("festival.gifts.arrives", { date: formatDay(gift.arrives, language) });
  if (!gift.order_by) return undefined;
  return gift.order_by <= today
    ? t("festival.shelf.orderToday")
    : t("festival.shelf.orderBy", { date: formatDay(gift.order_by, language) });
}
