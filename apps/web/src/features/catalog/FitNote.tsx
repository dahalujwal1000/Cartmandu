import { useTranslation } from "react-i18next";

import type { FitSummary } from "../../api/client";

/** Under the sizes: what buyers said about the fit, and which way to go between two sizes. */
export function FitNote({ fit }: { fit: FitSummary }) {
  const { t } = useTranslation();
  const { verdict, small, right, large } = fit;
  const said = verdict === "mixed" ? 0 : fit[verdict];
  return (
    <p className="mt-2 text-sm text-pretty text-stone-700">
      {t(`sizeGuide.fit.${verdict}`, { said, all: small + right + large, small, right, large })}
    </p>
  );
}
