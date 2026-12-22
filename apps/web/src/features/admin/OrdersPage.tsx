import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import type { CaseOrder, OrderStatus } from "../../api/client";
import { Icon } from "../../components/icons";
import { EmptyState, PageHeader, SkeletonRows } from "../../components/Panel";
import { formatDateTime } from "../../lib/dates";
import { formatNpr } from "../../lib/money";
import { OrderStatusBadge } from "../orders/OrderStatusBadge";
import { useAdminOrders } from "./api";
import { CaseFacts } from "./CaseFacts";
import { adminErrorKey } from "./errors";

/** Look up any order when someone calls. Read only: decisions stay in their own queues. */
export function OrdersPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  useEffect(() => setDraft(q), [q]);
  const orders = useAdminOrders(q);
  const items = orders.data?.pages.flatMap((page) => page.items) ?? [];
  const total = orders.data?.pages[0]?.total ?? 0;

  return (
    <div className="space-y-5">
      <PageHeader title={t("admin.orders.title")} lead={t("admin.orders.intro")} />
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setParams(draft.trim() ? { q: draft.trim() } : {});
        }}
        className="flex items-end gap-2"
      >
        <label className="min-w-0 flex-1 space-y-1 text-sm font-medium text-stone-900 sm:max-w-md">
          <span className="block">{t("admin.orders.search")}</span>
          <input
            type="search"
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
            className="field w-full font-normal"
          />
        </label>
        <button type="submit" className="btn-secondary">
          {t("admin.users.find")}
        </button>
      </form>
      {orders.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={4} />
      ) : orders.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(orders.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState title={t("admin.orders.none")} />
      ) : (
        <>
          <p role="status" className="text-sm text-stone-600">
            {t("admin.orders.count", { count: total })}
          </p>
          <ul className="surface divide-y divide-stone-100 overflow-hidden">
            {items.map((order) => (
              <OrderRow key={order.id} order={order} open={total === 1} />
            ))}
          </ul>
        </>
      )}
      {orders.hasNextPage && (
        <button
          type="button"
          disabled={orders.isFetchingNextPage}
          onClick={() => void orders.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

/** Who and how much at a glance; everything else opens below. A single match opens by itself. */
function OrderRow({ order, open }: { order: CaseOrder; open: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <li>
      <details open={open} className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-stone-50 focus-visible:-outline-offset-2 sm:px-5 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="font-sans text-base font-semibold tracking-normal text-stone-900">
                {t("orders.number", { number: order.number })}
              </h2>
              <OrderStatusBadge status={order.status as OrderStatus} forStaff />
            </div>
            <p className="text-sm text-stone-600">
              {order.seller_name} · {order.buyer_name} · {formatDateTime(order.placed_at, lang)}
            </p>
          </div>
          <span className="money font-bold text-stone-900">
            {formatNpr(order.total_paisa, lang)}
          </span>
          <Icon
            name="chevron"
            className="size-4 shrink-0 rotate-90 text-stone-500 group-open:-rotate-90"
          />
        </summary>
        <div className="px-4 pt-1 pb-4 sm:px-5">
          <CaseFacts order={order} untitled />
        </div>
      </details>
    </li>
  );
}
