import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import type { ChatMessage } from "../../api/client";
import { Icon } from "../../components/icons";
import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { useReportMessage, useSendMessage, useThread } from "./api";
import { subjectText } from "./MessagesPage";

const MAX = 1000;

/** One conversation. Polled while open; contact details are hidden by the server (N14). */
export function ThreadPage() {
  const { threadId = "" } = useParams();
  const { t } = useTranslation();
  const thread = useThread(threadId);
  const send = useSendMessage(threadId);
  const [text, setText] = useState("");
  const inputId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const count = thread.data?.messages.length ?? 0;

  // The newest message, without moving the page itself.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count]);

  if (thread.isPending) return <p aria-busy="true">{t("common.loading")}</p>;
  if (thread.isError) {
    return (
      <p role="alert" className="text-red-700">
        {t(cartErrorKey(thread.error))}
      </p>
    );
  }
  const { thread: info, messages } = thread.data;
  const subjectLink = info.order_id
    ? `/orders/${info.order_id}`
    : info.product_slug
      ? `/products/${info.product_slug}`
      : info.shop_slug
        ? `/shops/${info.shop_slug}`
        : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    send.mutate(body, {
      onSuccess: () => {
        setText("");
        input.current?.focus({ preventScroll: true });
      },
    });
  }

  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col gap-3">
      <div>
        <Link
          to="/messages"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline"
        >
          <Icon name="arrow" className="size-4 rotate-180" />
          {t("chat.back")}
        </Link>
        <h1 className="truncate text-xl leading-snug font-semibold sm:text-2xl">
          {info.other_name}
        </h1>
        <p className="truncate text-sm text-stone-600">
          {subjectLink ? (
            <Link to={subjectLink} className="underline">
              {subjectText(info, t)}
            </Link>
          ) : (
            subjectText(info, t)
          )}
        </p>
      </div>

      <div
        ref={log}
        role="log"
        aria-label={t("chat.conversation")}
        aria-live="polite"
        className="surface min-h-32 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 sm:p-4"
      >
        <p className="rounded-lg bg-brass-50 px-3.5 py-2.5 text-sm text-pretty text-brass-900">
          {t("chat.safety")}
        </p>
        {messages.length === 0 && <p className="text-stone-600">{t("chat.noMessages")}</p>}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
      </div>

      <form onSubmit={submit} className="space-y-1.5">
        {send.error && (
          <p role="alert" className="text-sm text-red-700">
            {t(cartErrorKey(send.error))}
          </p>
        )}
        <div className="flex items-end gap-2">
          <label htmlFor={inputId} className="sr-only">
            {t("chat.yourMessage")}
          </label>
          {/* Grows with the text where the browser can; elsewhere it stays two lines. */}
          <textarea
            ref={input}
            id={inputId}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("chat.yourMessage")}
            maxLength={MAX}
            rows={2}
            className="field max-h-36 min-w-0 flex-1 resize-none py-2.5 [field-sizing:content]"
          />
          <button
            type="submit"
            disabled={send.isPending || !text.trim()}
            className="btn-primary shrink-0 px-5"
          >
            {t("chat.send")}
          </button>
        </div>
        <p className="text-xs text-stone-600">{t("chat.hiddenNote")}</p>
      </form>
    </div>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const { t, i18n } = useTranslation();
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const report = useReportMessage();
  const reasonId = useId();
  const done = report.isSuccess || message.reported;

  return (
    <div className={`flex ${message.mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] space-y-1 rounded-2xl px-3.5 py-2.5 ${
          message.mine ? "bg-brand-700 text-white" : "bg-stone-100 text-stone-900"
        }`}
      >
        {message.removed ? (
          <p className="italic opacity-80">{t("chat.removed")}</p>
        ) : (
          <p className="whitespace-pre-wrap">{message.body}</p>
        )}
        {message.masked && !message.removed && (
          <p className="text-xs opacity-80">{t("chat.maskedNote")}</p>
        )}
        <p className="text-xs opacity-70">{formatDateTime(message.created_at, i18n.language)}</p>
        {!message.mine && !message.removed && (
          <div className="pt-1 text-xs">
            {done ? (
              <p>{t("chat.reported")}</p>
            ) : reporting ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (reason.trim().length >= 3)
                    report.mutate({ id: message.id, reason: reason.trim() });
                }}
                className="space-y-1.5"
              >
                <label htmlFor={reasonId} className="block font-medium">
                  {t("chat.reportReason")}
                </label>
                <input
                  id={reasonId}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  minLength={3}
                  maxLength={300}
                  required
                  className="field w-full text-sm"
                />
                <button
                  type="submit"
                  disabled={report.isPending}
                  className="btn-secondary min-h-10 px-3"
                >
                  {t("chat.sendReport")}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setReporting(true)}
                className="min-h-8 underline"
              >
                {t("chat.report")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
