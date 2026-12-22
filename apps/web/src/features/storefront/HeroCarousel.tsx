import {
  useContext,
  useEffect,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { Icon } from "../../components/icons";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { PageWidePause, usePagePaused } from "../sales/festivalPause";
import { recent, turns, type Sample } from "./swipe";

export interface Slide {
  id: string;
  title: string;
  content: ReactNode;
}

const ROTATION_MS = 6000;
const TRANSITION_MS = 450;
const SETTLE_MS = 200; // gliding back after a drag that was let go early
const timing = {
  "--hero-interval": ROTATION_MS + "ms",
  "--hero-duration": TRANSITION_MS + "ms",
  "--hero-settle": SETTLE_MS + "ms",
} as CSSProperties;
type Direction = 1 | -1;
type Gesture = { pointer: number; x: number; y: number; dragged: boolean; trail: Sample[] };

// Releasing one reason to pause must not override the others.
type Playback = {
  paused: boolean;
  hover: boolean;
  focus: boolean;
  visible: boolean;
  pressed: boolean;
};

function wrap(n: number, count: number) {
  return (n + count) % count;
}

/** The outgoing slide exists only during a transition. Idle slides never load their photos. */
export function HeroCarousel({ slides }: { slides: Slide[] }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture>();
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<Direction>();
  const [settling, setSettling] = useState(false);
  const [position, setPosition] = useState<{ id?: string; from?: string; direction?: Direction }>(
    {},
  );
  const [{ paused, hover, focus, visible, pressed }, updatePlayback] = useReducer(
    (state: Playback, patch: Partial<Playback>) => ({ ...state, ...patch }),
    { paused: false, hover: false, focus: false, visible: !document.hidden, pressed: false },
  );
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", false);
  // A festival page has one pause button for everything that moves.
  const pageWide = useContext(PageWidePause);
  const pagePaused = usePagePaused();
  const count = slides.length;
  const multiple = count > 1;
  const index = Math.max(
    0,
    slides.findIndex((s) => s.id === position.id),
  );
  const current = slides[index]!;
  const stopped = paused || pagePaused || reduced;
  const playing = multiple && visible && !hover && !focus && !pressed && !stopped;

  useEffect(() => {
    let inView = true;
    const update = () => updatePlayback({ visible: inView && !document.hidden });
    const observer =
      typeof IntersectionObserver === "undefined"
        ? undefined
        : new IntersectionObserver(([entry]) => {
            inView = !!entry?.isIntersecting;
            update();
          });
    if (root.current) observer?.observe(root.current);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  const next = slides[wrap(index + 1, count)]!;
  useEffect(() => {
    if (!playing) return;
    const timeout = window.setTimeout(() => {
      if (!document.hidden && !gesture.current) {
        root.current?.style.removeProperty("--release");
        setPosition({ id: next.id, from: current.id, direction: 1 });
      }
    }, ROTATION_MS);
    return () => window.clearTimeout(timeout);
  }, [playing, current.id, next.id]);

  useEffect(() => {
    if (!position.from) return;
    const timer = window.setTimeout(() => setPosition({ id: position.id }), TRANSITION_MS);
    return () => window.clearTimeout(timer);
  }, [position]);

  // The neighbour stays beside the slide until both have glided back.
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(endDrag, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [settling]);

  function endDrag() {
    setSettling(false);
    setDrag(undefined);
  }

  function show(target: number, direction: Direction, offset = 0) {
    const id = slides[wrap(target, count)]!.id;
    if (id === current.id) return;
    endDrag();
    root.current?.style.setProperty("--release", offset + "px");
    setPosition(reduced ? { id } : { id, from: current.id, direction });
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!multiple || event.button !== 0 || !event.isPrimary) return;
    suppressClick.current = false;
    updatePlayback({ pressed: true });
    gesture.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragged: false,
      trail: [{ x: event.clientX, at: event.timeStamp }],
    };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    const dx = event.clientX - g.x;
    g.trail = recent(g.trail, { x: event.clientX, at: event.timeStamp });
    if (!g.dragged) {
      if (Math.abs(dx) < 8) return;
      if (Math.abs(event.clientY - g.y) > Math.abs(dx)) {
        updatePlayback({ pressed: false });
        gesture.current = undefined;
        return;
      }
      // Wait for horizontal intent so ordinary taps and vertical page scrolling stay native.
      event.currentTarget.setPointerCapture(event.pointerId);
      g.dragged = true;
      suppressClick.current = true;
      setSettling(false);
    }
    setDrag(dx < 0 ? 1 : -1);
    if (!reduced) event.currentTarget.style.setProperty("--drag", dx + "px");
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.pointer !== event.pointerId) return;
    gesture.current = undefined;
    updatePlayback({ pressed: false });
    if (!g.dragged) return;
    event.currentTarget.style.removeProperty("--drag");
    const dx = event.clientX - g.x;
    const end = { x: event.clientX, at: event.timeStamp };
    if (event.type === "pointerup" && turns(dx, g.trail, end, event.currentTarget.clientWidth)) {
      const direction = dx < 0 ? 1 : -1;
      show(index + direction, direction, dx);
    } else if (reduced) {
      endDrag();
    } else {
      setSettling(true);
    }
  }

  const preview = multiple && drag && !reduced ? slides[wrap(index + drag, count)] : undefined;
  const outgoing =
    !drag && !reduced && slides.find((s) => s.id === position.from && s.id !== current.id);
  const other = outgoing || preview;
  const pauseLabel = t(paused ? "home.hero.play" : "home.hero.pause");
  return (
    <div
      ref={root}
      className="hero-carousel"
      style={timing}
      data-multiple={multiple}
      data-direction={drag ?? position.direction}
      data-settling={settling || undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") updatePlayback({ hover: true });
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") updatePlayback({ hover: false });
      }}
      onFocus={(e) => updatePlayback({ focus: e.target.matches(":focus-visible, a") })}
      onBlur={() => updatePlayback({ focus: false })}
      onKeyDown={(e) => {
        if (
          !multiple ||
          e.altKey ||
          e.metaKey ||
          e.ctrlKey ||
          !["ArrowLeft", "ArrowRight"].includes(e.key)
        )
          return;
        e.preventDefault();
        const step = e.key === "ArrowLeft" ? -1 : 1;
        if (e.target instanceof HTMLAnchorElement)
          root.current?.querySelector<HTMLButtonElement>("[aria-current=true]")?.focus();
        updatePlayback({ focus: true });
        show(index + step, step);
      }}
    >
      <div
        className="hero-stage"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onPointerLeave={finish}
        onClickCapture={(e) => {
          if (suppressClick.current && e.detail > 0) {
            e.preventDefault();
            e.stopPropagation();
            suppressClick.current = false;
          }
        }}
      >
        <div
          ref={(node) => {
            if (node) node.inert = false;
          }}
          key={current.id}
          className={outgoing ? "hero-frame hero-enter" : "hero-frame"}
        >
          {current.content}
        </div>
        {other && (
          <div
            key={other.id}
            ref={(node) => {
              if (node) node.inert = true;
            }}
            aria-hidden="true"
            className={outgoing ? "hero-frame hero-exit" : "hero-frame hero-peek"}
          >
            {other.content}
          </div>
        )}
      </div>
      {multiple && (
        <>
          <button
            type="button"
            aria-label={t("home.hero.previous")}
            onClick={() => show(index - 1, -1)}
            className="hero-step left-1"
          >
            <Icon name="chevron" className="size-6 rotate-180" />
          </button>
          <button
            type="button"
            aria-label={t("home.hero.next")}
            onClick={() => show(index + 1, 1)}
            className="hero-step right-1"
          >
            <Icon name="chevron" className="size-6" />
          </button>
          <div className="hero-pagination">
            {slides.map(({ id, title }, i) => (
              <button
                type="button"
                key={id}
                aria-current={i === index}
                aria-label={t("home.hero.show", { title, n: i + 1, total: count })}
                onClick={() => show(i, i > index ? 1 : -1)}
              >
                <span className={playing && i === index ? "hero-progress" : ""} />
              </button>
            ))}
          </div>
          {!reduced && !pageWide && (
            <button
              type="button"
              className="hero-playback"
              title={pauseLabel}
              aria-label={pauseLabel}
              onClick={() => updatePlayback({ paused: !paused, focus: false })}
            >
              <svg
                viewBox="0 0 20 20"
                width="16"
                height="16"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d={paused ? "M5 3L17 10 5 17Z" : "M4 3H8V17H4ZM12 3H16V17H12Z"} />
              </svg>
            </button>
          )}
          <span className="sr-only" aria-live={playing ? "off" : "polite"} aria-atomic="true">
            {t("home.hero.position", { title: current.title, n: index + 1, total: count })}
          </span>
        </>
      )}
    </div>
  );
}
