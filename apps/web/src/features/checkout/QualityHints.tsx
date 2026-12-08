import { useTranslation } from "react-i18next";

import type { QualityFlag } from "../../api/client";

/** The address quality check, phrased as advice: these fields are optional but help riders. */
export function QualityHints({ flags }: { flags: QualityFlag[] }) {
  const { t } = useTranslation();
  if (flags.length === 0) return null;

  return (
    <div
      role="status"
      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900"
    >
      <p className="font-medium">{t("address.quality.title")}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {flags.map((flag) => (
          <li key={flag}>{t(`address.quality.${flag}`)}</li>
        ))}
      </ul>
    </div>
  );
}
