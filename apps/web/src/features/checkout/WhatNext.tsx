import { useTranslation } from "react-i18next";

import { MoneyThread } from "../../components/MoneyThread";
import { formatNpr } from "../../lib/money";

/** The last step: who pays or looks, and gives the code. */
function lastStep(cod: boolean, atCounter: boolean, gift: boolean) {
  if (cod) return gift ? "giftCodCode" : "codCode";
  if (gift) return "giftPrepaidCode";
  return atCounter ? "counterCode" : "prepaidCode";
}

/** Before the buyer commits: where their money goes next, on the money thread. */
export function WhatNext({
  method,
  total,
  atCounter,
  gift,
}: {
  method: string;
  total: number;
  atCounter: boolean;
  gift: boolean;
}) {
  const { t, i18n } = useTranslation();
  const cod = method === "cod";
  const arrives = atCounter ? "counter" : "door";
  const then = gift ? (atCounter ? "giftCounter" : "giftDoor") : `${arrives}Detail`;
  return (
    <div className="-mx-4 border-y border-brass-200 bg-brass-50 px-4 py-5 sm:-mx-6 sm:px-6">
      <h3 className="font-display text-lg font-semibold text-brass-900">
        {t("checkout.next.title")}
      </h3>
      <MoneyThread
        current={-1}
        className="mt-4"
        steps={[
          {
            key: "place",
            label: t(cod ? "checkout.next.place" : "checkout.next.pay"),
            detail: t(cod ? "checkout.next.codPlace" : "checkout.next.prepaidPay"),
          },
          {
            key: "door",
            label: t(`checkout.next.${arrives}`),
            detail: t(`checkout.next.${then}`),
          },
          {
            key: "code",
            label: t(gift ? "checkout.next.giftCode" : "checkout.next.code"),
            detail: t(`checkout.next.${lastStep(cod, atCounter, gift)}`, {
              amount: formatNpr(total, i18n.language),
            }),
          },
        ]}
      />
    </div>
  );
}
