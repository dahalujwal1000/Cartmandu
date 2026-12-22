import { useState } from "react";
import { useTranslation } from "react-i18next";

import { cartErrorKey } from "../cart/errors";
import { useCancelOrder } from "./api";

/** "Cancel order", which asks once more and takes an optional reason. */
export function CancelOrder({ orderId }: { orderId: string }) {
  const { t } = useTranslation();
  const cancel = useCancelOrder(orderId);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="btn-secondary w-full hover:border-red-300 hover:text-red-800"
      >
        {t("orders.cancel")}
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        cancel.mutate(reason);
      }}
      className="space-y-3 rounded-xl border border-red-200 bg-red-50/60 p-4"
    >
      <p className="font-medium">{t("orders.cancelConfirm")}</p>
      <label className="block space-y-1 text-sm">
        <span>{t("orders.cancelReason")}</span>
        <input
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          className="field"
        />
      </label>
      {cancel.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(cancel.error))}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={cancel.isPending} className="btn-danger">
          {t("orders.cancelYes")}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="btn px-3 font-medium text-stone-700 underline"
        >
          {t("orders.cancelNo")}
        </button>
      </div>
    </form>
  );
}
