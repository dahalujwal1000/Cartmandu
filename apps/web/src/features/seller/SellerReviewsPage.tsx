import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { formatDateTime } from "../../lib/dates";
import { cartErrorKey } from "../cart/errors";
import { Stars } from "../reviews/ReviewsSection";
import { useReply, useSellerReviews } from "./api";

type SellerReview = NonNullable<ReturnType<typeof useSellerReviews>["data"]>["items"][number];

/** Reviews of what this seller sold, with one public reply each (M5). */
export function SellerReviewsPage() {
  const { t } = useTranslation();
  const reviews = useSellerReviews();

  return (
    <div className="max-w-3xl space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("seller.reviews.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("seller.reviews.intro")}</p>
      </div>
      {reviews.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : reviews.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(reviews.error))}
        </p>
      ) : reviews.data.items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("seller.reviews.none")}</p>
      ) : (
        <ul className="space-y-3">
          {reviews.data.items.map((review) => (
            <ReviewRow key={review.id} review={review} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewRow({ review }: { review: SellerReview }) {
  const { t, i18n } = useTranslation();
  const reply = useReply(review.id);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(review.seller_reply?.body ?? "");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (text.trim().length < 2) return;
    reply.mutate(text.trim(), { onSuccess: () => setEditing(false) });
  }

  return (
    <li className="surface space-y-2 p-4 sm:p-5">
      <p className="text-sm text-stone-600">
        <Link to={`/products/${review.product_slug}`} className="font-medium underline" lang="en">
          {review.product_name}
        </Link>{" "}
        · {formatDateTime(review.created_at, i18n.language)}
      </p>
      <Stars
        value={review.rating}
        label={t("reviews.ratedOf5", { count: review.rating })}
        size="sm"
      />
      {review.title && <h2 className="font-sans text-base font-semibold">{review.title}</h2>}
      <p className="text-pretty whitespace-pre-line">{review.body}</p>
      <p className="text-sm text-stone-600">{review.author_name}</p>
      {editing ? (
        <form onSubmit={onSubmit} className="space-y-2">
          <label className="block space-y-1 text-sm">
            <span>{t("seller.reviews.replyLabel")}</span>
            <textarea
              value={text}
              maxLength={1000}
              rows={3}
              onChange={(e) => setText(e.target.value)}
              className="field"
            />
          </label>
          {reply.isError && (
            <p role="alert" className="text-sm text-red-700">
              {t(cartErrorKey(reply.error))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={reply.isPending} className="btn-primary">
              {t("seller.reviews.send")}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="btn-secondary">
              {t("common.cancel")}
            </button>
          </div>
        </form>
      ) : review.seller_reply ? (
        <div className="space-y-1 border-l-2 border-brass-300 pl-3">
          <p className="text-sm font-semibold">{t("seller.reviews.yourReply")}</p>
          <p className="text-sm whitespace-pre-line text-stone-700">{review.seller_reply.body}</p>
          <button type="button" onClick={() => setEditing(true)} className="text-sm underline">
            {t("seller.reviews.edit")}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="btn-secondary">
          {t("seller.reviews.reply")}
        </button>
      )}
    </li>
  );
}
