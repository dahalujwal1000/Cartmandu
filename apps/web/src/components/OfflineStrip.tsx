import { useTranslation } from "react-i18next";

import { useOnline } from "../hooks/useOnline";

/**
 * Buttons that say "Adding…" and grey boxes do not explain that they wait for a connection; this
 * strip under the header does. It lies over the page, so nothing moves, and it comes after a
 * moment: a phone that changes from Wi-Fi to mobile data has no connection for a blink.
 */
export function OfflineStrip() {
  const { t } = useTranslation();
  const online = useOnline();
  return (
    <div aria-live="polite" className="absolute inset-x-0 top-full">
      {!online && (
        <p className="motion-safe:animate-[fade-in_160ms_ease-out_800ms_both] bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-pretty text-amber-950 shadow-[var(--shadow-badge)]">
          {t("common.offline")}
        </p>
      )}
    </div>
  );
}
