import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { api, type LedgerCheck, type LedgerProblem, type OrderStatus } from "../../api/client";
import { Icon } from "../../components/icons";
import { EmptyState, PageHeader, SkeletonRows, StatusChip } from "../../components/Panel";
import { formatDateTime } from "../../lib/dates";
import { formatNpr, formatNumber } from "../../lib/money";
import { withSession } from "../cart/api";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { adminKey } from "./api";
import { adminErrorKey } from "./errors";

const ledgerKey = [...adminKey, "ledger"] as const;

function useLedger() {
  return useQuery({
    queryKey: ledgerKey,
    queryFn: () => withSession(() => api.GET("/api/v1/admin/ledger")),
  });
}

function useCheckNow() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => withSession(() => api.POST("/api/v1/admin/ledger/check")),
    // The menu and the overview count the wrong orders too.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKey }),
  });
}

/** Does the money of the whole shop add up? The verdict first, then both sides of the sum. */
export function LedgerPage() {
  const { t } = useTranslation();
  const ledger = useLedger();
  const check = useCheckNow();
  const latest = ledger.data?.latest;

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("admin.ledger.title")}
        lead={t("admin.ledger.intro")}
        actions={
          <button
            type="button"
            className="btn-secondary"
            disabled={check.isPending}
            onClick={() => check.mutate()}
          >
            {t(check.isPending ? "admin.ledger.checking" : "admin.ledger.checkNow")}
          </button>
        }
      />
      {check.isError && (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(check.error))}
        </p>
      )}
      {ledger.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={4} />
      ) : ledger.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(ledger.error))}
        </p>
      ) : !latest ? (
        <EmptyState title={t("admin.ledger.never")} body={t("admin.ledger.neverBody")} />
      ) : (
        <>
          <Verdict check={latest} />
          {latest.problems.length > 0 && <Problems check={latest} />}
          <BothSides check={latest} />
          {ledger.data.earlier.length > 0 && <Earlier checks={ledger.data.earlier} />}
        </>
      )}
    </div>
  );
}

function Verdict({ check }: { check: LedgerCheck }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const fine = check.problem_orders === 0;
  const facts = [
    { label: "admin.ledger.at", value: formatDateTime(check.checked_at, lang) },
    { label: "admin.ledger.orders", value: formatNumber(check.orders, lang) },
    { label: "admin.ledger.bookings", value: formatNumber(check.postings, lang) },
  ];
  return (
    <section role="status" className="surface space-y-3 p-4 sm:p-5">
      <p
        className={`flex items-center gap-2.5 text-lg font-semibold ${fine ? "text-juniper-800" : "text-red-800"}`}
      >
        <Icon name={fine ? "check" : "flag"} className="size-6" />
        {fine ? t("admin.ledger.fine") : t("admin.ledger.wrong", { count: check.problem_orders })}
      </p>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-stone-600">{t(label)}</dt>
            <dd className="font-semibold text-stone-900">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Problems({ check }: { check: LedgerCheck }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="ledger-problems" className="surface overflow-hidden">
      <h2 id="ledger-problems" className="panel-title px-4 pt-4 pb-3 sm:px-5">
        {t("admin.ledger.problems")}
      </h2>
      <ul className="divide-y divide-stone-100 border-t border-stone-100">
        {check.problems.map((problem) => (
          <ProblemRow key={problem.order_id} problem={problem} />
        ))}
      </ul>
      {check.problem_orders > check.problems.length && (
        <p className="border-t border-stone-100 px-4 py-3 text-sm text-stone-600 sm:px-5">
          {t("admin.ledger.first", { count: check.problems.length })}
        </p>
      )}
    </section>
  );
}

function ProblemRow({ problem }: { problem: LedgerProblem }) {
  const { t } = useTranslation();
  return (
    <li className="space-y-1 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-3">
        <Link
          to={`/admin/orders?q=${encodeURIComponent(problem.number)}`}
          className="inline-flex min-h-11 items-center font-semibold text-brand-700 hover:underline"
        >
          {t("orders.number", { number: problem.number })}
        </Link>
        <OrderStatusBadge status={problem.status as OrderStatus} forStaff />
      </div>
      <ul className="space-y-0.5 text-[0.95rem] text-stone-700">
        {problem.codes.map((code) => (
          <li key={code}>{t([`admin.ledger.codes.${code}`, "admin.ledger.codes.other"])}</li>
        ))}
      </ul>
    </li>
  );
}

type Line = { label: string; paisa: number; held?: boolean };

/** What came in and where it is now. With double entry the two totals can only differ by a bug. */
function BothSides({ check: { came_in: cameIn, is_now: isNow } }: { check: LedgerCheck }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Side
        title="admin.ledger.cameIn"
        lines={[
          { label: "admin.ledger.buyers", paisa: cameIn.buyers_paisa },
          { label: "admin.ledger.promotion", paisa: cameIn.promotion_paisa },
        ]}
      />
      <Side
        title="admin.ledger.isNow"
        lines={[
          { label: "admin.ledger.held", paisa: isNow.held_paisa, held: true },
          { label: "admin.ledger.sellers", paisa: isNow.sellers_paisa },
          { label: "admin.ledger.commission", paisa: isNow.commission_paisa },
          // Divided in the same moment it is collected, so it only shows when something is wrong.
          ...(isNow.cod_paisa ? [{ label: "admin.ledger.cod", paisa: isNow.cod_paisa }] : []),
        ]}
      />
    </div>
  );
}

function Side({ title, lines }: { title: string; lines: Line[] }) {
  const { t, i18n } = useTranslation();
  const total = lines.reduce((sum, line) => sum + line.paisa, 0);
  return (
    <section aria-label={t(title)} className="surface flex flex-col p-4 sm:p-5">
      <h2 className="panel-title">{t(title)}</h2>
      <dl className="mt-2 flex flex-1 flex-col text-[0.95rem]">
        {lines.map(({ label, paisa, held }) => (
          <div key={label} className="flex justify-between gap-4 py-1.5">
            <dt className="text-stone-700">{t(label)}</dt>
            <dd className={`money ${held ? "text-brass-800" : "text-stone-900"}`}>
              {formatNpr(paisa, i18n.language)}
            </dd>
          </div>
        ))}
        <div className="mt-auto flex justify-between gap-4 border-t border-stone-200 pt-2.5 font-bold text-stone-900">
          <dt>{t("admin.ledger.total")}</dt>
          <dd className="money">{formatNpr(total, i18n.language)}</dd>
        </div>
      </dl>
    </section>
  );
}

function Earlier({
  checks,
}: {
  checks: { id: string; checked_at: string; problem_orders: number }[];
}) {
  const { t, i18n } = useTranslation();
  return (
    <section aria-labelledby="ledger-earlier" className="surface overflow-hidden">
      <h2 id="ledger-earlier" className="panel-title px-4 pt-4 pb-3 sm:px-5">
        {t("admin.ledger.earlier")}
      </h2>
      <ul className="divide-y divide-stone-100 border-t border-stone-100 text-[0.95rem]">
        {checks.map((check) => (
          <li
            key={check.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 sm:px-5"
          >
            <span className="text-stone-700">
              {formatDateTime(check.checked_at, i18n.language)}
            </span>
            <StatusChip tone={check.problem_orders ? "red" : "green"}>
              {check.problem_orders
                ? t("admin.ledger.bad", { count: check.problem_orders })
                : t("admin.ledger.ok")}
            </StatusChip>
          </li>
        ))}
      </ul>
    </section>
  );
}
