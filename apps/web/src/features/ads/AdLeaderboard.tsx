import { useEffect, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { usePagePaused } from "../sales/festivalPause";
import { AdChip, WhyThisAd } from "./AdParts";
import { sendAdEvent, useAdImpression, type AdCreative } from "./api";

const ROTATE_MS = 7000;

/** Why the banner stands still. Ending one reason must not end the others. */
type Hold = { hover: boolean; focus: boolean; pressed: boolean };

/** Slot home_leaderboard: up to three paid creatives, seven seconds each (DESIGN.md, Ads). They
 * lie on one another, so the banner is as tall as its tallest ad and the page below stays put. */
export function AdLeaderboard({ ads }: { ads: AdCreative[] }) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const [{ hover, focus, pressed }, hold] = useReducer(
    (now: Hold, change: Partial<Hold>) => ({ ...now, ...change }),
    { hover: false, focus: false, pressed: false },
  );
  const held = hover || focus || pressed;
  const pagePaused = usePagePaused();
  const still = useMediaQuery("(prefers-reduced-motion: reduce)", false) || pagePaused;
  const box = useRef<HTMLElement>(null);
  const count = ads.length;
  const current = ads[index % count];
  useAdImpression(box, current?.token);

  useEffect(() => {
    if (count < 2 || held || still) return;
    const turn = setTimeout(() => setIndex((index + 1) % count), ROTATE_MS);
    return () => clearTimeout(turn);
  }, [count, held, still, index]);

  if (!current) return null;
  return (
    <section
      ref={box}
      aria-label={t("ads.slotLabel")}
      aria-roledescription={count > 1 ? t("ads.carousel") : undefined}
      // Phones report a tap as a mouse too, and that mouse never leaves: ask which one it is.
      onPointerEnter={(e) => e.pointerType === "mouse" && hold({ hover: true })}
      onPointerLeave={(e) =>
        hold(e.pointerType === "mouse" ? { hover: false } : { pressed: false })
      }
      onPointerDown={() => hold({ pressed: true })}
      onPointerUp={() => hold({ pressed: false })}
      onPointerCancel={() => hold({ pressed: false })}
      onFocus={() => hold({ focus: true })}
      onBlur={() => hold({ focus: false })}
      className="relative isolate grid overflow-hidden rounded-2xl"
    >
      {ads.map((ad) => (
        <AdPanel key={ad.campaign_id} ad={ad} shown={ad === current} />
      ))}
      {count > 1 && (
        <div
          className="absolute bottom-0 left-1/2 z-2 flex -translate-x-1/2"
          style={{ color: current.fg }}
        >
          {ads.map((ad, i) => (
            <button
              key={ad.campaign_id}
              type="button"
              aria-label={t("ads.showAd", { n: i + 1, total: count })}
              aria-current={ad === current}
              onClick={() => setIndex(i)}
              className="grid size-11 place-items-center pt-4"
            >
              <span
                className={`block h-1.5 rounded-full bg-current ${ad === current ? "w-[18px]" : "w-1.5 opacity-60"}`}
              />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** One ad. The next one fades in over the last one, which goes only once it is covered, so the
 * page never shows through between two colours. */
function AdPanel({ ad, shown }: { ad: AdCreative; shown: boolean }) {
  return (
    <div
      ref={(node) => {
        if (node) node.inert = !shown;
      }}
      aria-hidden={!shown}
      data-ad={ad.campaign_id}
      className={`relative flex min-h-[190px] flex-wrap items-center justify-between gap-6 px-6 py-7 [grid-area:1/1] motion-reduce:transition-none sm:px-10 ${
        shown
          ? "z-1 transition-opacity duration-400 ease-out"
          : "invisible opacity-0 transition-[opacity,visibility] delay-400 duration-0"
      }`}
      style={{ backgroundColor: ad.bg, color: ad.fg }}
    >
      <div className="max-w-xl min-w-0 flex-1 space-y-2">
        <p className="flex flex-wrap items-center gap-3">
          <AdChip kind="ad" />
          <span className="text-[0.8rem] font-medium tracking-[0.2em] uppercase opacity-90">
            {ad.brand}
          </span>
        </p>
        <p className="font-display text-[1.6rem] leading-tight font-black text-balance sm:text-[1.875rem]">
          {ad.headline}
        </p>
        {ad.sub && <p className="text-base opacity-90">{ad.sub}</p>}
        <Link
          to={ad.href}
          onClick={() => sendAdEvent(ad.token, "click")}
          className="press mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-[0.95rem] font-semibold text-stone-900 hover:bg-stone-100 active:bg-stone-200"
        >
          {ad.cta}
          <Icon name="arrow" className="size-4" />
        </Link>
      </div>
      {ad.image_url && (
        <div className="hidden h-[140px] w-[220px] shrink-0 overflow-hidden rounded-xl bg-white/95 p-3 sm:block">
          <img
            src={ad.image_url}
            alt={ad.image_alt ?? ""}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-contain mix-blend-multiply"
          />
        </div>
      )}
      <WhyThisAd
        brand={ad.brand}
        audience={ad.audience}
        className="absolute top-3 right-4 opacity-90"
      />
    </div>
  );
}
