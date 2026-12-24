import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { RiderTask } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { useRiderTasks } from "./api";
import { RiderCashCard } from "./RiderCashCard";

export function RiderTasksPage() {
  const { t } = useTranslation();
  const tasks = useRiderTasks();

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-3xl leading-tight font-semibold">{t("rider.title")}</h1>
      <RiderCashCard />
      {tasks.isPending ? (
        <div aria-busy="true" className="space-y-3">
          <div className="h-32 animate-pulse rounded-xl bg-stone-200" />
          <div className="h-32 animate-pulse rounded-xl bg-stone-200" />
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : tasks.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(tasks.error))}
        </p>
      ) : tasks.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-pretty text-stone-600">
          {t("rider.empty")}
        </p>
      ) : (
        <ul className="space-y-3">
          {tasks.data.items.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskCard({ task }: { task: RiderTask }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const a = task.address;
  const count = task.items.reduce((n, item) => n + item.quantity, 0);

  return (
    <li className="surface relative space-y-2 p-4 transition-colors focus-within:ring-2 focus-within:ring-brand-600 hover:border-stone-300 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-sans text-lg font-semibold tracking-normal">
          <Link
            to={`/rider/tasks/${task.id}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {[a.tole, a.municipality].filter(Boolean).join(", ")}
          </Link>
        </h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            // Navy for in progress; gold stays with money (DESIGN.md).
            task.status === "arrived" ? "bg-brand-100 text-brand-900" : "bg-brand-50 text-brand-800"
          }`}
        >
          {t(`rider.status.${task.status}`)}
        </span>
      </div>
      {a.pickup_point ? (
        <p className="font-medium text-brass-900">
          {t("rider.toPoint", { name: a.pickup_point.name })}
        </p>
      ) : (
        a.landmark && (
          <p className="text-stone-700">{t("address.near", { landmark: a.landmark })}</p>
        )
      )}
      <p className="text-sm text-stone-600">
        {t("orders.number", { number: task.order_number })} · {t("orders.items", { count })}
        {task.attempt_no > 1 && (
          <> · {t("rider.attempt", { n: formatNumber(task.attempt_no, lang) })}</>
        )}
      </p>
      <p className="border-t border-stone-100 pt-2 font-display text-lg font-semibold">
        {task.problem ? (
          <span className="text-amber-900">{t("rider.takeBack")}</span>
        ) : task.cod_to_collect_paisa > 0 ? (
          <span className="money text-brass-800">
            {t("rider.collect", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}
          </span>
        ) : (
          <span className="text-juniper-700">{t("rider.prepaid")}</span>
        )}
      </p>
      <span
        aria-hidden="true"
        className="btn-primary flex min-h-12 w-full items-center justify-center"
      >
        {t("shopUI.open")}
      </span>
    </li>
  );
}
