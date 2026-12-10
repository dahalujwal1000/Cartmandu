import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProductImage as Image } from "../../api/client";

interface Props {
  image: Image | null | undefined;
  size: "thumb" | "full";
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
 * on white, served by the web app: they sit whole inside the frame, and multiply blending turns
 * their white into the frame's paper tone.
 */
export function ProductImage({ image, size, className = "" }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = image ? (size === "thumb" ? image.thumb : image.url) : null;

  if (!image || !src || failed === src) return <Placeholder className={className} />;

  const img = (
    <img
      src={src}
      srcSet={mediaSrcSet(src)}
      sizes={
        size === "thumb"
          ? "(min-width: 1024px) 20vw, (min-width: 640px) 33vw, 50vw"
          : "(min-width: 1024px) 50vw, 100vw"
      }
      alt={image.alt}
      loading={size === "thumb" ? "lazy" : "eager"}
      decoding="async"
      onError={() => setFailed(src)}
      className={
        image.source === "abo"
          ? "h-full w-full object-contain p-[7%] mix-blend-multiply"
          : `bg-stone-100 object-cover ${className}`
      }
    />
  );
  return image.source === "abo" ? <div className={`bg-stone-100 ${className}`}>{img}</div> : img;
}

function Placeholder({ className }: { className: string }) {
  const { t } = useTranslation();
  return (
    <div
      role="img"
      aria-label={t("catalog.noImage")}
      className={`flex items-center justify-center bg-stone-100 text-stone-400 ${className}`}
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
    </div>
  );
}

/**
 * Credit under the product photo. Unsplash asks for "Photo by <name> on Unsplash" with links to
 * both; those photos are stand-ins. ABO photos show the actual item and are CC BY 4.0, which asks
 * for the credit and a link to the license.
 */
export function ImageCredit({ image }: { image: Image | null | undefined }) {
  const { t } = useTranslation();
  if (!image?.credit_name) return null;

  if (image.source === "abo") {
    return (
      <p className="text-[0.72rem] text-stone-500">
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

  return (
    <p className="text-[0.72rem] text-stone-500">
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
