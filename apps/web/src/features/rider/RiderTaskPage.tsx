import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { FailureReason, RiderTask } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { AddressSummary } from "../checkout/AddressSummary";
import { useArrived, useReportFailed, useResendCode, useRiderTask, useVerifyCode } from "./api";

const REASONS: FailureReason[] = ["not_home", "refused", "wrong_address", "unreachable", "other"];

export function RiderTaskPage() {
  const { t } = useTranslation();
  const { taskId = "" } = useParams();
  const task = useRiderTask(taskId);

  if (task.isPending) {
    return (
      <div aria-busy="true" className="h-48 animate-pulse rounded-lg bg-stone-200">
        <p className="sr-only">{t("common.loading")}</p>
      </div>
    );
  }
  if (task.isError) {
    return (
      <div className="space-y-3 py-10 text-center">
        <p role="alert">{t(cartErrorKey(task.error))}</p>
        <Link to="/rider" className="text-brand-700 underline">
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
        <Link to="/rider" className="text-sm text-brand-700 hover:underline">
          {t("rider.back")}
        </Link>
        <h1 className="text-2xl font-bold">{t("orders.number", { number: task.order_number })}</h1>
        <p className="text-sm text-stone-600">{t(`rider.status.${task.status}`)}</p>
      </div>

      <section className="space-y-3 rounded-lg border border-stone-200 bg-white p-4">
        <AddressSummary address={task.address} />
        <a
          href={`tel:${task.address.phone}`}
          className="inline-block rounded-md border border-stone-300 px-3 py-2 text-sm font-medium hover:border-brand-600"
        >
          {t("rider.call", { phone: task.address.phone })}
        </a>
        <ul className="border-t border-stone-100 pt-3 text-sm text-stone-700">
          {task.items.map((item, i) => (
            <li key={i}>
              {item.name_en} × {formatNumber(item.quantity, lang)}
            </li>
          ))}
        </ul>
        <p className="text-lg font-semibold">
          {task.cod_to_collect_paisa > 0 ? (
            <span className="money">
              {t("rider.collect", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}
            </span>
          ) : (
            <span className="text-emerald-800">{t("rider.prepaid")}</span>
          )}
        </p>
      </section>

      {task.status === "assigned" && <ArriveButton taskId={task.id} />}
      {task.status === "arrived" && <CodeForm task={task} />}
      {task.status === "delivered" && (
        <p role="status" className="rounded-lg bg-emerald-50 p-4 font-medium text-emerald-900">
          {t("rider.delivered")}
        </p>
      )}
      {task.status === "failed" && (
        <p role="status" className="rounded-lg bg-stone-100 p-4 text-stone-800">
          {t("rider.failedDone")}
        </p>
      )}
      {task.status === "disputed" && (
        <p role="status" className="rounded-lg bg-amber-50 p-4 text-amber-900">
          {t("rider.disputed")}
        </p>
      )}
      {open && <FailedForm taskId={task.id} />}
      {task.otp && task.status === "arrived" && (
        <p className="text-xs text-stone-500">
          {t("rider.codeExpires", { time: formatDateTime(task.otp.expires_at, lang) })}
        </p>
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
        className="w-full rounded-md bg-brand-700 px-4 py-3 text-base font-medium text-white hover:bg-brand-900 disabled:opacity-60"
      >
        {t("rider.arrived")}
      </button>
      <p className="text-center text-xs text-stone-600">{t("rider.arrivedNote")}</p>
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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        verify.mutate({ code, cash_collected: cash }, { onError: () => setCode("") });
      }}
      className="space-y-4 rounded-lg border border-stone-200 bg-white p-4"
    >
      <div className="space-y-1">
        <label htmlFor="delivery-code" className="block font-medium">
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
          className="money w-full rounded-md border border-stone-300 px-3 py-3 text-center text-2xl tracking-[0.4em]"
        />
        <p id="code-help" className="text-xs text-stone-600">
          {otp && t("rider.attemptsLeft", { n: formatNumber(otp.attempts_left, lang) })}
        </p>
      </div>
      {cod && (
        <label className="flex items-start gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-950">
          <input
            type="checkbox"
            checked={cash}
            onChange={(e) => setCash(e.target.checked)}
            className="mt-0.5 h-5 w-5"
          />
          <span>{t("rider.cashTick", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}</span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(error))}
        </p>
      )}
      <button
        type="submit"
        disabled={code.length !== 6 || (cod && !cash) || verify.isPending}
        className="w-full rounded-md bg-brand-700 px-4 py-3 text-base font-medium text-white hover:bg-brand-900 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {t("rider.confirm")}
      </button>
      {otp && otp.reissues_left > 0 && (
        <button
          type="button"
          disabled={resend.isPending}
          onClick={() => resend.mutate(undefined, { onSuccess: () => setCode("") })}
          className="w-full text-sm font-medium text-brand-700 underline disabled:opacity-60"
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
        className="w-full rounded-md border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:border-red-300 hover:text-red-800"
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
      className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-4"
    >
      <fieldset className="space-y-2">
        <legend className="font-medium">{t("rider.whyFailed")}</legend>
        {REASONS.map((r) => (
          <label key={r} className="flex items-center gap-3 text-sm">
            <input
              type="radio"
              name="reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="h-4 w-4"
            />
            {t(`rider.reasons.${r}`)}
          </label>
        ))}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>{t("rider.note")}</span>
        <input
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2"
        />
      </label>
      {report.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(report.error))}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={report.isPending}
          className="rounded-md bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-60"
        >
          {t("rider.recordFailed")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-md px-3 py-2 text-sm text-stone-700 underline"
        >
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
