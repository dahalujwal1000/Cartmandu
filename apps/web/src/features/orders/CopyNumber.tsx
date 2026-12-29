import { useState } from "react";
import { useTranslation } from "react-i18next";

const SAID_MS = 3000;

/** An order number that can be kept with one tap. */
export function CopyNumber({ number }: { number: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(number);
    } catch {
      return; // The browser does not allow it: the number can still be selected.
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), SAID_MS);
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-x-3">
      <span className="money text-lg font-semibold whitespace-nowrap select-all">{number}</span>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={t("orders.copyNumber", { number })}
        className="inline-flex min-h-11 items-center text-sm font-medium underline"
      >
        {t("orders.copy")}
      </button>
      <span aria-live="polite" className="text-sm">
        {copied && t("orders.copied")}
      </span>
    </span>
  );
}
