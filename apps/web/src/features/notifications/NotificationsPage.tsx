import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { NotificationOut } from "../../api/client";
import { DayGroups } from "../../components/DayGroups";
import { Icon } from "../../components/icons";
import { SkeletonRows } from "../../components/Panel";
import { formatNpr } from "../../lib/money";
import { formatDay, formatTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { useMarkRead, useNotifications } from "./api";
import { lookOf } from "./kinds";

/** Order updates for buyers and sellers, newest first (R22, ADR 0016). */
export function NotificationsPage() {
  const { t } = useTranslation();
  const list = useNotifications();
  const markRead = useMarkRead();
  const pages = list.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const unread = pages[0]?.unread ?? 0;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">
            {t("notifications.title")}
          </h1>
          <p className="text-pretty text-stone-700">{t("notifications.intro")}</p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            disabled={markRead.isPending}
            onClick={() => markRead.mutate(null)}
            className="btn-secondary max-sm:w-full"
          >
            {t("notifications.markAll")}
          </button>
        )}
      </div>

      {list.isPending ? (
        <SkeletonRows rows={6} label={t("common.loading")} />
      ) : list.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(list.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("notifications.empty")}</p>
      ) : (
        <DayGroups items={items} at={(item) => item.created_at} bs>
          {(item) => <Item key={item.id} item={item} onOpen={(id) => markRead.mutate(id)} />}
        </DayGroups>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("notifications.more")}
        </button>
      )}
    </div>
  );
}

function target(item: NotificationOut): string | null {
  if (item.kind === "seller.new_question") return "/seller/questions";
  if (item.kind === "seller.return_requested" || item.kind === "seller.order_disputed")
    return "/seller/returns";
  if (item.kind === "buyer.complaint_answered") return "/complaints";
  if (item.kind === "buyer.question_answered") return `/products/${item.product_slug}#questions`;
  if (item.product_slug) return `/products/${item.product_slug}`;
  if (!item.order_id) return null;
  return item.audience === "seller"
    ? `/seller/orders?view=all&q=${item.order_number ?? ""}`
    : `/orders/${item.order_id}`;
}

function Item({ item, onOpen }: { item: NotificationOut; onOpen: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const to = target(item);
  const text = t(`notifications.kinds.${item.kind}`, {
    number: item.order_number ?? "",
    name: item.product_name ?? "",
    price: item.price_paisa != null ? formatNpr(item.price_paisa, i18n.language) : "",
    date: item.ship_by ? formatDay(item.ship_by, i18n.language) : "",
    defaultValue: t("notifications.fallback", { number: item.order_number ?? "" }),
  });
  const { icon, tone } = lookOf(item.kind);

  const body = (
    <>
      <span
        className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg ring-1 ring-inset ${tone}`}
      >
        <Icon name={icon} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1 space-y-0.5">
        <span
          className={`block text-pretty ${item.read ? "text-stone-700" : "font-semibold text-stone-900"}`}
        >
          {!item.read && <span className="sr-only">{t("notifications.unread")} </span>}
          {text}
        </span>
        <span className="block text-sm text-stone-600">
          {formatTime(item.created_at, i18n.language)}
        </span>
      </span>
      {!item.read && (
        <span aria-hidden="true" className="mt-2 size-2.5 shrink-0 rounded-full bg-brand-700" />
      )}
    </>
  );

  return (
    <li>
      {to ? (
        <button
          type="button"
          onClick={() => {
            if (!item.read) onOpen(item.id);
            navigate(to);
          }}
          className="flex min-h-11 w-full items-start gap-3 p-4 text-left hover:bg-stone-50 focus-visible:-outline-offset-2 sm:px-5"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-start gap-3 p-4 sm:px-5">{body}</div>
      )}
    </li>
  );
}
