import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard } from "../../api/client";
import { HowItCounts, RecordLine, RecordReasons } from "../shops/ShopRecord";

/** What buyers read about this shop, or how far it is until they do (ADR 0043). */
export function MyRecord({ dashboard, slug }: { dashboard: SellerDashboard; slug?: string }) {
  const { t } = useTranslation();
  const { record, record_from: from } = dashboard;
  const shown = record.orders >= from;
  return (
    <section aria-labelledby="my-record" className="surface space-y-2 p-4 sm:p-5">
      <h2 id="my-record" className="panel-title">
        {t("seller.record.title")}
      </h2>
      {shown && (
        <p className="text-[1.0625rem] text-stone-900">
          <RecordLine record={record} className="font-semibold" />
        </p>
      )}
      <RecordReasons record={record} />
      <p className="text-sm text-pretty text-stone-600">
        {shown
          ? t("seller.record.shown")
          : t("seller.record.notYet", { count: from, done: record.orders })}
      </p>
      {slug && (
        <Link
          to={`/shops/${slug}`}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 underline"
        >
          {t("seller.record.open")}
        </Link>
      )}
      <HowItCounts />
    </section>
  );
}
