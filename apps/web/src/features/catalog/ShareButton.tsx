import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Shares the product's preview link (M9): /api/v1/share/products/{slug} carries the Open Graph
 * tags chat apps read, then forwards to the product page. Uses the phone's share sheet when it
 * has one, otherwise copies the link. */
export function ShareButton({ slug, name }: { slug: string; name: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/api/v1/share/products/${encodeURIComponent(slug)}`;

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch {
        // Cancelled or refused: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      window.prompt(t("share.copyPrompt"), url);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={() => void share()}
        aria-label={t("share.label", { name })}
        className="press inline-flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-stone-700 shadow-sm ring-1 ring-stone-200 hover:text-brand-800 active:bg-stone-200 pointer-fine:h-9 pointer-fine:w-9"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
          <path
            d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <span aria-live="polite" className="text-sm text-juniper-700">
        {copied && t("share.copied")}
      </span>
    </span>
  );
}
