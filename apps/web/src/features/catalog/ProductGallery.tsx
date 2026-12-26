import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";

import type { ProductImage as Image } from "../../api/client";
import { Icon } from "../../components/icons";
import { formatNumber } from "../../lib/money";
import { PhotoStrip } from "./PhotoStrip";
import { PhotoViewer } from "./PhotoViewer";
import { ImageCredit, mismatched, ProductImage, standIn } from "./ProductImage";
import { PHOTO_FRAME } from "./ProductLoading";

const SLIDE = "relative size-full shrink-0 snap-center snap-always";

type Props = {
  images: Image[];
  /** Phones name the photographers under "About this item" (AboutItem.tsx). */
  phone?: boolean;
};

/** The product page's photos: swipe on a phone, small photos to pick from on a larger screen, and
 * a tap opens them full screen. */
export function ProductGallery({ images, phone = false }: Props) {
  const { t } = useTranslation();
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const page = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(0);
  const [moved, setMoved] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);

  // null: there is no photo to show, because it failed to load or the product has none.
  const photos = images.length
    ? images.map((image) => (failed.includes(image.url) ? null : image))
    : [null];
  const index = Math.min(picked, photos.length - 1);
  const handleFail = (image: Image) => setFailed((urls) => [...urls, image.url]);
  // A shopper who never swipes downloads one photo. loading="lazy" would not do: Chrome loads
  // ahead in a row like this one, and fetches them all.
  const wanted = (i: number) => i === index || (moved && Math.abs(i - index) === 1);

  // The viewer is a history entry, so the phone's Back button closes it (as in MobileSearch).
  function open(at: number) {
    setPicked(at);
    navigate(
      { pathname, search, hash },
      { state: { ...state, photoViewer: true }, preventScrollReset: true, flushSync: true },
    );
  }

  return (
    <>
      <div className="min-w-0 md:space-y-2">
        <div ref={page} className={`${PHOTO_FRAME} overflow-hidden bg-stone-100`}>
          <PhotoStrip
            index={index}
            onIndex={setPicked}
            onMove={() => setMoved(true)}
            label={t("photos.label")}
          >
            {photos.map((photo, i) => (
              <Slide
                key={images[i]?.url ?? i}
                photo={photo}
                n={i + 1}
                total={photos.length}
                current={i === index}
                wanted={wanted(i)}
                note={phone}
                onOpen={() => open(i)}
                onFail={handleFail}
              />
            ))}
          </PhotoStrip>
        </div>
        {!phone && <ImageCredit image={images[index]} />}
        {images.length > 1 && <SmallPhotos images={images} index={index} onPick={setPicked} />}
      </div>
      {state?.photoViewer === true && (
        <PhotoViewer
          photos={photos}
          index={index}
          onIndex={setPicked}
          onFail={handleFail}
          page={page}
        />
      )}
    </>
  );
}

type SlideProps = {
  photo: Image | null;
  n: number;
  total: number;
  current: boolean;
  wanted: boolean; // on screen, or about to be
  note: boolean; // say on the photo when it only stands in for the item
  onOpen: () => void;
  onFail: (photo: Image) => void;
};

function Slide({ photo, n, total, current, wanted, note, onOpen, onFail }: SlideProps) {
  const { t, i18n } = useTranslation();
  const digits = (value: number) => formatNumber(value, i18n.language);
  const count = total > 1 ? `${digits(n)}/${digits(total)}` : "";
  const said = note && photo && standIn(photo);
  const about = said && <Badge side="left">{t(said)}</Badge>;
  if (!photo || mismatched(photo))
    return (
      <div className={SLIDE}>
        <ProductImage image={photo} size="full" className="size-full" />
        {about}
        {count && <Badge>{count}</Badge>}
      </div>
    );
  return (
    <button
      type="button"
      tabIndex={current ? 0 : -1}
      aria-haspopup="dialog"
      onClick={onOpen}
      className={`${SLIDE} cursor-zoom-in focus-visible:outline-offset-[-4px]`}
    >
      {wanted && (
        <ProductImage
          image={photo}
          size="full"
          onFail={() => onFail(photo)}
          className="size-full"
        />
      )}
      <span className="sr-only">
        {count
          ? t("photos.enlarge", { n: digits(n), total: digits(total) })
          : t("photos.enlargeOnly")}
      </span>
      {about}
      <Badge>
        <Icon name="search" className="size-4" />
        {count}
      </Badge>
    </button>
  );
}

function Badge({ side = "right", children }: { side?: "left" | "right"; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute bottom-2 flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-xs font-semibold text-stone-800 tabular-nums ${side === "left" ? "left-2" : "right-2"}`}
    >
      {children}
    </span>
  );
}

type SmallPhotosProps = { images: Image[]; index: number; onPick: (index: number) => void };

function SmallPhotos({ images, index, onPick }: SmallPhotosProps) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex gap-2 overflow-x-auto py-1 max-md:hidden">
      {images.map((image, i) => (
        <button
          type="button"
          key={image.url}
          aria-pressed={index === i}
          aria-label={t("shopUI.photo", { n: formatNumber(i + 1, i18n.language) })}
          onClick={() => onPick(i)}
          className="shrink-0 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-brand-700"
        >
          <ProductImage image={image} size="thumb" className="size-16" />
        </button>
      ))}
    </div>
  );
}
