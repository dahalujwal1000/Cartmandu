import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { ChatThread } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { formatNumber } from "../../lib/money";
import { cartErrorKey } from "../cart/errors";
import { useThreads } from "./api";

/** Conversations between buyers and sellers, newest first (Nepal roadmap N14). */
export function MessagesPage() {
  const { t } = useTranslation();
  const threads = useThreads();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("chat.title")}
        </h1>
        <p className="text-pretty text-stone-700">{t("chat.intro")}</p>
      </div>
      {threads.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : threads.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(threads.error))}
        </p>
      ) : threads.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("chat.empty")}</p>
      ) : (
        <ul className="surface divide-y divide-stone-100">
          {threads.data.items.map((thread) => (
            <Row key={thread.id} thread={thread} />
          ))}
        </ul>
      )}
    </div>
  );
}

export function subjectText(thread: ChatThread, t: TFunction): string {
  if (thread.order_number) return t("chat.aboutOrder", { number: thread.order_number });
  if (thread.product_name) return t("chat.aboutProduct", { name: thread.product_name });
  return t("chat.aboutShop");
}

function Row({ thread }: { thread: ChatThread }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <li>
      <Link
        to={`/messages/${thread.id}`}
        className="flex min-h-16 items-start justify-between gap-3 p-4 hover:bg-stone-50"
      >
        <span className="min-w-0 space-y-0.5">
          <span className="block font-semibold text-stone-900">{thread.other_name}</span>
          <span className="block text-sm text-stone-600">{subjectText(thread, t)}</span>
          {thread.last_message && (
            <span className="block truncate text-sm text-stone-700">{thread.last_message}</span>
          )}
        </span>
        <span className="shrink-0 space-y-1 text-right text-xs text-stone-600">
          {thread.last_message_at && (
            <span className="block">{formatDateTime(thread.last_message_at, lang)}</span>
          )}
          {thread.unread > 0 && (
            <span className="inline-block rounded-full bg-brand-700 px-2 py-0.5 font-semibold text-white">
              {t("chat.unread", { count: formatNumber(thread.unread, lang) })}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}
