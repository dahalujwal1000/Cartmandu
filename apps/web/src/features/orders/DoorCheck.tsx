import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import type { DoorProblem, OrderDetail } from "../../api/client";
import { OptionText } from "../../components/OptionText";
import { formatNumber } from "../../lib/money";
import { productName } from "../../lib/productName";
import { cartErrorKey } from "../cart/errors";
import { useDoorProblem } from "./api";
import { handover } from "./handover";

const PROBLEMS: DoorProblem[] = ["wrong_item", "damaged", "missing_items", "not_as_described"];

/** What has to be in the parcel, to hold against what is in it. */
export function InTheParcel({ items }: { items: OrderDetail["items"] }) {
  const { i18n } = useTranslation();
  return (
    <ul className="space-y-1 border-l-2 border-brass-400 pl-3 font-medium">
      {items.map((item) => (
        <li key={item.id}>
          {productName(item, i18n.language)}{" "}
          <OptionText attributes={item.variant_attributes} className="text-brand-100" />{" "}
          <span className="whitespace-nowrap">× {formatNumber(item.quantity, i18n.language)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The buyer says what is wrong with the parcel they opened with the rider (ADR 0044). */
export function DoorProblemForm({
  order,
  onSent,
  onCancel,
}: {
  order: OrderDetail;
  onSent: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const send = useDoorProblem(order.id);
  const [problem, setProblem] = useState<DoorProblem | null>(null);
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // The button that opened it is gone: go on from here.
  useEffect(() => form.current?.focus(), []);

  return (
    <form
      ref={form}
      tabIndex={-1}
      noValidate
      aria-labelledby="door-problem"
      onSubmit={(e) => {
        e.preventDefault();
        setMissing(!problem);
        if (problem) send.mutate({ problem, note }, { onSuccess: onSent });
      }}
      className="max-w-xl space-y-3 rounded-xl bg-white p-4 text-stone-900"
    >
      <fieldset>
        <legend id="door-problem" className="mb-1 font-semibold">
          {t("orders.after.reasonLabel")}
        </legend>
        {PROBLEMS.map((one) => (
          <label key={one} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="door-problem"
              value={one}
              checked={problem === one}
              onChange={() => setProblem(one)}
              className="h-5 w-5 accent-brand-700"
            />
            {t(`orders.after.reason.${one}`)}
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>{t("orders.door.note")}</span>
        <input
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          className="field min-h-11"
        />
      </label>
      <p className="text-sm text-pretty text-stone-700">
        {t("orders.door.whatHappens", handover(order))}
      </p>
      {(missing || send.error) && (
        <p role="alert" className="text-sm text-red-700">
          {t(missing ? "orders.after.reasonNeeded" : cartErrorKey(send.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={send.isPending} className="btn-primary max-sm:w-full">
          {t("orders.door.giveBack")}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary max-sm:w-full">
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** The code is stopped: what the buyer does now, and the way back if they looked wrongly. */
export function GiveBack({ order, onFine }: { order: OrderDetail; onFine: () => void }) {
  const { t } = useTranslation();
  const withdraw = useDoorProblem(order.id);
  const found = order.door_problem;
  if (!found) return null;
  return (
    <>
      <p className="max-w-xl text-lg text-pretty">
        {t("orders.door.said", { problem: t(`orders.after.reason.${found.problem}`) })}{" "}
        {t(
          order.payment_method === "cod" ? "orders.door.payNothing" : "orders.door.stillHeld",
          handover(order),
        )}
      </p>
      <p className="max-w-xl text-pretty text-brand-100">
        {t("orders.door.next", handover(order))}
      </p>
      <button
        type="button"
        disabled={withdraw.isPending}
        onClick={() => withdraw.mutate(null, { onSuccess: onFine })}
        className="btn min-h-12 border border-brand-300 px-5 text-white hover:bg-brand-800 max-sm:w-full"
      >
        {t("orders.door.fine")}
      </button>
      {withdraw.error && (
        <p role="alert" className="font-medium text-brass-200">
          {t(cartErrorKey(withdraw.error))}
        </p>
      )}
    </>
  );
}
