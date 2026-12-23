import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerOrder } from "../../api/client";
import { productName } from "../../lib/productName";
import { cartErrorKey } from "../cart/errors";
import { useCannotSend, type CancelReason } from "./api";

const REASONS: CancelReason[] = ["out_of_stock", "damaged", "cannot_deliver", "other"];
const MIN_NOTE = 10; // the same as the API's
const MAX_NOTE = 300;

/** The seller ends an order they cannot send: why, and which item is gone if it is sold out. */
export function CannotSend({
  order,
  onCancelled,
  onKeep,
}: {
  order: SellerOrder;
  onCancelled: () => void;
  onKeep: () => void;
}) {
  const { t, i18n } = useTranslation();
  const cancel = useCannotSend(order.id);
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [gone, setGone] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState<string | null>(null);

  const several = order.items.length > 1;
  const soldOut = several ? gone : order.items.map((item) => item.id);
  const error = missing ?? (cancel.error && cartErrorKey(cancel.error));

  function whatIsMissing(): string | null {
    if (!reason) return "seller.cannotSend.reasonNeeded";
    if (reason === "out_of_stock" && soldOut.length === 0) return "seller.cannotSend.whichNeeded";
    if (reason === "other" && note.trim().length < MIN_NOTE) return "seller.cannotSend.noteNeeded";
    return null;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = whatIsMissing();
    setMissing(problem);
    if (problem || !reason) return;
    cancel.mutate(
      {
        reason,
        note: reason === "other" ? note.trim() : "",
        sold_out: reason === "out_of_stock" ? soldOut : [],
      },
      { onSuccess: onCancelled },
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-4 rounded-xl border border-stone-200 bg-stone-50 p-4"
    >
      <fieldset>
        <legend className="font-semibold text-stone-900">{t("seller.cannotSend.why")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {REASONS.map((value) => (
            <label key={value} className="option">
              <input
                type="radio"
                name={`reason-${order.id}`}
                className="sr-only"
                checked={reason === value}
                onChange={() => {
                  setReason(value);
                  setMissing(null);
                }}
              />
              {t(`seller.cannotSend.reasons.${value}`)}
            </label>
          ))}
        </div>
      </fieldset>

      {reason === "out_of_stock" && several && (
        <fieldset>
          <legend className="font-semibold text-stone-900">{t("seller.cannotSend.which")}</legend>
          {order.items.map((item) => (
            <label key={item.id} className="flex min-h-11 cursor-pointer items-center gap-3 py-1">
              <input
                type="checkbox"
                checked={gone.includes(item.id)}
                onChange={(event) => {
                  const others = gone.filter((id) => id !== item.id);
                  setGone(event.target.checked ? [...others, item.id] : others);
                  setMissing(null);
                }}
                className="size-5 shrink-0 accent-brand-700"
              />
              <span className="line-clamp-2">{productName(item, i18n.language)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {reason === "out_of_stock" && (
        <p className="text-sm text-stone-700">{t("seller.cannotSend.stockNote")}</p>
      )}
      {reason === "other" && (
        <label className="block space-y-1">
          <span className="font-semibold text-stone-900">{t("seller.cannotSend.note")}</span>
          <textarea
            value={note}
            rows={2}
            maxLength={MAX_NOTE}
            onChange={(event) => setNote(event.target.value)}
            className="field py-2"
          />
        </label>
      )}

      <p className="text-sm text-pretty text-stone-700">{t("seller.cannotSend.effect")}</p>
      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {t(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={cancel.isPending} className="btn-danger max-sm:w-full">
          {t("seller.cannotSend.confirm")}
        </button>
        <button type="button" onClick={onKeep} className="btn-secondary max-sm:w-full">
          {t("seller.cannotSend.keep")}
        </button>
      </div>
    </form>
  );
}
