import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import type { NotificationOut } from "../../api/client";
import { formatNpr } from "../../lib/money";
import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { useMarkRead, useNotifications } from "./api";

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
          <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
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
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : list.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(list.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("notifications.empty")}</p>
      ) : (
        <ul className="surface divide-y divide-stone-100">
          {items.map((item) => (
            <Item key={item.id} item={item} onOpen={(id) => markRead.mutate(id)} />
          ))}
        </ul>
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
  if (item.kind === "buyer.question_answered") return `/products/${item.product_slug}#questions`;
  if (item.product_slug) return `/products/${item.product_slug}`;
  if (!item.order_id) return null;
  return item.audience === "seller" ? "/seller/orders" : `/orders/${item.order_id}`;
}

function Item({ item, onOpen }: { item: NotificationOut; onOpen: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const to = target(item);
  const text = t(`notifications.kinds.${item.kind}`, {
    number: item.order_number ?? "",
    name: item.product_name ?? "",
    price: item.price_paisa != null ? formatNpr(item.price_paisa, i18n.language) : "",
    defaultValue: t("notifications.fallback", { number: item.order_number ?? "" }),
  });
  const time = formatDateTime(item.created_at, i18n.language, { bs: true });

  const body = (
    <>
      <span
        aria-hidden="true"
        className={`mt-2 h-2.5 w-2.5 shrink-0 rounded-full ${item.read ? "bg-transparent" : "bg-brand-700"}`}
      />
      <span className="min-w-0 space-y-0.5">
        <span
          className={`block text-pretty ${item.read ? "text-stone-700" : "font-semibold text-stone-900"}`}
        >
          {!item.read && <span className="sr-only">{t("notifications.unread")} </span>}
          {text}
        </span>
        <span className="block text-sm text-stone-600">{time}</span>
      </span>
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
          className="flex min-h-11 w-full items-start gap-3 p-4 text-left hover:bg-stone-50 sm:px-5"
        >
          {body}
        </button>
      ) : (
        <div className="flex items-start gap-3 p-4 sm:px-5">{body}</div>
      )}
    </li>
  );
}
