import { useTranslation } from "react-i18next";
import { formatNumber } from "../../lib/money";
import { Icon } from "../../components/icons";
import { type ReactNode } from "react";

function cell(value: string) {
  // Keep names and phone numbers literal when opened in a spreadsheet.
  const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function Records({
  file,
  columns,
  rows,
  total,
  children,
}: {
  file: string;
  columns: string[];
  rows: string[][];
  total: number;
  children: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  function download() {
    const csv = [columns, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    link.download = file + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <div className="surface @container overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-1 border-b border-stone-200 px-4 py-1 text-sm">
        <span className="text-stone-600">
          {t("admin.ui.loaded", {
            n: formatNumber(rows.length, i18n.language),
            total: formatNumber(total, i18n.language),
          })}
        </span>
        <button
          type="button"
          className="btn-ghost px-2 text-sm"
          onClick={download}
          disabled={!rows.length}
        >
          {t("admin.ui.export")} ({formatNumber(rows.length, i18n.language)})
        </button>
      </div>
      <div
        aria-hidden="true"
        className="hidden bg-stone-50 px-4 py-2 text-sm font-semibold text-stone-600 @min-[43rem]:grid @min-[43rem]:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1.25rem] gap-3"
      >
        {columns.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>
      <ul className="divide-y divide-stone-100">{children}</ul>
    </div>
  );
}

export function RecordButton({
  name,
  subtitle,
  open,
  children,
}: {
  name: string;
  subtitle: string;
  open: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={open}
      className="grid w-full grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-3 gap-y-1 px-4 py-3 text-left text-sm hover:bg-stone-50 focus-visible:outline-offset-[-3px] @min-[43rem]:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1.25rem]"
    >
      <span className="min-w-0 @max-[43rem]:col-span-2">
        <span className="block truncate text-base font-semibold">{name}</span>
        <span className="block truncate text-stone-600">{subtitle}</span>
      </span>
      {children}
      <Icon
        name="chevron"
        className="size-4 text-stone-500 @max-[43rem]:col-start-3 @max-[43rem]:row-start-1"
      />
    </button>
  );
}
