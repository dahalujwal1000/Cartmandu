import { createContext, useContext, useEffect } from "react";
import type { Theme } from "./FestivalArt";
import type { FestivalTheme } from "./festivalCalendar";

/**
 * How a festival dresses a page (DESIGN.md, Festival themes). Shopping pages get it in
 * full: the header stripe, the decorations hanging under the header and the light moving layer.
 * Where a shopper pays, tracks a delivery or chats, only the stripe stays. Seller, admin and rider
 * panels stay plain.
 */
export type SkinMode = "festive" | "calm";

const STAFF = /^\/(?:seller|admin|rider)(?:\/|$)/;
const CALM = /^\/(?:checkout|pay|messages)(?:\/|$)|^\/orders\/[^/]+/;

export function skinMode(pathname: string): SkinMode | undefined {
  if (STAFF.test(pathname)) return undefined;
  return CALM.test(pathname) ? "calm" : "festive";
}

/** Where the light moving layer may run. Not on a product's page: there a shopper reads, compares
 * and decides. */
export function skyMoves(pathname: string): boolean {
  return skinMode(pathname) === "festive" && !/^\/products\/[^/]+/.test(pathname);
}

/** A festival's theme, or nothing for Classic: Cartmandu's own look needs no skin. */
export function festivalOf(theme: Theme | null | undefined): FestivalTheme | undefined {
  return theme && theme !== "classic" ? theme : undefined;
}

/** The festival of one page, and whether it is worn in full (festivalCalendar.ts). */
export interface PageFestival {
  theme: FestivalTheme;
  full: boolean;
}

/** Lets a page dress in its own festival: a sale's page even before the sale runs, and a
 * festival's gifts at any time of the year. */
export const FestivalPage = createContext<(page: PageFestival | undefined) => void>(() => {});

export function useFestivalPage(theme: FestivalTheme | undefined, full = true) {
  const set = useContext(FestivalPage);
  useEffect(() => {
    set(theme && { theme, full });
    return () => set(undefined);
  }, [set, theme, full]);
}
