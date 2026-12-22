import { useTranslation } from "react-i18next";

import type { SellerReturn } from "../../api/client";

/** Why the buyer sent an order back or reported it, and what they wrote. */
export function BuyerWords({ issue }: { issue: NonNullable<SellerReturn["issue"]> }) {
  const { t } = useTranslation();
  return (
    <p className="rounded-lg bg-stone-100 p-3">
      <span className="font-medium">{t(`orders.after.reason.${issue.reason}`)}</span>
      {issue.details && (
        <span className="block whitespace-pre-line text-stone-700">{issue.details}</span>
      )}
    </p>
  );
}
