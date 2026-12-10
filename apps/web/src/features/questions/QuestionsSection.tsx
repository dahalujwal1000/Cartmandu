import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";

import { formatDateTime } from "../../lib/dates";
import { useCurrentUser } from "../auth/api";
import { SignInLink } from "../auth/login/LoginDialog";
import { cartErrorKey } from "../cart/errors";
import { useAnswer, useAsk, useHide, useQuestions } from "./api";

type Question = NonNullable<
  ReturnType<typeof useQuestions>["data"]
>["pages"][number]["items"][number];

/** Questions and answers on the product page (M7). */
export function QuestionsSection({ slug, sellerIds }: { slug: string; sellerIds: string[] }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const me = useCurrentUser().data;
  const questions = useQuestions(slug);
  const ask = useAsk(slug);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);

  const canAsk = me?.role === "buyer" && !me.is_guest;
  const canAnswer = me?.role === "admin" || (me?.role === "seller" && sellerIds.includes(me.id));
  const items = questions.data?.pages.flatMap((p) => p.items) ?? [];

  function onAsk(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 5) return;
    ask.mutate(text.trim(), {
      onSuccess: () => {
        setText("");
        setSent(true);
      },
    });
  }

  return (
    <section
      id="questions"
      aria-labelledby="questions-heading"
      className="scroll-mt-6 space-y-5 border-t border-stone-200 pt-8"
    >
      <h2
        id="questions-heading"
        className="text-[1.6rem] leading-tight font-semibold text-stone-900"
      >
        {t("questions.title")}
      </h2>

      {canAsk ? (
        <form onSubmit={onAsk} className="max-w-2xl space-y-2">
          <label className="block space-y-1">
            <span className="text-sm font-medium">{t("questions.askLabel")}</span>
            <textarea
              value={text}
              minLength={5}
              maxLength={500}
              rows={2}
              onChange={(e) => {
                setText(e.target.value);
                setSent(false);
              }}
              className="field"
            />
          </label>
          <p className="text-sm text-stone-600">{t("questions.askHint")}</p>
          {ask.isError && (
            <p role="alert" className="text-sm text-red-700">
              {(ask.error as { problem?: { code?: string } }).problem?.code === "rate_limited"
                ? t("questions.tooMany")
                : t(cartErrorKey(ask.error))}
            </p>
          )}
          <p aria-live="polite" className="text-sm text-juniper-700">
            {sent && t("questions.sent")}
          </p>
          <button type="submit" disabled={ask.isPending} className="btn-primary">
            {t("questions.ask")}
          </button>
        </form>
      ) : !me || me.is_guest ? (
        <p className="text-stone-700">
          <SignInLink from={`${pathname}#questions`} className="underline">
            {t("questions.signIn")}
          </SignInLink>
        </p>
      ) : null}

      {questions.isPending ? (
        <div aria-busy="true" className="h-20 animate-pulse rounded-xl bg-stone-100">
          <span className="sr-only">{t("common.loading")}</span>
        </div>
      ) : questions.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(questions.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="text-stone-600">{t("questions.none")}</p>
      ) : (
        <ul className="max-w-3xl divide-y divide-stone-200">
          {items.map((q) => (
            <QuestionItem
              key={q.id}
              slug={slug}
              question={q}
              canAnswer={canAnswer}
              isAdmin={me?.role === "admin"}
            />
          ))}
        </ul>
      )}
      {questions.hasNextPage && (
        <button
          type="button"
          onClick={() => void questions.fetchNextPage()}
          disabled={questions.isFetchingNextPage}
          className="btn-secondary"
        >
          {t("questions.more")}
        </button>
      )}
    </section>
  );
}

function QuestionItem({
  slug,
  question,
  canAnswer,
  isAdmin,
}: {
  slug: string;
  question: Question;
  canAnswer: boolean;
  isAdmin: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const answer = useAnswer(slug);
  const hide = useHide(slug);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  function onAnswer(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2) return;
    answer.mutate(
      { questionId: question.id, body: text.trim() },
      {
        onSuccess: () => {
          setText("");
          setOpen(false);
        },
      },
    );
  }

  function onHide(kind: "question" | "answer", id: string) {
    const reason = window.prompt(t("questions.hideReason"));
    if (reason && reason.trim().length >= 3) hide.mutate({ kind, id, reason: reason.trim() });
  }

  return (
    <li className="space-y-2 py-4">
      <p className="font-medium text-pretty text-stone-900">
        <span className="text-stone-500">{t("questions.q")} </span>
        {question.body}
      </p>
      <p className="text-sm text-stone-600">
        {t("questions.askedBy", {
          name: question.asker_name,
          date: formatDateTime(question.created_at, lang),
        })}
        {isAdmin && (
          <button
            type="button"
            onClick={() => onHide("question", question.id)}
            className="ml-3 underline"
          >
            {t("questions.hide")}
          </button>
        )}
      </p>
      {question.answers.map((a) => (
        <div key={a.id} className="ml-3 space-y-0.5 border-l-2 border-brass-300 pl-3">
          <p className="text-pretty whitespace-pre-line text-stone-800">{a.body}</p>
          <p className="text-sm text-stone-600">
            {t("questions.answeredBy", { name: a.author_name })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => onHide("answer", a.id)}
                className="ml-3 underline"
              >
                {t("questions.hide")}
              </button>
            )}
          </p>
        </div>
      ))}
      {question.answers.length === 0 && (
        <p className="ml-3 text-sm text-stone-500">{t("questions.noAnswer")}</p>
      )}
      {canAnswer &&
        (open ? (
          <form onSubmit={onAnswer} className="ml-3 max-w-2xl space-y-2">
            <label className="block space-y-1 text-sm">
              <span>{t("questions.answerLabel")}</span>
              <textarea
                value={text}
                maxLength={1000}
                rows={2}
                onChange={(e) => setText(e.target.value)}
                className="field"
              />
            </label>
            {answer.isError && (
              <p role="alert" className="text-sm text-red-700">
                {(answer.error as { problem?: { code?: string } }).problem?.code ===
                "already_answered"
                  ? t("questions.alreadyAnswered")
                  : t(cartErrorKey(answer.error))}
              </p>
            )}
            <div className="flex gap-2">
              <button type="submit" disabled={answer.isPending} className="btn-primary">
                {t("questions.postAnswer")}
              </button>
              <button type="button" onClick={() => setOpen(false)} className="btn-secondary">
                {t("common.cancel")}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="ml-3 text-sm underline">
            {t("questions.answer")}
          </button>
        ))}
    </li>
  );
}
