import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigationType } from "react-router-dom";

import { ApiError, type Review, type ReviewSort } from "../../api/client";
import { Box, Loading } from "../../components/Skeletons";
import { formatDate } from "../../lib/dates";
import { numberLocale } from "../../lib/money";
import { useCurrentUser } from "../auth/api";
import { SignInLink } from "../auth/login/LoginDialog";
import {
  useCreateReview,
  useDeleteReview,
  useHelpful,
  useMyReview,
  useReviews,
  useUpdateReview,
} from "./api";
import type { Photo } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";

const BODY_MIN = 10;
const BODY_MAX = 2000;
const TITLE_MAX = 120;

const ERROR_KEYS: Record<string, string> = {
  review_not_purchased: "reviews.errors.notPurchased",
  review_exists: "reviews.errors.exists",
  review_own_vote: "reviews.errors.ownVote",
  review_not_found: "reviews.errors.notFound",
  validation_error: "reviews.errors.validation",
  rate_limited: "auth.errors.rateLimited",
};

function errorKey(error: unknown) {
  if (error instanceof ApiError) return ERROR_KEYS[error.problem.code] ?? "reviews.errors.generic";
  return "auth.errors.network";
}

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
              <Summary
                average={summary.average ?? 0}
                count={summary.count}
                stars={summary.stars}
                active={rating}
                onFilter={setRating}
              />
            ) : (
              <p className="text-stone-700">{t("reviews.none")}</p>
            )}
            <ReviewAction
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
                  {t(errorKey(helpful.error))}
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

