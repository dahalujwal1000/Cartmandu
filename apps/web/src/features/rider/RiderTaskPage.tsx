import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { FailureReason, RiderTask } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { AddressSummary } from "../checkout/AddressSummary";
import { PickupSummary } from "../checkout/pickup";
import { useArrived, useReportFailed, useResendCode, useRiderTask, useVerifyCode } from "./api";

const REASONS: FailureReason[] = ["not_home", "refused", "wrong_address", "unreachable", "other"];

export function RiderTaskPage() {
  const { t } = useTranslation();
  const { taskId = "" } = useParams();
  const task = useRiderTask(taskId);

  if (task.isPending) {
    return (
      <div aria-busy="true" className="mx-auto h-48 max-w-xl animate-pulse rounded-xl bg-stone-200">
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  }
  if (task.isError) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p role="alert">{t(cartErrorKey(task.error))}</p>
        <Link to="/rider" className="btn-secondary">
          {t("rider.back")}
        </Link>
      </div>
    );
  }
  return <TaskView task={task.data} />;
}

function TaskView({ task }: { task: RiderTask }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const open = task.status === "assigned" || task.status === "arrived";

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="space-y-1">
        <Link
          to="/rider"
          className="inline-flex min-h-12 items-center text-[0.95rem] font-medium text-brand-700 hover:underline"
        >
          {t("rider.back")}
        </Link>
        <h1 className="text-[1.85rem] leading-tight font-semibold">
          {t("orders.number", { number: task.order_number })}
        </h1>
        <p className="text-stone-600">{t(`rider.status.${task.status}`)}</p>
      </div>

      {/* What the rider must collect is the first thing they read, in large type. */}
      <p
        className={`rounded-xl px-4 py-3.5 font-display text-xl font-semibold ${
          task.cod_to_collect_paisa > 0
            ? "bg-brass-100 text-brass-900"
            : "bg-juniper-50 text-juniper-800"
        }`}
      >
        {task.cod_to_collect_paisa > 0 ? (
          <span className="money">
            {t("rider.collect", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}
          </span>
        ) : (
          t("rider.prepaid")
        )}
      </p>

      {task.address.pickup_point && (
        <div className="surface border-l-4 border-brass-500 p-4 text-[1.05rem] sm:p-5">
          <PickupSummary point={task.address.pickup_point} heading={t("rider.pickupPoint")} />
        </div>
      )}
      <section className="surface space-y-4 p-4 sm:p-5">
        <div className="text-[1.05rem]">
          <AddressSummary address={task.address} />
        </div>
        <a href={`tel:${task.address.phone}`} className="btn-secondary min-h-12 w-full text-base">
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
            <path
              d="M5.5 3h2.2l1.1 3.6-1.6 1.2a9.5 9.5 0 0 0 5 5l1.2-1.6 3.6 1.1v2.2A1.5 1.5 0 0 1 15.5 16 12.5 12.5 0 0 1 4 4.5 1.5 1.5 0 0 1 5.5 3Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
          {t("rider.call", { phone: task.address.phone })}
        </a>
        <ul className="space-y-1 border-t border-stone-100 pt-3 text-stone-700">
          {task.items.map((item, i) => (
            <li key={i}>
              {item.name_en}{" "}
              <span className="whitespace-nowrap">× {formatNumber(item.quantity, lang)}</span>
            </li>
          ))}
        </ul>
      </section>

      {task.status === "assigned" && <ArriveButton taskId={task.id} />}
      {task.status === "arrived" && <CodeForm task={task} />}
      {task.status === "delivered" && (
        <p role="status" className="rounded-xl bg-juniper-50 p-4 font-semibold text-juniper-800">
          {t("rider.delivered")}
        </p>
      )}
      {task.status === "failed" && (
        <p role="status" className="rounded-xl bg-stone-100 p-4 text-stone-800">
          {t("rider.failedDone")}
        </p>
      )}
      {task.status === "disputed" && (
        <p role="status" className="rounded-xl bg-amber-50 p-4 text-amber-900">
          {t("rider.disputed")}
        </p>
      )}
      {/* Failure sits apart from the main path, so it is never pressed by mistake. */}
      {open && (
        <div className="border-t border-stone-200 pt-6">
          <FailedForm taskId={task.id} />
        </div>
      )}
    </div>
  );
}

