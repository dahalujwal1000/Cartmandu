import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { ProductImage as Image } from "../../api/client";
import { Icon } from "../../components/icons";
import { formatNumber } from "../../lib/money";
import { PhotoStrip } from "./PhotoStrip";
import { mismatched, ProductImage } from "./ProductImage";

/** The point to zoom in on, from 0 to 1 across and down the box that shows the photo. */
type Spot = { x: number; y: number };

const CENTRE: Spot = { x: 0.5, y: 0.5 };
const DOUBLE_TAP_MS = 350;
const DRAG_PX = 8; // a mouse that moved further than this has dragged, not clicked
const UNSPLASH_ZOOM_WIDTH = 1600;
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };

type Props = {
  photos: (Image | null)[]; // null: failed to load
  index: number;
  onIndex: (index: number) => void;
  onFail: (photo: Image) => void;
  /** The photos on the page behind. Focus returns to the one on screen. */
  page: RefObject<HTMLDivElement>;
};

/** Product photos over the whole screen: swipe or step through them, tap one to zoom in. */
export function PhotoViewer({ photos, index, onIndex, onFail, page }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const [shown, setShown] = useState(false);
  const [zoom, setZoom] = useState<Spot | null>(null);

  useLayoutEffect(() => {
    const sheet = dialog.current;
    if (!sheet) return;
    const behind = page.current;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (sheet.showModal) sheet.showModal();
    else {
      sheet.open = true;
      sheet.querySelector("button")?.focus({ preventScroll: true });
    }
    setShown(true); // a closed dialog has no width, so the photos wait for this to line up
    return () => {
      sheet.close?.();
      document.body.style.overflow = overflow;
      behind?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
    };
  }, [page]);

  // Closing goes back one history entry. A second press must not go back another.
  function close() {
    if (closing.current) return;
    closing.current = true;
    navigate(-1);
  }

  function show(at: number) {
    if (at < 0 || at >= photos.length) return;
    setZoom(null);
    onIndex(at);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    // Zoomed in, the arrow keys move around the photo. With Alt, the left one means Back.
    const step = ARROWS[event.key];
    if (!step || zoom || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    show(index + step);
  }

  const photo = photos[index];
  const hint = zoom ? t("photos.hintOut") : t("photos.hint");
  return (
    <dialog
      ref={dialog}
      aria-label={t("photos.label")}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      // Some browsers close a dialog on Back without asking first.
      onClose={() => {
        if (!dialog.current?.open) close();
      }}
      className="photo-viewer fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-white text-stone-900"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-3 py-1 pr-1 pl-4">
          {photo && !mismatched(photo) && (
            <p className="text-sm text-stone-600 pointer-fine:hidden">{hint}</p>
          )}
          <button
            type="button"
            aria-label={t("photos.close")}
            onClick={close}
            className="btn-ghost ml-auto size-11 p-0"
          >
            <Icon name="cross" />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          {shown && (
            <PhotoStrip index={index} onIndex={show} label={t("photos.label")}>
              {photos.map((item, i) => (
                <ZoomPhoto
                  key={item?.url ?? i}
                  photo={item}
                  n={i + 1}
                  current={i === index}
                  wanted={Math.abs(i - index) <= 1}
                  zoom={i === index ? zoom : null}
                  onZoom={setZoom}
                  onFail={onFail}
                />
              ))}
            </PhotoStrip>
          )}
        </div>
        {photos.length > 1 && <Steps index={index} total={photos.length} onStep={show} />}
      </div>
    </dialog>
  );
}

type StepsProps = { index: number; total: number; onStep: (index: number) => void };

/** Previous, where you are, next. At an end the button stays focusable, so a keyboard user is not
 * thrown out of the row. */
function Steps({ index, total, onStep }: StepsProps) {
  const { t, i18n } = useTranslation();
  const digits = (value: number) => formatNumber(value, i18n.language);
  const button = "btn-ghost size-11 p-0 aria-disabled:cursor-default aria-disabled:text-stone-400";
  return (
    <div className="flex items-center justify-center gap-2 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        aria-label={t("photos.previous")}
        aria-disabled={index === 0}
        onClick={() => onStep(index - 1)}
        className={button}
      >
        <Icon name="chevron" className="size-5 rotate-180" />
      </button>
      <p role="status" className="min-w-28 text-center text-sm font-medium tabular-nums">
        {t("photos.position", { n: digits(index + 1), total: digits(total) })}
      </p>
      <button
        type="button"
        aria-label={t("photos.next")}
        aria-disabled={index === total - 1}
        onClick={() => onStep(index + 1)}
        className={button}
      >
        <Icon name="chevron" />
      </button>
    </div>
  );
}

type ZoomPhotoProps = {
  photo: Image | null;
  n: number;
  current: boolean;
  wanted: boolean; // on screen, or one swipe away
  zoom: Spot | null;
  onZoom: (spot: Spot | null) => void;
  onFail: (photo: Image) => void;
};

/** One photo as large as the screen allows. Zoomed in, its box scrolls: a finger drags it, a mouse
 * moves over it. */
function ZoomPhoto({ photo, n, current, wanted, zoom, onZoom, onFail }: ZoomPhotoProps) {
  const { t, i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const lastTap = useRef(-Infinity);
  const pressed = useRef({ x: 0, y: 0 });

  useLayoutEffect(() => {
    if (zoom && box.current) look(box.current, zoom);
  }, [zoom]);

  if (!photo || mismatched(photo))
    return <ProductImage image={photo} size="screen" className="size-full shrink-0 snap-center" />;

  function handleClick(event: MouseEvent) {
    const fromKeyboard = event.detail === 0;
    const { x, y } = pressed.current;
    if (!fromKeyboard && Math.hypot(event.clientX - x, event.clientY - y) > DRAG_PX) return;
    if (event.timeStamp - lastTap.current < DOUBLE_TAP_MS) return;
    lastTap.current = event.timeStamp;
    if (zoom || !box.current) onZoom(null);
    else onZoom(fromKeyboard ? CENTRE : spotOf(event, box.current));
  }

  function handlePointerMove(event: PointerEvent) {
    if (zoom && box.current && event.pointerType === "mouse")
      look(box.current, spotOf(event, box.current));
  }

  const larger = zoom && largerUrl(photo);
  return (
    <div
      ref={box}
      onPointerMove={handlePointerMove}
      className={`size-full shrink-0 snap-center snap-always ${zoom ? "overflow-auto overscroll-contain" : ""}`}
    >
      <button
        type="button"
        tabIndex={current ? 0 : -1}
        onMouseDown={(event) => {
          pressed.current = { x: event.clientX, y: event.clientY };
        }}
        onClick={handleClick}
        className={`relative block focus-visible:outline-offset-[-4px] ${zoom ? "size-[250%] cursor-zoom-out md:size-[200%]" : "size-full cursor-zoom-in"}`}
      >
        {wanted && (
          <ProductImage
            image={photo}
            size="screen"
            onFail={() => onFail(photo)}
            className="size-full"
          />
        )}
        {/* Laid over the photo, which stays visible until this has loaded. */}
        {larger && (
          <img
            src={larger}
            alt=""
            draggable={false}
            className="absolute inset-0 size-full object-contain"
          />
        )}
        <span className="sr-only">
          {t(zoom ? "photos.zoomOut" : "photos.zoomIn", { n: formatNumber(n, i18n.language) })}
        </span>
      </button>
    </div>
  );
}

/** Scroll the zoomed photo so that the given spot stays under the finger or the mouse. */
function look(box: HTMLElement, spot: Spot) {
  box.scrollLeft = spot.x * (box.scrollWidth - box.clientWidth);
  box.scrollTop = spot.y * (box.scrollHeight - box.clientHeight);
}

function spotOf(event: MouseEvent, box: HTMLElement): Spot {
  const area = box.getBoundingClientRect();
  if (!area.width || !area.height) return CENTRE;
  return {
    x: (event.clientX - area.left) / area.width,
    y: (event.clientY - area.top) / area.height,
  };
}

/** Unsplash serves any width. Every other photo has no larger file than the one on screen. */
function largerUrl(photo: Image): string | null {
  if (photo.source !== "unsplash") return null;
  const url = new URL(photo.url);
  url.searchParams.set("w", String(UNSPLASH_ZOOM_WIDTH));
  return url.href;
}
