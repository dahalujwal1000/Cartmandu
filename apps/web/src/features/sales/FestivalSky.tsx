import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import type { FestivalTheme } from "./festivalCalendar";
import { useFestivalPaused } from "./festivalPause";
import { paintSky } from "./festivalSky";

/** The shop paints first; the festival joins it a moment later. */
const SETTLE_MS = 900;

type SaveData = Navigator & { connection?: { saveData?: boolean } };

/**
 * The page's light layer of festival motion (DESIGN.md, Festival themes). It never takes a tap,
 * passes under the header, the bottom bars and every dialog, draws at most 30 frames a second,
 * stops in a hidden tab, and is left out under reduced motion or Data Saver. Pausing fades it out.
 */
export function FestivalSky({ theme }: { theme: FestivalTheme }) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  const paused = useFestivalPaused();
  const canvas = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, []);
  useEffect(() => {
    const surface = canvas.current;
    const saveData = (navigator as SaveData).connection?.saveData;
    if (!surface || !ready || reduced || paused || saveData || !window.ResizeObserver) return;
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    let frame = 0,
      last = 0,
      w = 0,
      h = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (!w || now - last < 32) return;
      if (last) elapsed.current += Math.min(100, now - last) / 1000;
      last = now;
      paintSky(ctx, theme, w, h, elapsed.current);
    };
    const update = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = last = 0;
      } else if (!frame) frame = requestAnimationFrame(draw);
    };
    const size = new ResizeObserver(() => {
      w = surface.clientWidth;
      h = surface.clientHeight;
      // A phone's screen is small: a lighter canvas is sharp enough there.
      const scale = Math.min(window.devicePixelRatio || 1, w < 640 ? 1.5 : 2);
      surface.width = Math.round(w * scale);
      surface.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    });
    size.observe(surface);
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimationFrame(frame);
      size.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [theme, ready, reduced, paused]);
  if (reduced) return null;
  return (
    <div
      aria-hidden="true"
      className="festival-sky"
      data-festival={theme}
      data-ready={ready || undefined}
      data-paused={paused || undefined}
    >
      <canvas ref={canvas} />
    </div>
  );
}
