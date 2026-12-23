import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigationType } from "react-router-dom";

import type { ReviewSort } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { useCurrentUser } from "../auth/api";
import { useHelpful, useMyReview, useReviews } from "./api";
import { reviewErrorKey } from "./errors";
import { ReviewItem } from "./ReviewItem";
import { ReviewSummary } from "./ReviewSummary";
import { YourReview } from "./YourReview";

/** Verified-purchase reviews on the product page (R18, ADR 0014). */
export function ReviewsSection({ slug }: { slug: string }) {
  const { t, i18n } = useTranslation();
  const user = useCurrentUser();
  const isBuyer = user.data?.role === "buyer";
  const [sort, setSort] = useState<ReviewSort>("helpful");
  const [rating, setRating] = useState<number | null>(null);
  const reviews = useReviews(slug, sort, rating);
  const mine = useMyReview(slug, isBuyer);
  const helpful = useHelpful(slug);
  const sortId = useId();
  const section = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  const cameByLink = useNavigationType() === "PUSH" && hash === "#reviews";

  // A link from another page opens the product first; this section only exists once it has loaded.
  useEffect(() => {
    if (cameByLink) section.current?.scrollIntoView?.({ block: "start" });
  }, [cameByLink]);

  const first = reviews.data?.pages[0];
  const summary = first?.summary;
  const items = reviews.data?.pages.flatMap((page) => page.items) ?? [];
  const voted = new Set(mine.data?.helpful_review_ids ?? []);
  const ownId = mine.data?.review?.id;

  return (
    <section
      ref={section}
      id="reviews"
      aria-labelledby="reviews-heading"
      className="scroll-mt-20 space-y-6 border-t border-stone-200 pt-8"
    >
      <h2 id="reviews-heading" className="text-[1.6rem] leading-tight font-semibold text-stone-900">
        {t("reviews.title")}
      </h2>

      {reviews.isPending ? (
        <Loading>
          <Box className="h-28 rounded-xl" />
        </Loading>
      ) : reviews.isError ? (
        <p role="alert" className="text-stone-700">
          {t("reviews.loadError")}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)] lg:gap-12">
          <div className="space-y-5">
            {summary && summary.count > 0 ? (
              <ReviewSummary
                average={summary.average ?? 0}
                count={summary.count}
                stars={summary.stars}
                active={rating}
                onFilter={setRating}
              />
            ) : (
              <p className="text-stone-700">{t("reviews.none")}</p>
            )}
            <YourReview
              slug={slug}
              signedIn={Boolean(user.data)}
              isBuyer={isBuyer}
              state={mine.data}
              loading={isBuyer && mine.isPending}
            />
          </div>

          {summary && summary.count > 0 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-stone-600" aria-live="polite">
                  {rating
                    ? t("reviews.filtered", { count: first?.total ?? 0, stars: rating })
                    : t("reviews.showing", { count: first?.total ?? 0 })}
                  {rating && (
                    <>
                      {" "}
                      <button
                        type="button"
                        onClick={() => setRating(null)}
                        className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline"
                      >
                        {t("reviews.clearFilter")}
                      </button>
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2 text-sm">
                  <label htmlFor={sortId} className="text-stone-600">
                    {t("reviews.sortLabel")}
                  </label>
                  <select
                    id={sortId}
                    value={sort}
                    onChange={(e) => setSort(e.target.value as ReviewSort)}
                    className="field w-auto py-0"
                  >
                    <option value="helpful">{t("reviews.sortHelpful")}</option>
                    <option value="recent">{t("reviews.sortRecent")}</option>
                  </select>
                </div>
              </div>

              <ul className="divide-y divide-stone-200">
                {items.map((review) => (
                  <li key={review.id} className="py-5 first:pt-0">
                    <ReviewItem
                      review={review}
                      language={i18n.language}
                      own={review.id === ownId}
                      canVote={isBuyer && review.id !== ownId}
                      voted={voted.has(review.id)}
                      busy={helpful.isPending && helpful.variables?.id === review.id}
                      onVote={() => helpful.mutate({ id: review.id, voted: voted.has(review.id) })}
                    />
                  </li>
                ))}
              </ul>
              {helpful.isError && (
                <p role="alert" className="text-sm text-red-700">
                  {t(reviewErrorKey(helpful.error))}
                </p>
              )}
              {reviews.hasNextPage && (
                <button
                  type="button"
                  onClick={() => void reviews.fetchNextPage()}
                  disabled={reviews.isFetchingNextPage}
                  className="btn-secondary"
                >
                  {reviews.isFetchingNextPage ? t("common.loading") : t("reviews.more")}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
