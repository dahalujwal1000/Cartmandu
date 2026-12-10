import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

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
  className = "",
}: {
  brand: string;
  audience: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`relative z-10 text-xs underline underline-offset-2 hover:no-underline ${className}`}
      >
        {t("ads.why")}
      </button>
      {open && (
        <WhyDialog
          brand={brand}
          audience={audience}
          onClose={() => {
            setOpen(false);
            opener.current?.focus();
          }}
        />
      )}
    </>
  );
}

function WhyDialog({
  brand,
  audience,
  onClose,
}: {
  brand: string;
  audience: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = box.current;
    node?.querySelector<HTMLElement>("button, a")?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>("button, a"));
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-end justify-center bg-stone-950/40 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm animate-pop-in space-y-3 rounded-2xl bg-white p-5 text-stone-900 shadow-[var(--shadow-float)]"
      >
        <h2 id={titleId} className="text-lg font-bold">
          {t("ads.whyTitle")}
        </h2>
        <p className="text-[0.95rem] leading-relaxed text-pretty text-stone-700">
          {audience
            ? t("ads.whyBody", { brand, area: audience })
            : t("ads.whyBodyNoArea", { brand })}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <Link
            to="/ad-choices"
            onClick={onClose}
            className="text-sm font-semibold text-brand-700 underline underline-offset-2"
          >
            {t("ads.aboutAds")}
          </Link>
          <button type="button" onClick={onClose} className="btn-primary">
            {t("ads.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
