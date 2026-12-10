import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { useAnswer, useSellerQuestions } from "../questions/api";

type Item = NonNullable<ReturnType<typeof useSellerQuestions>["data"]>["items"][number];

/** Questions about what this seller has on sale, unanswered first (M7). */
export function SellerQuestionsPage() {
  const { t } = useTranslation();
  const questions = useSellerQuestions();
  return (
    <div className="max-w-3xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("seller.questions.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("seller.questions.intro")}</p>
      </div>
      {questions.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : questions.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(questions.error))}
        </p>
      ) : questions.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">
          {t("seller.questions.none")}
        </p>
      ) : (
        <ul className="space-y-3">
          {questions.data.items.map((q) => (
            <Row key={q.id} item={q} />
          ))}
        </ul>
      )}
    </div>
  );
}

function Row({ item }: { item: Item }) {
  const { t, i18n } = useTranslation();
  const answer = useAnswer(item.product_slug);
  const [text, setText] = useState("");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2) return;
    answer.mutate({ questionId: item.id, body: text.trim() }, { onSuccess: () => setText("") });
  }

  return (
    <li className="surface space-y-2 p-4 sm:p-5">
      <p className="text-sm text-stone-600">
        <Link
          to={`/products/${item.product_slug}#questions`}
          className="font-medium underline"
          lang="en"
        >
          {item.product_name}
        </Link>{" "}
        · {formatDateTime(item.created_at, i18n.language)} · {item.asker_name}
      </p>
      <p className="font-medium text-pretty">{item.body}</p>
      {item.answers.map((a) => (
        <p key={a.id} className="border-l-2 border-brass-300 pl-3 text-sm text-stone-700">
          <span className="font-semibold">{a.author_name}: </span>
          {a.body}
        </p>
      ))}
      {item.answered_by_me ? (
        <p className="text-sm text-juniper-700">{t("seller.questions.answered")}</p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-2">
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
              {t(cartErrorKey(answer.error))}
            </p>
          )}
          <button type="submit" disabled={answer.isPending} className="btn-primary">
            {t("questions.postAnswer")}
          </button>
        </form>
      )}
    </li>
  );
}
