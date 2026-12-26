import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProductImage as Image } from "../../api/client";

interface Props {
  image: Image | null | undefined;
  /** thumb: lists and small photos. full: framed, on the product page. screen: the whole photo
   * without a frame, in the full-screen viewer. */
  size: "thumb" | "full" | "screen";
  onFail?: () => void;
  className?: string;
}

const ABO_URL = "https://amazon-berkeley-objects.s3.amazonaws.com/index.html";
const MEDIA_RE = /^(\/api\/v1\/media\/[^/]+\/)\d+\.webp$/;
const MEDIA_WIDTHS = [320, 640, 1200]; // apps/api/app/modules/media/service.py WIDTHS

/** Uploaded photos exist at three widths (ADR 0023): let the browser pick the smallest that
 * fills the frame (M13). Catalogue and Unsplash photos have one size, so no srcset. */
export function mediaSrcSet(src: string): string | undefined {
  const match = MEDIA_RE.exec(src);
  if (!match) return undefined;
  return MEDIA_WIDTHS.map((w) => `${match[1]}${w}.webp ${w}w`).join(", ");
}
const CC_BY_URL = "https://creativecommons.org/licenses/by/4.0/";

/**
 * A product photo, or a neutral placeholder when there is none or it fails to load.
 * Unsplash photos are hotlinked and fill the frame. Amazon Berkeley Objects photos are packshots
 * on white, served by the web app: they sit whole on a white tile, so a white product looks white.
 */
export function ProductImage({ image, size, onFail, className = "" }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = image ? (size === "thumb" ? image.thumb : image.url) : null;

  const { t } = useTranslation();
  // The stock image for P0138 shows a trainer. Use a labelled illustration instead.
  if (image && mismatched(image))
    return (
      <div className={`grid place-items-center bg-stone-100 ${className}`}>
        <svg
          role="img"
          aria-label={t("shopUI.shoe")}
          viewBox="0 0 240 160"
          className="size-full max-h-full p-[7%]"
        >
          <ellipse cx="119" cy="121" rx="101" ry="6" fill="#d6d1c9" />
          <path fill="#211f21" d="M18 101h199q7 8-5 12c-25 8-82 8-111 0l-33-7-2 10H19Z" />
          <path
            fill="#49352c"
            d="M18 100q-3-25 6-46c9-9 20 15 45 7 14-5 20-20 34-17l43 29c27 13 72 5 74 29-17 11-87 14-119 5-35-11-55-2-83-7Z"
          />
          <path fill="#64483a" d="M93 50q-15 16-41 18l19 28 37 7 34-28Z" />
          <path
            fill="none"
            stroke="#231c18"
            strokeWidth="3.5"
            strokeLinecap="round"
            d="m112 54-14 6m23 0-14 6m23 0-14 6m23 0-14 6"
          />
          <path
            stroke="#ac8670"
            strokeWidth="1.5"
            fill="none"
            d="M22 96c58-9 79 19 177 7m-37-20q-8 9-7 20m15-14 27 1"
          />
        </svg>
      </div>
    );
  if (!image || !src || failed === src)
    return <Placeholder full={size !== "thumb"} className={className} />;

  const packshot = image.source === "abo" && size !== "screen";
  const fit = size === "screen" ? "object-contain" : "bg-stone-100 object-cover";
  const img = (
    <img
      // Before src: Safari and Firefox start the download as soon as they have the address.
      loading={size === "thumb" ? "lazy" : "eager"}
      srcSet={size === "screen" ? undefined : mediaSrcSet(src)}
      sizes={
        size === "thumb"
          ? "(min-width: 1024px) 15rem, (min-width: 640px) 33vw, 50vw"
          : "(min-width: 1024px) 50vw, 100vw"
      }
      src={src}
      alt={image.alt}
      // In the viewer a mouse moves the zoomed photo. The browser's own drag would stop that.
      draggable={size === "screen" ? false : undefined}
      decoding="async"
      onError={() => {
        setFailed(src);
        onFail?.();
      }}
      className={packshot ? "h-full w-full object-contain p-[7%]" : `${fit} ${className}`}
    />
  );
  return packshot ? <div className={`packshot ${className}`}>{img}</div> : img;
}

/** The words for a photo that shows something like the item, not the item itself. */
export function standIn(image: Image): "shopUI.shoe" | "catalog.illustrative" | null {
  if (mismatched(image)) return "shopUI.shoe";
  // The same photos whose credit says so below: Unsplash, and Commons without "-exact".
  const exact = !image.credit_name || image.source === "abo" || image.source === "commons-exact";
  return exact ? null : "catalog.illustrative";
}

export function mismatched(image: Image) {
  return image.url.includes("photo-1552346154-21d32810aba3");
}
function Placeholder({ className, full }: { className: string; full: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      role="img"
      aria-label={t("catalog.noImage")}
      className={`flex flex-col gap-2 items-center justify-center bg-stone-100 text-stone-500 ${className}`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-10 w-10"
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <rect x="3" y="4" width="18" height="16" rx="2" strokeWidth="1.5" />
        <circle cx="9" cy="10" r="2" strokeWidth="1.5" />
        <path d="m21 16-5-5-9 9" strokeWidth="1.5" />
      </svg>
      {full && <span className="text-sm text-stone-600">{t("catalog.noImage")}</span>}
    </div>
  );
}

/**
 * Credit under the product photo. Unsplash asks for "Photo by <name> on Unsplash" with links to
 * both; those photos are stand-ins. ABO photos show the actual item and are CC BY 4.0, which asks
 * for the credit and a link to the license. Wikimedia Commons photos are "commons-exact" when they
 * show the very product and "commons" when they stand in for it.
 */
export function ImageCredit({ image }: { image: Image | null | undefined }) {
  const { t } = useTranslation();
  if (image && mismatched(image))
    return <p className="text-xs text-stone-600">{t("shopUI.shoe")}</p>;
  if (!image?.credit_name) return null;

  if (image.source === "abo") {
    return (
      <p className="text-xs text-stone-500">
        {t("catalog.photoBy")} {image.credit_name} ·{" "}
        <a
          href={image.credit_url ?? ABO_URL}
          className="underline"
          target="_blank"
          rel="noreferrer"
        >
          Amazon Berkeley Objects
        </a>{" "}
        (
        <a href={CC_BY_URL} className="underline" target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>
        )
      </p>
    );
  }

  // The credit names the author and the licence; the file page links to the licence text.
  if (image.source?.startsWith("commons") && image.credit_url) {
    return (
      <p className="text-xs text-stone-500">
        {t("catalog.photoBy")}{" "}
        <a href={image.credit_url} className="underline" target="_blank" rel="noreferrer">
          {image.credit_name}
        </a>{" "}
        · Wikimedia Commons
        {image.source === "commons" && ` · ${t("catalog.illustrative")}`}
      </p>
    );
  }

  return (
    <p className="text-xs text-stone-500">
      {t("catalog.photoBy")}{" "}
      {image.credit_url ? (
        <a href={image.credit_url} className="underline" target="_blank" rel="noreferrer">
          {image.credit_name}
        </a>
      ) : (
        image.credit_name
      )}{" "}
      {t("catalog.onUnsplash")}{" "}
      <a
        href="https://unsplash.com/?utm_source=trusted_commerce_nepal_fyp&utm_medium=referral"
        className="underline"
        target="_blank"
        rel="noreferrer"
      >
        Unsplash
      </a>
      {" · "}
      {t("catalog.illustrative")}
    </p>
  );
}