function Summary({
  average,
  count,
  stars,
  active,
  onFilter,
}: {
  average: number;
  count: number;
  stars: number[];
  active: number | null;
  onFilter: (rating: number | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(numberLocale(i18n.language), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <div className="space-y-4">
      <div className="flex items-end gap-3">
        <p className="font-display text-5xl leading-none font-semibold text-stone-900">
          {number.format(average)}
        </p>
        <div className="space-y-1 pb-0.5">
          <Stars value={average} label={t("reviews.outOf5", { rating: number.format(average) })} />
          <p className="text-sm text-stone-600">{t("reviews.basedOn", { count })}</p>
        </div>
      </div>
      <ul className="space-y-1" aria-label={t("reviews.breakdown")}>
        {[5, 4, 3, 2, 1].map((star) => {
          const n = stars[star - 1] ?? 0;
          const share = count ? Math.round((n / count) * 100) : 0;
          return (
            <li key={star}>
              <button
                type="button"
                aria-pressed={active === star}
                disabled={n === 0}
                onClick={() => onFilter(active === star ? null : star)}
                className="grid min-h-9 w-full grid-cols-[3.2rem_1fr_2.5rem] items-center gap-2 rounded-md px-1 text-sm text-stone-700 hover:bg-stone-100 disabled:cursor-default disabled:hover:bg-transparent aria-pressed:bg-brand-50 aria-pressed:font-semibold aria-pressed:text-brand-900"
              >
                <span className="text-left">{t("reviews.starsShort", { count: star })}</span>
                <span className="h-2 overflow-hidden rounded-full bg-stone-200" aria-hidden="true">
                  <span
                    className="block h-full rounded-full bg-brass-700"
                    style={{ width: `${share}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  <span className="sr-only">
                    {t("reviews.starCount", { count: n, stars: star })}
                  </span>
                  <span aria-hidden="true">{n}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Five stars, filled to `value` (halves rounded to the nearest half). */
export function Stars({
  value,
  label,
  size = "md",
}: {
  value: number;
  label: string;
  size?: "sm" | "md";
}) {
  const rounded = Math.round(value * 2) / 2;
  const box = size === "sm" ? "h-4 w-4" : "h-5 w-5";
  return (
    <span role="img" aria-label={label} className="inline-flex text-brass-700">
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = rounded >= n ? 1 : rounded >= n - 0.5 ? 0.5 : 0;
        return (
          <svg key={n} viewBox="0 0 20 20" className={box} aria-hidden="true">
            <defs>
              <linearGradient id={`star-${n}-${fill}`}>
                <stop offset={`${fill * 100}%`} stopColor="currentColor" />
                <stop offset={`${fill * 100}%`} stopColor="#d6d3d1" />
              </linearGradient>
            </defs>
            <path
              d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"
              fill={`url(#star-${n}-${fill})`}
            />
          </svg>
        );
      })}
    </span>
  );
}

function ReviewItem({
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
      {(review.photos ?? []).length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {(review.photos ?? []).map((photo, index) => (
            <li key={photo.media_id ?? photo.thumb}>
              <a href={photo.url} target="_blank" rel="noreferrer">
                <img
                  src={photo.thumb}
                  alt={t("reviews.photoAlt", { number: index + 1 })}
                  loading="lazy"
                  className="h-20 w-20 rounded-lg border border-stone-200 object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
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

function ReviewAction({
  slug,
  signedIn,
  isBuyer,
  state,
  loading,
}: {
  slug: string;
  signedIn: boolean;
  isBuyer: boolean;
  state: { can_review: boolean; review: Review | null } | undefined;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const [writing, setWriting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useDeleteReview(slug);

  if (!signedIn) {
    return (
      <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">
        {t("reviews.signInPrompt")}{" "}
        <SignInLink className="font-semibold text-brand-700 underline">
          {t("auth.login.link")}
        </SignInLink>
      </p>
    );
  }
  if (!isBuyer || loading || !state) return null;

  if (state.review) {
    const review = state.review;
    if (editing) {
      return <ReviewForm slug={slug} existing={review} onDone={() => setEditing(false)} />;
    }
    return (
      <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
        <p className="text-sm font-semibold text-stone-900">{t("reviews.yours")}</p>
        <Stars
          value={review.rating}
          size="sm"
          label={t("reviews.ratedOf5", { count: review.rating })}
        />
        {review.status !== "published" && (
          <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-pretty text-stone-800">
            {t(review.status === "held" ? "reviews.heldNote" : "reviews.hiddenNote")}
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>
            {t("reviews.edit")}
          </button>
          {confirmDelete ? (
            <>
              <button
                type="button"
                className="btn-danger"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(review.id, { onSuccess: () => setConfirmDelete(false) })
                }
              >
                {t("reviews.deleteYes")}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDelete(false)}
              >
                {t("reviews.deleteNo")}
              </button>
            </>
          ) : (
            <button type="button" className="btn-secondary" onClick={() => setConfirmDelete(true)}>
              {t("reviews.delete")}
            </button>
          )}
        </div>
        {confirmDelete && <p className="text-sm text-stone-700">{t("reviews.deleteConfirm")}</p>}
        {remove.isError && (
          <p role="alert" className="text-sm text-red-700">
            {t(errorKey(remove.error))}
          </p>
        )}
      </div>
    );
  }

  if (!state.can_review) {
    return (
      <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-700">
        {t("reviews.onlyBuyers")}
      </p>
    );
  }

  if (writing) return <ReviewForm slug={slug} onDone={() => setWriting(false)} />;
  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-700">{t("reviews.youBought")}</p>
      <button type="button" className="btn-primary w-full" onClick={() => setWriting(true)}>
        {t("reviews.write")}
      </button>
    </div>
  );
}

function ReviewForm({
  slug,
  existing,
  onDone,
}: {
  slug: string;
  existing?: Review;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const ids = useId();
  const create = useCreateReview(slug);
  const update = useUpdateReview(slug);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? "");
  const [body, setBody] = useState(existing?.body ?? "");
  const [errors, setErrors] = useState<{ rating?: string; body?: string }>({});
  const [photos, setPhotos] = useState<Photo[]>(() =>
    (existing?.photos ?? []).flatMap((p) =>
      p.media_id ? [{ id: p.media_id, thumb: p.thumb }] : [],
    ),
  );
  const mutation = existing ? update : create;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (mutation.isPending) return;
    const text = body.trim();
    const problems: { rating?: string; body?: string } = {};
    if (rating < 1) problems.rating = "reviews.validation.rating";
    if (text.length < BODY_MIN || text.length > BODY_MAX) problems.body = "reviews.validation.body";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    const payload = {
      rating,
      title: title.trim() || null,
      body: text,
      photo_ids: photos.map((p) => p.id),
    };
    if (existing) update.mutate({ id: existing.id, changes: payload }, { onSuccess: onDone });
    else create.mutate(payload, { onSuccess: onDone });
  }

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="space-y-4 rounded-xl border border-stone-200 bg-white p-4"
    >
      <p className="font-semibold text-stone-900">
        {existing ? t("reviews.editTitle") : t("reviews.write")}
      </p>
      <fieldset aria-describedby={errors.rating ? `${ids}-rating-error` : undefined}>
        <legend className="mb-1 text-sm font-medium text-stone-800">
          {t("reviews.yourRating")}
        </legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="relative cursor-pointer">
              <input
                type="radio"
                name={`${ids}-rating`}
                value={n}
                checked={rating === n}
                onChange={() => {
                  setRating(n);
                  setErrors((e) => ({ ...e, rating: undefined }));
                }}
                className="peer sr-only"
              />
              <span className="sr-only">{t("reviews.starsLabel", { count: n })}</span>
              <svg
                viewBox="0 0 20 20"
                aria-hidden="true"
                className={`h-11 w-11 rounded-md p-1.5 peer-focus-visible:outline-3 peer-focus-visible:outline-brand-700 ${n <= rating ? "text-brass-700" : "text-stone-500"}`}
              >
                <path
                  fill="currentColor"
                  d="M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"
                />
              </svg>
            </label>
          ))}
        </div>
        {errors.rating && (
          <p id={`${ids}-rating-error`} role="alert" className="text-sm text-red-700">
            {t(errors.rating)}
          </p>
        )}
      </fieldset>
      <div className="space-y-1">
        <label htmlFor={`${ids}-title`} className="block text-sm font-medium text-stone-800">
          {t("reviews.titleLabel")}{" "}
          <span className="font-normal text-stone-500">{t("reviews.optional")}</span>
        </label>
        <input
          id={`${ids}-title`}
          className="field"
          maxLength={TITLE_MAX}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`${ids}-body`} className="block text-sm font-medium text-stone-800">
          {t("reviews.bodyLabel")}
        </label>
        <textarea
          id={`${ids}-body`}
          rows={5}
          maxLength={BODY_MAX}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setErrors((er) => ({ ...er, body: undefined }));
          }}
          aria-invalid={errors.body ? true : undefined}
          aria-describedby={`${ids}-body-hint${errors.body ? ` ${ids}-body-error` : ""}`}
          className="field min-h-28 py-2"
        />
        <p id={`${ids}-body-hint`} className="text-xs text-stone-500">
          {t("reviews.bodyHint", { count: body.trim().length, max: BODY_MAX })}
        </p>
        {errors.body && (
          <p id={`${ids}-body-error`} role="alert" className="text-sm text-red-700">
            {t(errors.body)}
          </p>
        )}
      </div>
      <PhotoPicker
        purpose="review"
        max={3}
        value={photos}
        onChange={setPhotos}
        label={t("reviews.photosLabel")}
      />
      {mutation.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {t(errorKey(mutation.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={mutation.isPending}>
          {mutation.isPending
            ? t("reviews.saving")
            : existing
              ? t("reviews.save")
              : t("reviews.post")}
        </button>
        <button type="button" className="btn-secondary" onClick={onDone}>
          {t("reviews.cancel")}
        </button>
      </div>
    </form>
  );
}
