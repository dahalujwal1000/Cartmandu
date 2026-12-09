import { useTranslation } from "react-i18next";

import type { ModelMetrics } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatMetric } from "../../lib/money";
import { useModels } from "./api";
import { adminErrorKey } from "./errors";

/** The metrics each model is judged by, and whether lower is better (AGENTS.md 9.2). */
type Row = { key: string; lower?: boolean };
const SHOWN: Record<string, Row[]> = {
  recommender: [{ key: "precision" }, { key: "recall" }, { key: "ndcg" }],
  cod_risk: [
    { key: "roc_auc" },
    { key: "pr_auc" },
    { key: "flag_recall" },
    { key: "flag_precision" },
  ],
  review_fraud: [{ key: "precision" }, { key: "recall" }, { key: "f1" }, { key: "pr_auc" }],
  forecast: [
    { key: "mae", lower: true },
    { key: "rmse", lower: true },
  ],
};
const ORDER = ["recommender", "cod_risk", "review_fraud", "forecast"];

/** The ML models in use, each against its baseline on the same test split. */
export function ModelsPage() {
  const { t } = useTranslation();
  const models = useModels();
  const items = [...(models.data?.models ?? [])].sort(
    (a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name),
  );

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.models.title")}
      </h1>
      <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.models.intro")}</p>
      {models.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : models.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(models.error))}
        </p>
      ) : !models.data.available ? (
        <p role="status" className="surface px-6 py-10 text-center text-pretty text-stone-700">
          {t("admin.models.unavailable")}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.models.none")}</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {items.map((model) => (
            <ModelCard key={model.name} model={model} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ModelCard({ model }: { model: ModelMetrics }) {
  const { t, i18n } = useTranslation();
  const rows = (SHOWN[model.name] ?? Object.keys(model.test).map((key): Row => ({ key }))).filter(
    (row) => model.test[row.key] !== undefined,
  );
  const fmt = (v: number) => formatMetric(v, i18n.language);

  return (
    <li className="surface space-y-3 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold">
          {t(`admin.models.names.${model.name}`, { defaultValue: model.name })}
        </h2>
        <p className="text-sm text-stone-600">
          <span className="font-mono">{model.version}</span> ·{" "}
          {t("admin.models.trained", { at: formatDateTime(model.trained_at, i18n.language) })}
        </p>
      </div>
      <table className="w-full text-[0.95rem]">
        <caption className="sr-only">
          {t("admin.models.tableCaption", {
            name: t(`admin.models.names.${model.name}`, { defaultValue: model.name }),
          })}
        </caption>
        <thead>
          <tr className="border-b border-stone-200 text-left text-sm text-stone-600">
            <th scope="col" className="py-1.5 font-medium">
              {t("admin.models.metric")}
            </th>
            <th scope="col" className="py-1.5 pl-4 text-right font-medium">
              {t("admin.models.model")}
            </th>
            <th scope="col" className="py-1.5 pl-4 text-right font-medium">
              {t(`admin.models.baselines.${model.name}`, {
                defaultValue: t("admin.models.baseline"),
              })}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, lower }) => {
            const ours = model.test[key]!;
            const base = model.baseline_test[key];
            const better = base !== undefined && (lower ? ours < base : ours > base);
            return (
              <tr key={key} className="border-b border-stone-100 last:border-0">
                <th scope="row" className="py-1.5 text-left font-normal">
                  {t(`admin.models.metrics.${key}`, { defaultValue: key })}
                  {lower && (
                    <span className="text-sm text-stone-500"> {t("admin.models.lower")}</span>
                  )}
                </th>
                <td
                  className={`money py-1.5 pl-4 text-right ${better ? "font-semibold text-stone-900" : ""}`}
                >
                  {fmt(ours)}
                  {better && <span className="sr-only"> {t("admin.models.better")}</span>}
                </td>
                <td className="money py-1.5 pl-4 text-right text-stone-600">
                  {base !== undefined ? fmt(base) : "–"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {model.label && (
        <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-pretty text-stone-700">
          {t("admin.models.synthetic")}
        </p>
      )}
    </li>
  );
}
