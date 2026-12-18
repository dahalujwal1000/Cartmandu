import { useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useMediaQuery } from "../../hooks/useMediaQuery";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Time left until `to`, as "2d 03h 29m 05s". It ticks every second only while it is on screen
 * and the tab is visible; with reduced motion it shows minutes and ticks once a minute. Screen
 * readers are not told each tick (role timer is not live by default). */
export function Countdown({ to, className = "" }: { to: string; className?: string }) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLSpanElement>(null);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const compact = useMediaQuery("(width < 40rem)", false) && i18n.language.startsWith("ne");
  const now = useTicking(ref, still ? MINUTE : SECOND);
  const left = Math.max(0, Date.parse(to) - now);
  const two = new Intl.NumberFormat(i18n.language.startsWith("ne") ? "ne-NP" : "en", {
    minimumIntegerDigits: 2,
    useGrouping: false,
    numberingSystem: i18n.language.startsWith("ne") ? "deva" : "latn",
  });
  const one = new Intl.NumberFormat(i18n.language.startsWith("ne") ? "ne-NP" : "en", {
    numberingSystem: i18n.language.startsWith("ne") ? "deva" : "latn",
  });
  const parts = {
    d: one.format(Math.floor(left / DAY)),
    h: two.format(Math.floor((left % DAY) / HOUR)),
    m: two.format(Math.floor((left % HOUR) / MINUTE)),
    s: two.format(Math.floor((left % MINUTE) / SECOND)),
  };
  const label =
    left < DAY
      ? still
        ? "sale.shortMinutes"
        : "sale.short"
      : still
        ? "sale.leftMinutes"
        : "sale.left";
  const clock = still ? `${parts.h}:${parts.m}` : `${parts.h}:${parts.m}:${parts.s}`;
  const short = left < DAY ? clock : t("sale.dayClock", { d: parts.d, clock });
  return (
    <span ref={ref} role="timer" className={`money tabular-nums ${className}`}>
      {left === 0 ? t("sale.refreshing") : compact ? short : t(label, parts)}
    </span>
  );
}

function useTicking(ref: RefObject<HTMLElement | null>, every: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const element = ref.current;
    let onScreen = true;
    let timer: number | undefined;
    const tick = () => setNow(Date.now());
    const start = () => {
      if (timer !== undefined || !onScreen || document.hidden) return;
      tick();
      timer = window.setInterval(tick, every);
    };
    const stop = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
    };
    const observer =
      element && typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(([entry]) => {
            onScreen = entry?.isIntersecting ?? true;
            if (onScreen) start();
            else stop();
          })
        : null;
    if (observer && element) observer.observe(element);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      stop();
      observer?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ref, every]);
  return now;
}
