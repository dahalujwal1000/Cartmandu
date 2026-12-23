import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { MyReviewState } from "../../api/client";
import { SignInLink } from "../auth/login/LoginDialog";
import { useDeleteReview } from "./api";
import { reviewErrorKey } from "./errors";
import { ReviewForm } from "./ReviewForm";
import { Stars } from "./Stars";

/** What this visitor may do: sign in, write a review, or change their own. */
export function YourReview({
  slug,
  signedIn,
  isBuyer,
  state,
  loading,
}: {
  slug: string;
  signedIn: boolean;
  isBuyer: boolean;
  state: MyReviewState | undefined;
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

  const size = state.size ?? null;
  if (state.review) {
    const review = state.review;
    if (editing) {
      return (
        <ReviewForm slug={slug} size={size} existing={review} onDone={() => setEditing(false)} />
      );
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
            {t(reviewErrorKey(remove.error))}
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

  if (writing) return <ReviewForm slug={slug} size={size} onDone={() => setWriting(false)} />;
  return (
    <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
      <p className="text-sm text-stone-700">{t("reviews.youBought")}</p>
      <button type="button" className="btn-primary w-full" onClick={() => setWriting(true)}>
        {t("reviews.write")}
      </button>
    </div>
  );
}
