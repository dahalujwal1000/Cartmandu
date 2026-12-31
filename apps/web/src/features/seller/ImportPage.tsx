import { useId, useState, type ChangeEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, type ImportReport } from "../../api/client";
import { sizeName } from "../../lib/options";
import { useCurrentUser } from "../auth/api";
import { categoryName, useCategories } from "../catalog/api";
import { useDownloadListings, useImportCsv } from "./api";
import { sellerErrorKey } from "./errors";

const MAX_BYTES = 1_000_000;
const COLUMNS = [
  "sku",
  "price_npr",
  "stock",
  "delivery_fee_npr",
  "cod_available",
  "active",
  "name_en",
  "name_ne",
  "size",
  "category",
  "brand",
  "description",
  "mrp_npr",
] as const;
const REQUIRED = new Set(["sku", "price_npr", "stock"]);
const ACTIONS = ["create", "size", "add", "update", "unchanged"] as const;
const SECTION = "surface space-y-3 p-4 sm:p-5";

/** Download listings as CSV, then check and save an edited file: a dry run first, always. */
export function ImportPage() {
  const { t } = useTranslation();

  return (
    <div className="max-w-3xl space-y-5">
      <h1 className="page-title">{t("seller.import.title")}</h1>
      <Download />
      <Upload />
      <ColumnHelp />
    </div>
  );
}

function Download() {
  const { t } = useTranslation();
  const download = useDownloadListings();

  return (
    <section aria-labelledby="download" className={SECTION}>
      <h2 id="download" className="panel-title">
        {t("seller.import.downloadTitle")}
      </h2>
      <p className="text-pretty text-stone-700">{t("seller.import.downloadBody")}</p>
      <button
        type="button"
        disabled={download.isPending}
        onClick={() => download.mutate()}
        className="btn-secondary max-sm:w-full"
      >
        {download.isPending ? t("seller.import.downloading") : t("seller.import.download")}
      </button>
      {download.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(download.error))}
        </p>
      )}
    </section>
  );
}

function Upload() {
  const { t } = useTranslation();
  const id = useId();
  const { data: user } = useCurrentUser();
  const importCsv = useImportCsv();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [tooLarge, setTooLarge] = useState(false);
  const verified = user?.seller_profile?.verification_status === "verified";

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0] ?? null;
    event.target.value = ""; // choosing the same file again (after fixing it) checks it again
    importCsv.reset();
    setReport(null);
    setFile(next);
    setTooLarge(Boolean(next && next.size > MAX_BYTES));
    if (next && next.size <= MAX_BYTES) {
      importCsv.mutate({ file: next, apply: false }, { onSuccess: setReport });
    }
  }

  function save() {
    if (file) importCsv.mutate({ file, apply: true }, { onSuccess: setReport });
  }

  return (
    <section aria-labelledby="upload" className={SECTION}>
      <h2 id="upload" className="panel-title">
        {t("seller.import.uploadTitle")}
      </h2>
      <p className="text-pretty text-stone-700">{t("seller.import.uploadBody")}</p>
      <div className="space-y-1">
        <label htmlFor={id} className="block text-sm font-medium">
          {t("seller.import.chooseFile")}
        </label>
        <input
          id={id}
          type="file"
          accept=".csv,text/csv"
          aria-describedby={`${id}-hint`}
          onChange={choose}
          className="block w-full text-sm text-stone-700 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border file:border-stone-300 file:bg-white file:px-4 file:text-sm file:font-semibold file:text-stone-800 hover:file:border-stone-400"
        />
        <p id={`${id}-hint`} className="text-xs text-stone-500">
          {t("seller.import.fileHint")}
        </p>
      </div>
      <div aria-live="polite" className="space-y-3">
        {tooLarge && (
          <p role="alert" className="text-sm text-red-700">
            {t("seller.errors.fileTooLarge")}
          </p>
        )}
        {importCsv.isPending && !report && file && (
          <p className="text-stone-600">{t("seller.import.checking", { name: file.name })}</p>
        )}
        {importCsv.isError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {t(importErrorKey(importCsv.error))}
          </p>
        )}
        {report && file && (
          <Report
            report={report}
            name={file.name}
            saving={importCsv.isPending}
            canSave={verified}
            onSave={save}
          />
        )}
      </div>
    </section>
  );
}

/** Saving re-reads the shop; a row that went stale since the check stops the whole save. */
const STALE_CODES = new Set([
  "product_not_found",
  "offer_not_found",
  "sku_taken",
  "size_taken",
  "too_many_sizes",
  "category_not_found",
]);

function importErrorKey(error: unknown): string {
  if (error instanceof ApiError && STALE_CODES.has(error.problem.code))
    return "seller.import.stale";
  return sellerErrorKey(error);
}

