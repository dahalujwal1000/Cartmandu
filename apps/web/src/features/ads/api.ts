import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, type RefObject } from "react";

import { api, toApiError } from "../../api/client";
import type { components } from "../../api/schema";

export type HomeAds = components["schemas"]["HomeAds"];
export type AdCreative = components["schemas"]["AdCreative"];
export type SponsoredProduct = components["schemas"]["SponsoredProduct"];

/** Every home page ad slot in one call (ADR 0032). An error hides the ads, never the page. */
export function useHomeAds() {
  return useQuery({
    queryKey: ["ads", "home"],
    queryFn: async () => {
      const { data, response } = await api.GET("/api/v1/ads/home");
      if (!data) throw toApiError(undefined, response.status);
      return data;
    },
    staleTime: 60 * 1000,
    retry: false,
  });
}

/** Fire-and-forget: a lost count must never break the page or delay the click. */
export function sendAdEvent(token: string, kind: "impression" | "click") {
  const request = new Request(new URL("/api/v1/ads/events", window.location.origin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, kind }),
    credentials: "same-origin",
    keepalive: true, // a click navigates away; the count still goes out
  });
  void fetch(request).catch(() => undefined);
}

/** Counts one impression once at least half the ad has been on screen for a second. */
export function useAdImpression(ref: RefObject<Element | null>, token: string | undefined) {
  const sent = useRef<string | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !token || sent.current === token) return;
    if (typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && entry.intersectionRatio >= 0.5) {
          timer ??= setTimeout(() => {
            sent.current = token;
            sendAdEvent(token, "impression");
            observer.disconnect();
          }, 1000);
        } else if (timer) {
          clearTimeout(timer);
          timer = undefined;
        }
      },
      { threshold: [0, 0.5, 1] },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [ref, token]);
}
