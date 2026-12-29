import { useTranslation } from "react-i18next";

import { MoneyThread } from "../../components/MoneyThread";
import { formatNpr } from "../../lib/money";

/** Before the buyer commits: where their money goes next, on the money thread. */
export function WhatNext({ method, total }: { method: string; total: number }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const cod = method === "cod";
  return (
    <div className="-mx-4 border-y border-brass-200 bg-brass-50 px-4 py-5 sm:-mx-6 sm:px-6">
      <h3 className="font-display text-lg font-semibold text-brass-900">
        {t("checkout.next.title")}
      </h3>
      <MoneyThread
        current={-1}
        className="mt-4"
        steps={
          cod
            ? [
                {
                  key: "place",
                  label: t("checkout.next.place"),
                  detail: t("checkout.next.codPlace"),
                },
                {
                  key: "door",
                  label: t("checkout.next.door"),
                  detail: t("checkout.next.doorDetail"),
                },
                {
                  key: "code",
                  label: t("checkout.next.code"),
                  detail: t("checkout.next.codCode", { amount: formatNpr(total, lang) }),
                },
              ]
            : [
                {
                  key: "place",
                  label: t("checkout.next.pay"),
                  detail: t("checkout.next.prepaidPay"),
                },
                {
                  key: "door",
                  label: t("checkout.next.door"),
                  detail: t("checkout.next.doorDetail"),
                },
                {
                  key: "code",
                  label: t("checkout.next.code"),
                  detail: t("checkout.next.prepaidCode"),
                },
              ]
        }
      />
    </div>
  );
}
