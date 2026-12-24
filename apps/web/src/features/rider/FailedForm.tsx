import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { DoorProblem, FailureReason } from "../../api/client";
import { cartErrorKey } from "../cart/errors";
import { useReportFailed } from "./api";

const REASONS: FailureReason[] = ["not_home", "refused", "wrong_address", "unreachable", "other"];
const OPENED: FailureReason = "problem_found";
const PROBLEMS: DoorProblem[] = ["wrong_item", "damaged", "missing_items", "not_as_described"];

/** Why the parcel could not be delivered. Something wrong with it is a reason only once the buyer
 * can have opened it (ADR 0044). */
export function FailedForm({ taskId, atTheDoor }: { taskId: string; atTheDoor: boolean }) {
  const { t } = useTranslation();
  const report = useReportFailed(taskId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FailureReason>("not_home");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<DoorProblem | "">("");
  const opened = atTheDoor && reason === OPENED;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary min-h-12 w-full text-stone-700 hover:border-red-300 hover:text-madder-700"
      >
        {t("rider.cannotDeliver")}
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        report.mutate({ reason, note, ...(opened && problem && { problem }) });
      }}
      className="space-y-4 rounded-xl border border-red-200 bg-red-50/60 p-4"
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-semibold">{t("rider.whyFailed")}</legend>
        {(atTheDoor ? [...REASONS, OPENED] : REASONS).map((r) => (
          <label
            key={r}
            className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-white px-3.5 ${
              reason === r ? "border-red-400 ring-1 ring-red-400" : "border-stone-200"
            }`}
          >
            <input
              type="radio"
              name="reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="h-5 w-5"
            />
            {t(`rider.reasons.${r}`)}
          </label>
        ))}
      </fieldset>
      {opened && (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("rider.whatIsWrong")}</span>
          <select
            required
            value={problem}
            onChange={(e) => setProblem(e.target.value as DoorProblem)}
            className="field min-h-12"
          >
            <option value="" disabled>
              {t("rider.choose")}
            </option>
            {PROBLEMS.map((one) => (
              <option key={one} value={one}>
                {t(`orders.after.reason.${one}`)}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block space-y-1.5">
        <span className="text-sm font-medium">{t("rider.note")}</span>
        <input
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          className="field min-h-12"
        />
      </label>
      {report.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(report.error))}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={report.isPending} className="btn-danger min-h-12 flex-1">
          {t("rider.recordFailed")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn min-h-12 px-4 font-medium text-stone-700 underline"
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
