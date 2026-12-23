import { useTranslation } from "react-i18next";

import type { Review } from "../../api/client";
import { formatDate } from "../../lib/dates";
import { PhotoLinks } from "../media/PhotoLinks";
import { ReviewedSize } from "./ReviewedSize";
import { Stars } from "./Stars";

export function ReviewItem({
  review,
  language,
  own,
  canVote,
  voted,
  busy,
  onVote,
}: {
  review: Review;
  language: string;
  own: boolean;
  canVote: boolean;
  voted: boolean;
  busy: boolean;
  onVote: () => void;
}) {
  const { t } = useTranslation();
  return (
    <article className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Stars
          value={review.rating}
          size="sm"
          label={t("reviews.ratedOf5", { count: review.rating })}
        />
        {review.title && <h3 className="font-semibold text-stone-900">{review.title}</h3>}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-sm text-stone-600">
        <span className="font-medium text-stone-800">
          {own ? t("reviews.you") : review.author_name}
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1 font-medium text-juniper-700">
          <svg
            viewBox="0 0 16 16"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 8.5l3 3 7-7" />
          </svg>
          {t("reviews.verified")}
        </span>
        <span aria-hidden="true">·</span>
        <time dateTime={review.created_at}>{formatDate(review.created_at, language)}</time>
        {review.edited_at && <span>{t("reviews.edited")}</span>}
      </p>
      <ReviewedSize review={review} />
      <p className="text-pretty whitespace-pre-line text-stone-800">{review.body}</p>
      {review.seller_reply && (
        <div className="ml-3 border-l-2 border-brass-300 pl-3">
          <p className="text-sm font-semibold text-stone-900">
            {t("reviews.replyFrom", { shop: review.seller_reply.shop_name })}
          </p>
          <p className="text-sm text-pretty whitespace-pre-line text-stone-700">
            {review.seller_reply.body}
          </p>
        </div>
      )}
      <PhotoLinks photos={review.photos ?? []} alt="reviews.photoAlt" />
      <div className="flex flex-wrap items-center gap-3 text-sm text-stone-600">
        {canVote ? (
          <button
            type="button"
            aria-pressed={voted}
            disabled={busy}
            onClick={onVote}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-stone-300 px-3.5 font-medium text-stone-700 hover:border-stone-400 hover:bg-stone-50 aria-pressed:border-brand-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-900"
          >
            <svg
              viewBox="0 0 20 20"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9v8H3V9zM6 9l3.5-6.5a1.8 1.8 0 0 1 3.3 1.3L12 8h4.2a1.8 1.8 0 0 1 1.7 2.3l-1.7 5.4A1.8 1.8 0 0 1 14.5 17H6" />
            </svg>
            {voted ? t("reviews.helpfulMarked") : t("reviews.helpful")}
          </button>
        ) : null}
        {review.helpful_count > 0 && (
          <span>{t("reviews.helpfulCount", { count: review.helpful_count })}</span>
        )}
      </div>
    </article>
  );
}