function ArriveButton({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const arrived = useArrived(taskId);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={arrived.isPending}
        onClick={() => arrived.mutate(undefined)}
        className="btn-primary min-h-14 w-full text-lg"
      >
        {t("rider.arrived")}
      </button>
      <p className="text-center text-sm text-pretty text-stone-600">{t("rider.arrivedNote")}</p>
      {arrived.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(arrived.error))}
        </p>
      )}
    </div>
  );
}

function CodeForm({ task }: { task: RiderTask }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const verify = useVerifyCode(task.id);
  const resend = useResendCode(task.id);
  const [code, setCode] = useState("");
  const [cash, setCash] = useState(false);
  const cod = task.cod_to_collect_paisa > 0;
  const otp = task.otp;
  const error = verify.error ?? resend.error;
  const ready = code.length === 6 && (!cod || cash);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        verify.mutate({ code, cash_collected: cash }, { onError: () => setCode("") });
      }}
      className="surface space-y-4 p-4 sm:p-5"
    >
      <div className="space-y-1.5">
        <label htmlFor="delivery-code" className="block text-lg font-semibold">
          {t("rider.codeLabel")}
        </label>
        <input
          id="delivery-code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          aria-describedby="code-help"
          className="field money h-16 text-center font-display text-3xl tracking-[0.4em]"
        />
        <p id="code-help" className="text-sm text-stone-600">
          {otp && (
            <>
              <span>{t("rider.attemptsLeft", { n: formatNumber(otp.attempts_left, lang) })}</span>
              {" · "}
              <span>{t("rider.codeExpires", { time: formatDateTime(otp.expires_at, lang) })}</span>
            </>
          )}
        </p>
      </div>
      {cod && (
        <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border border-brass-200 bg-brass-50 px-4 py-3 text-brass-900">
          <input
            type="checkbox"
            checked={cash}
            onChange={(e) => setCash(e.target.checked)}
            className="h-6 w-6 shrink-0"
          />
          <span className="font-medium">
            {t("rider.cashTick", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(error))}
        </p>
      )}
      <button
        type="submit"
        disabled={!ready || verify.isPending}
        aria-describedby={ready ? undefined : "confirm-why"}
        className="btn-primary min-h-14 w-full text-lg"
      >
        {t("rider.confirm")}
      </button>
      {!ready && (
        // A disabled button that does not say why reads as broken.
        <p id="confirm-why" className="-mt-2 text-center text-sm text-stone-600">
          {cod ? t("rider.confirmNeedsCash") : t("rider.confirmNeedsCode")}
        </p>
      )}
      {otp && otp.reissues_left > 0 && (
        <button
          type="button"
          disabled={resend.isPending}
          onClick={() => resend.mutate(undefined, { onSuccess: () => setCode("") })}
          className="btn min-h-12 w-full font-medium text-brand-700 underline disabled:opacity-60"
        >
          {t("rider.resend", { n: formatNumber(otp.reissues_left, lang) })}
        </button>
      )}
    </form>
  );
}

function FailedForm({ taskId }: { taskId: string }) {
  const { t } = useTranslation();
  const report = useReportFailed(taskId);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<FailureReason>("not_home");
  const [note, setNote] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn-secondary min-h-12 w-full text-stone-700 hover:border-red-300 hover:text-red-800"
      >
        {t("rider.cannotDeliver")}
      </button>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        report.mutate({ reason, note });
      }}
      className="space-y-4 rounded-xl border border-red-200 bg-red-50/60 p-4"
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-semibold">{t("rider.whyFailed")}</legend>
        {REASONS.map((r) => (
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
