import { useTranslation } from "react-i18next";

import type { ProductImage as Image } from "../../api/client";

interface Props {
  image: Image | null | undefined;
  size: "thumb" | "full";
  className?: string;
}

/** Hotlinked Unsplash photo, or a neutral placeholder while a product has none. */
export function ProductImage({ image, size, className = "" }: Props) {
  const { t } = useTranslation();

  if (!image) {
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

  return (
    <img
      src={size === "thumb" ? image.thumb : image.url}
      alt={image.alt}
      loading={size === "thumb" ? "lazy" : "eager"}
      decoding="async"
      className={`bg-stone-100 object-cover ${className}`}
    />
  );
}

/** Unsplash asks for "Photo by <name> on Unsplash" with links to both. */
export function ImageCredit({ image }: { image: Image | null | undefined }) {
  const { t } = useTranslation();
  if (!image?.credit_name) return null;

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
