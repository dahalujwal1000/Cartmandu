import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { Drawer } from "../../components/Drawer";
import { FormField } from "../../components/FormField";
import { Icon } from "../../components/icons";
import { numberLocale } from "../../lib/money";
import { inCentimetres, sizeFor, type SizeChart as Chart, type SizeRow } from "./sizeChart";

type Props = { chart: Chart; onChoose: (variantId: string) => void };

/** "Size guide" beside the choice: how to measure, which size that is, and all sizes in cm. */
export function SizeGuide({ chart, onChoose }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  function handleChoose(variantId: string) {
    onChoose(variantId);
    setOpen(false);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="absolute -top-3.5 right-0 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-800 underline underline-offset-4 hover:text-brand-600"
      >
        <Icon name="ruler" className="size-4" />
        {t("sizeGuide.title")}
      </button>
      {createPortal(
        <Drawer centered open={open} title={t("sizeGuide.title")} close={() => setOpen(false)}>
          <Contents chart={chart} onChoose={handleChoose} />
        </Drawer>,
        document.body,
      )}
    </>
  );
}

function Contents({ chart, onChoose }: Props) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const { measure } = chart;
  const measured = inCentimetres(chart, text);
  const found = measured && sizeFor(chart, measured.cm);
  return (
    <div className="space-y-5 p-5">
      <p className="text-sm leading-relaxed text-pretty text-stone-700">
        {t(`sizeGuide.how.${measure}`)}
      </p>
      <div className="space-y-3">
        <FormField
          label={t(`sizeGuide.your.${measure}`)}
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div role="status" className="min-h-14 space-y-2">
          {found && <Answer found={found} onChoose={onChoose} />}
          {measured?.inches && (
            <p className="text-sm text-stone-600">
              {t("sizeGuide.inches", { inches: measured.inches, cm: measured.cm })}
            </p>
          )}
        </div>
      </div>
      <Table chart={chart} found={typeof found === "object" ? found : null} />
      <p className="text-sm text-pretty text-stone-600">{t("sizeGuide.note")}</p>
    </div>
  );
}

function Answer({
  found,
  onChoose,
}: {
  found: SizeRow | "smaller" | "larger";
  onChoose: Props["onChoose"];
}) {
  const { t } = useTranslation();
  if (typeof found === "string") {
    return <p className="font-medium text-stone-900">{t(`sizeGuide.none.${found}`)}</p>;
  }
  const { size, soldOut, variantId } = found;
  if (soldOut)
    return <p className="font-medium text-stone-900">{t("sizeGuide.soldOut", { size })}</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-lg font-semibold text-stone-900">{t("sizeGuide.take", { size })}</p>
      <button type="button" className="btn-primary" onClick={() => onChoose(variantId)}>
        {t("sizeGuide.choose", { size })}
      </button>
    </div>
  );
}

function Table({ chart, found }: { chart: Chart; found: SizeRow | null }) {
  const { t, i18n } = useTranslation();
  const { measure, rows } = chart;
  const locale = numberLocale(i18n.language);
  const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const tenths = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  const range = (row: SizeRow, unit = 1) =>
    `${whole.format(row.from / unit)}–${whole.format(row.to / unit)}`;
  // Adults' shoes also say the UK size, clothes the inches on a tape. Jeans are in inches already.
  const uk = rows.some((row) => row.uk !== undefined) ? "uk" : null;
  const second = measure === "foot" ? uk : measure === "waist" ? null : "inches";
  return (
    <table className="w-full text-sm tabular-nums [&_td]:pr-4 [&_th]:pr-4">
      <caption className="sr-only">{t("sizeGuide.title")}</caption>
      <thead>
        <tr className="border-b border-stone-300 text-left text-sm text-stone-600">
          <th scope="col" className="py-2 pl-3 font-medium">
            {t(
              measure === "foot"
                ? "options.sizeEu"
                : measure === "waist"
                  ? "options.sizeWaist"
                  : "options.size",
            )}
          </th>
          {second === "uk" && (
            <th scope="col" className="py-2 font-medium">
              {t("sizeGuide.uk")}
            </th>
          )}
          <th scope="col" className="py-2 font-medium">
            {t(`sizeGuide.column.${measure}`)}
          </th>
          {second === "inches" && (
            <th scope="col" className="py-2 font-medium">
              {t("sizeGuide.inInches")}
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.variantId}
            className={`border-b border-stone-200 ${row === found ? "bg-brand-50 font-semibold text-brand-900" : "text-stone-800"}`}
          >
            <th scope="row" className="py-2.5 pl-3 text-left font-semibold">
              {row.label}
            </th>
            {second === "uk" && <td>{row.uk}</td>}
            <td>{measure === "foot" ? tenths.format(row.to) : range(row)}</td>
            {second === "inches" && <td>{range(row, 2.54)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
