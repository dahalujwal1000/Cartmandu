import { useTranslation } from "react-i18next";

import type { RiderTask } from "../../api/client";
import { cartErrorKey } from "../cart/errors";
import { useReportFailed } from "./api";

/** The buyer opened the parcel and it is not right: no code, no cash, take it back (ADR 0044). */
export function TakeBack({ task }: { task: RiderTask }) {
  const { t } = useTranslation();
  const report = useReportFailed(task.id);
  return (
    <section
      aria-labelledby="take-back"
      className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:p-5"
    >
      <h2 id="take-back" role="status" className="text-xl font-semibold">
        {t("rider.takeBack")}
      </h2>
      <div className="text-lg">
        <p className="text-base">{t("rider.buyerFound")}</p>
        <p className="font-semibold">{t(`orders.after.reason.${task.problem}`)}</p>
        {task.problem_note && <p className="text-base text-pretty">“{task.problem_note}”</p>}
      </div>
      {task.cod_to_collect_paisa > 0 && <p className="font-semibold">{t("rider.noCash")}</p>}
      <button
        type="button"
        disabled={report.isPending}
        onClick={() => report.mutate({ reason: "problem_found" })}
        className="btn-primary min-h-14 w-full text-lg"
      >
        {t("rider.haveItBack")}
      </button>
      {report.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(report.error))}
        </p>
      )}
    </section>
  );
}
