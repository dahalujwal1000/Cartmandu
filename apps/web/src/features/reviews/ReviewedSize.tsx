import { useTranslation } from "react-i18next";

import type { Review } from "../../api/client";
import { sizeName } from "../../lib/options";

/** "Size EU 42 · Small": the size this buyer received, and how it fits if they said. */
export function ReviewedSize({ review: { size, fit } }: { review: Pick<Review, "size" | "fit"> }) {
  const { t } = useTranslation();
  if (!size) return null;
  return (
    <p className="text-sm text-stone-600">
      {[t("reviews.fit.size", { size: sizeName(size, t) }), fit && t(`reviews.fit.${fit}`)]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}
