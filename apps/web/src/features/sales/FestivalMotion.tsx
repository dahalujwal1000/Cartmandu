import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { FestivalArt, type Theme } from "./FestivalArt";
import { paintFestival } from "./festivalParticles";

const key = "cartmandu.pauseFestival";
let paused = false;
try {
  paused = localStorage.getItem(key) === "yes";
} catch {
  /* Storage can be unavailable in private browsing. */
}
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function toggle() {
  paused = !paused;
  try {
    localStorage.setItem(key, paused ? "yes" : "no");
  } catch {
    /* Keep this tab's preference. */
  }
  listeners.forEach((notify) => notify());
}

export function FestivalMotion({ theme, ambient = false }: { theme: Theme; ambient?: boolean }) {
  if (!theme || theme === "classic") return null;
  return <Scene key={theme} theme={theme} ambient={ambient} />;
}

function Scene({ theme, ambient }: { theme: Theme; ambient: boolean }) {
  const { t } = useTranslation();
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const stopped = useSyncExternalStore(subscribe, () => paused);
  const layer = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  useEffect(() => {
    const root = layer.current;
    const surface = canvas.current;
    if (
      !root ||
      !surface ||
      reduced ||
      stopped ||
      !window.IntersectionObserver ||
      !window.ResizeObserver
    )
      return;
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    let frame = 0,
      last = 0,
      w = 0,
      h = 0,
      visible = false;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 32) return;
      if (last) elapsed.current += Math.min(100, now - last) / 1000;
      last = now;
      paintFestival(ctx, theme, w, h, elapsed.current);
    };
    const update = () => {
      const run = visible && !document.hidden;
      root.classList.toggle("festival-playing", run);
      if (run && !frame) frame = requestAnimationFrame(draw);
      if (!run) {
        cancelAnimationFrame(frame);
        frame = last = 0;
      }
    };
    const size = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      w = surface.clientWidth;
      h = surface.clientHeight;
      surface.width = Math.round(w * scale);
      surface.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    });
    size.observe(surface);
    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
      update();
    });
    observer.observe(root);
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      root.classList.remove("festival-playing");
      observer.disconnect();
      size.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [theme, stopped, reduced]);
  const label = t(stopped ? "festival.play" : "festival.pause");
  return (
    <>
      <div
        ref={layer}
        aria-hidden="true"
        data-festival={theme}
        className={"festival-motion" + (ambient ? " festival-ambient" : "")}
      >
        {!ambient && <FestivalArt theme={theme} />}
        {!reduced && <canvas ref={canvas} />}
      </div>
      {!reduced && (
        <button
          type="button"
          className="festival-toggle"
          onClick={toggle}
          title={label}
          aria-label={label}
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" fill="currentColor">
            <path d={stopped ? "M5 3L17 10 5 17Z" : "M4 3H8V17H4ZM12 3H16V17H12Z"} />
          </svg>
        </button>
      )}
    </>
  );
}
