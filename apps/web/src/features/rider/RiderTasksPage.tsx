import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { RiderTask } from "../../api/client";
import { formatNpr, formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { useRiderTasks } from "./api";

export function RiderTasksPage() {
  const { t } = useTranslation();
  const tasks = useRiderTasks();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("rider.title")}</h1>
      {tasks.isPending ? (
        <div aria-busy="true" className="space-y-3">
          <div className="h-28 animate-pulse rounded-lg bg-stone-200" />
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : tasks.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(tasks.error))}
        </p>
      ) : tasks.data.items.length === 0 ? (
        <p className="py-8 text-center text-stone-600">{t("rider.empty")}</p>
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
    <li className="relative space-y-2 rounded-lg border border-stone-200 bg-white p-4 focus-within:ring-2 focus-within:ring-brand-600 hover:border-stone-300">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">
          <Link
            to={`/rider/tasks/${task.id}`}
            className="after:absolute after:inset-0 focus:outline-none"
          >
            {a.tole}, {a.municipality}
          </Link>
        </h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            task.status === "arrived" ? "bg-amber-50 text-amber-900" : "bg-brand-50 text-brand-800"
          }`}
        >
          {t(`rider.status.${task.status}`)}
        </span>
      </div>
      {a.landmark && (
        <p className="text-sm text-stone-700">{t("address.near", { landmark: a.landmark })}</p>
      )}
      <p className="text-sm text-stone-600">
        {t("orders.number", { number: task.order_number })} · {t("orders.items", { count })}
        {task.attempt_no > 1 && (
          <> · {t("rider.attempt", { n: formatNumber(task.attempt_no, lang) })}</>
        )}
      </p>
      <p className="font-semibold">
        {task.cod_to_collect_paisa > 0 ? (
          <span className="money">
            {t("rider.collect", { amount: formatNpr(task.cod_to_collect_paisa, lang) })}
          </span>
        ) : (
          <span className="text-emerald-800">{t("rider.prepaid")}</span>
        )}
      </p>
    </li>
  );
}
