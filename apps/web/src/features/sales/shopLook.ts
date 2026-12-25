import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, toApiError, type ShopLook } from "../../api/client";
import { kathmanduIsoDay } from "../../lib/dates";
import { useCurrentUser } from "../auth/api";
import { withSession } from "../cart/api";
import { themes } from "./FestivalArt";
import { festivalFor, festivalsFor, giftFestival, type ShopFestival } from "./festivalCalendar";

/**
 * What the shop wears (ADR 0038): the festival the calendar brings, one festival the admin chose,
 * or Cartmandu's own look. A sale never decides it: a sale's theme is for its page and its banner.
 */
const lookKey = ["festival", "look"] as const;

/** The look this browser was last told, so a page opens dressed as it will stay. */
const STORAGE_KEY = "cartmandu.look";

/** A look this version of the shop can draw; a tab left open may be told of a newer festival. */
function known(look: string | null): ShopLook | undefined {
  if (look === "calendar") return look;
  return look && Object.hasOwn(themes, look) ? (look as ShopLook) : undefined;
}

function lastLook(): ShopLook {
  try {
    return known(localStorage.getItem(STORAGE_KEY)) ?? "calendar";
  } catch {
    return "calendar"; // Storage blocked: the calendar is the likeliest answer.
  }
}

function rememberLook(look: ShopLook) {
  try {
    localStorage.setItem(STORAGE_KEY, look);
  } catch {
    // Storage full or blocked: the next visit opens in the calendar's look.
  }
}

/** The look as the admin set it. */
export function useShopLook(enabled = true) {
  return useQuery({
    enabled,
    queryKey: lookKey,
    queryFn: async (): Promise<ShopLook> => {
      // This endpoint declares no error body, so there is no problem detail to convert.
      const { data, response } = await api.GET("/api/v1/festival/look");
      if (!data) throw toApiError(undefined, response.status);
      return known(data.look) ?? "calendar";
    },
    staleTime: 5 * 60_000,
  });
}

export function useSetShopLook() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (look: ShopLook) =>
      withSession(() => api.PUT("/api/v1/admin/festival/look", { body: { look } })),
    onSuccess: () => void client.invalidateQueries({ queryKey: lookKey }),
  });
}

/** The look this shopper sees, or nothing on staff screens, which wear none and never ask. */
function useWornLook(): ShopLook | undefined {
  const me = useCurrentUser();
  const staff = !!me.data && me.data.role !== "buyer";
  const { data: look } = useShopLook(!me.isPending && !staff);
  // The next page opens in it at once. A staff member's opens plain, before it is known whose it is.
  useEffect(() => {
    if (staff) rememberLook("classic");
    else if (look) rememberLook(look);
  }, [staff, look]);
  return staff ? undefined : (look ?? lastLook());
}

/** The festival the shop wears today, if any. */
export function useShopFestival(): ShopFestival | undefined {
  const look = useWornLook();
  return look && festivalFor(look, kathmanduIsoDay(new Date()));
}

/** The festivals to greet for today, the one the shop wears first. */
export function useShopFestivals(): ShopFestival[] {
  const look = useWornLook();
  return look ? festivalsFor(look, kathmanduIsoDay(new Date())) : [];
}

/** The festival whose gifts the menu leads to today, if any. */
export function useGiftFestival(): ShopFestival | undefined {
  const look = useWornLook();
  return look && giftFestival(look, kathmanduIsoDay(new Date()));
}
