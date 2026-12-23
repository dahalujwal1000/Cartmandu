import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { Fit, Review } from "../../api/client";
import { type Photo, usePhotoOnItsWay } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";
import { useCreateReview, useUpdateReview } from "./api";
import { reviewErrorKey } from "./errors";
import { FitField } from "./FitField";

const BODY_MIN = 10;
const BODY_MAX = 2000;
const TITLE_MAX = 120;

export function ReviewForm({
  slug,
  size,
  existing,
  onDone,
}: {
  slug: string;
  /** The size they received; none for a product without sizes. */
  size: string | null;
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
  const [fit, setFit] = useState<Fit | null>(existing?.fit ?? null);
  const [errors, setErrors] = useState<{ rating?: string; body?: string }>({});
  const photoOnItsWay = usePhotoOnItsWay();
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
      ...(size && { fit }),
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
      {size && <FitField size={size} value={fit} onChange={setFit} />}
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
        target="review"
        max={3}
        value={photos}
        onChange={setPhotos}
        label={t("reviews.photosLabel")}
      />
      {mutation.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {t(reviewErrorKey(mutation.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          className="btn-primary"
          disabled={mutation.isPending || photoOnItsWay}
        >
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
