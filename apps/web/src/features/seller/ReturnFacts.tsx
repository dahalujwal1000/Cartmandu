import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, type SellerReturn } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { CaseRecord } from "../orders/CaseRecord";
import { OrderItems } from "./OrderItems";

/** A returned or reported order: how much, until when (`children`), who said what and what for. */
export function ReturnFacts({ item, children }: { item: SellerReturn; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-sans text-base font-semibold tracking-normal">
          {t("orders.number", { number: item.number })}
        </h3>
        <p className="money text-[1.0625rem] font-bold">
          {formatNpr(item.total_paisa, i18n.language)}
        </p>
      </div>
      {children}
      {item.issue && <CaseRecord issue={item.issue} mine />}
      <OrderItems items={item.items} />
    </>
  );
}

const DECIDED = "seller.returns.errors.decided";
const CODES: Record<string, string> = {
  illegal_transition: DECIDED,
  not_in_dispute: DECIDED,
  return_accepted: "seller.returns.errors.accepted",
  already_answered: "seller.returns.errors.answered",
  media_not_found: "media.errors.gone",
};

/** Mostly somebody else was faster: Cartmandu, or the seller in another tab. */
export function caseErrorKey(error: unknown): string {
  const known = error instanceof ApiError ? CODES[error.problem.code] : undefined;
  return known ?? cartErrorKey(error);
}