function Report({
  report,
  name,
  saving,
  canSave,
  onSave,
}: {
  report: ImportReport;
  name: string;
  saving: boolean;
  canSave: boolean;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const changes = report.created + report.sizes + report.added + report.updated;
  const tally = {
    create: report.created,
    size: report.sizes,
    add: report.added,
    update: report.updated,
    unchanged: report.unchanged,
  };
  const counts = ACTIONS.filter((action) => tally[action] > 0)
    .map((action) => t(`seller.import.counts.${action}`, { count: tally[action] }))
    .join(" · ");

  if (report.problems.length > 0) {
    return (
      <div className="space-y-3 border-t border-stone-100 pt-4">
        <h3 className="panel-title">{t("seller.import.fixTitle")}</h3>
        <p className="text-stone-700">
          {t("seller.import.fixBody", { count: report.problems.length, name })}
        </p>
        <Table
          headings={[
            t("seller.import.table.line"),
            t("seller.import.table.column"),
            t("seller.import.table.problem"),
          ]}
          rows={report.problems.map((p) => [
            p.line === 0 ? t("seller.import.wholeFile") : String(p.line),
            p.column ?? "",
            t(`seller.import.codes.${p.code}`, {
              defaultValue: t("seller.import.codes.unknown"),
            }),
          ])}
        />
      </div>
    );
  }

  const changing = report.rows.filter((row) => row.action !== "unchanged");
  const ignored = report.rows.filter((row) => (row.ignored ?? []).length > 0);
  const ignoredNote = ignored.length > 0 && (
    <p className="rounded-lg bg-stone-100 px-3 py-2.5 text-sm text-pretty text-stone-800">
      {t("seller.import.ignoredNote", {
        lines: ignored
          .map((row) =>
            t("seller.import.ignoredLine", {
              line: row.line,
              columns: (row.ignored ?? []).join(", "),
            }),
          )
          .join("; "),
      })}
    </p>
  );
  if (report.applied) {
    return (
      <div className="space-y-3">
        <div
          role="status"
          className="space-y-1 rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800"
        >
          <h3 className="font-semibold">{t("seller.import.savedTitle")}</h3>
          <p>{t("seller.import.savedBody", { name })}</p>
          <p className="text-sm">{counts}</p>
        </div>
        {ignoredNote}
      </div>
    );
  }

  return (
    <div className="space-y-3 border-t border-stone-100 pt-4">
      <h3 className="panel-title">
        {changes === 0 ? t("seller.import.nothingTitle") : t("seller.import.readyTitle")}
      </h3>
      {ignoredNote}
      <p className="text-stone-700">{counts}</p>
      {changes === 0 ? (
        <p className="text-stone-700">{t("seller.import.nothingToSave", { name })}</p>
      ) : (
        <>
          <Table
            headings={[
              t("seller.import.table.line"),
              t("seller.import.table.sku"),
              t("seller.import.table.action"),
            ]}
            rows={changing.map((row) => [
              String(row.line),
              row.sku,
              [
                t(`seller.import.actions.${row.action}`, {
                  fields: row.fields.map((f) => t(`seller.import.fieldNames.${f}`)).join(", "),
                }),
                row.size && sizeName(row.size, t),
              ]
                .filter(Boolean)
                .join(" · "),
            ])}
          />
          <button
            type="button"
            disabled={saving || !canSave}
            onClick={onSave}
            className="btn-primary max-sm:w-full"
          >
            {saving ? t("seller.import.saving") : t("seller.import.save", { count: changes })}
          </button>
        </>
      )}
    </div>
  );
}

function Table({ headings, rows }: { headings: string[]; rows: string[][] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-stone-600">
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="py-2 pr-4 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((cells, i) => (
            <tr key={i}>
              {cells.map((cell, j) => (
                <td key={j} className={`py-2 pr-4 align-top ${j < 2 ? "whitespace-nowrap" : ""}`}>
                  {j === 1 && cell ? <code className="text-sm">{cell}</code> : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A disclosure heading with a chevron that turns when the section is open. */
function Summary({ children }: { children: ReactNode }) {
  return (
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 panel-title [&::-webkit-details-marker]:hidden">
      {children}
      <svg
        viewBox="0 0 20 20"
        className="h-5 w-5 shrink-0 text-stone-500 transition-transform duration-150 group-open:rotate-180"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m5 7.5 5 5 5-5" />
      </svg>
    </summary>
  );
}

function ColumnHelp() {
  const { t, i18n } = useTranslation();
  const categories = useCategories();

  return (
    <section className={SECTION}>
      <details className="group">
        <Summary>{t("seller.import.columnsTitle")}</Summary>
        <div className="space-y-4 pt-2">
          <p className="text-pretty text-stone-700">{t("seller.import.columnsIntro")}</p>
          <dl className="divide-y divide-stone-100 text-sm">
            {COLUMNS.map((column) => (
              <div key={column} className="grid gap-1 py-2.5 sm:grid-cols-[11rem_1fr] sm:gap-4">
                <dt className="flex flex-wrap items-center gap-2">
                  <code className="font-semibold text-stone-900">{column}</code>
                  {REQUIRED.has(column) && (
                    <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-800">
                      {t("seller.import.required")}
                    </span>
                  )}
                </dt>
                <dd className="text-stone-700">{t(`seller.import.columns.${column}`)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>
      <details className="group border-t border-stone-100 pt-1">
        <Summary>{t("seller.import.categoriesTitle")}</Summary>
        <ul className="grid gap-x-6 gap-y-1 pt-2 text-sm sm:grid-cols-2">
          {(categories.data ?? []).flatMap((parent) =>
            (parent.children?.length ? parent.children : [parent]).map((c) => (
              <li key={c.slug} className="flex flex-wrap gap-x-2 py-1">
                <code className="text-stone-900">{c.slug}</code>
                <span className="text-stone-600">{categoryName(c, i18n.language)}</span>
              </li>
            )),
          )}
        </ul>
      </details>
    </section>
  );
}
