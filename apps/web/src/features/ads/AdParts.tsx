import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Drawer } from "../../components/Drawer";

/** "Ad" or "Sponsored": real text, so screen readers announce it (DESIGN.md 0, 7). */
export function AdChip({
  kind,
  tone = "light",
}: {
  kind: "ad" | "sponsored" | "sponsoredBrand";
  tone?: "light" | "sponsored";
}) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs leading-none font-semibold ${
        tone === "sponsored" ? "bg-sponsored-bg text-sponsored-fg" : "bg-white text-stone-900"
      }`}
    >
      {t(`ads.label.${kind}`)}
    </span>
  );
}

/** "Why this ad?" and its small dialog: who paid, for which area, and that search is unchanged. */
export function WhyThisAd({
  brand,
  audience,
  className = "relative",
}: {
  brand: string;
  audience: string;
  /** Has to position it (`relative` or `absolute`): its tap area is larger than its text. */
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`z-10 text-xs underline underline-offset-2 before:absolute before:-inset-x-2 before:-inset-y-3 hover:no-underline ${className}`}
      >
        {t("ads.why")}
      </button>
      {createPortal(
        <Drawer centered open={open} title={t("ads.whyTitle")} close={close}>
          <div className="space-y-2 px-5 pt-4 pb-3">
            <p className="text-[0.95rem] leading-relaxed text-pretty">
              {audience
                ? t("ads.whyBody", { brand, area: audience })
                : t("ads.whyBodyNoArea", { brand })}
            </p>
            <Link
              to="/ad-choices"
              onClick={close}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline underline-offset-2"
            >
              {t("ads.aboutAds")}
            </Link>
          </div>
        </Drawer>,
        document.body,
      )}
    </>
  );
}
