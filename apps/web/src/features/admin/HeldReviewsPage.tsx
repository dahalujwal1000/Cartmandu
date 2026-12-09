import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { HeldReview } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { Stars } from "../reviews/ReviewsSection";
import { useDecideReview, useHeldReviews } from "./api";
import { adminErrorKey } from "./errors";
import { REASON_MIN, ReasonField } from "./ReasonField";

/** Reviews the fake-review detector held back (ADR 0019): an admin publishes or removes each. */
export function HeldReviewsPage() {
  const { t } = useTranslation();
  const held = useHeldReviews();
  const items = held.data?.pages.flatMap((page) => page.items) ?? [];
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
        {t("admin.reviews.title")}
      </h1>
      <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.reviews.intro")}</p>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {held.isPending ? (
        <div aria-busy="true" className="h-56 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : held.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(held.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">{t("admin.reviews.empty")}</p>
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <HeldCard key={item.id} item={item} onDone={setNotice} />
          ))}
        </ul>
      )}
      {held.hasNextPage && (
        <button
          type="button"
          disabled={held.isFetchingNextPage}
          onClick={() => void held.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function HeldCard({ item, onDone }: { item: HeldReview; onDone: (notice: string) => void }) {
  const { t, i18n } = useTranslation();
  const decide = useDecideReview();
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState("");
  const [tooShort, setTooShort] = useState(false);

  function publish() {
    decide.mutate(
      { id: item.id, decision: "publish", reason: "" },
      { onSuccess: () => onDone(t("admin.reviews.published", { product: item.product_name })) },
    );
  }

  function remove(event: FormEvent) {
    event.preventDefault();
    if (reason.trim().length < REASON_MIN) {
      setTooShort(true);
      return;
    }
    decide.mutate(
      { id: item.id, decision: "remove", reason: reason.trim() },
      { onSuccess: () => onDone(t("admin.reviews.removed", { product: item.product_name })) },
    );
  }

  return (
    <li className="surface space-y-4 p-4 sm:p-5">
      <div className="space-y-1">
        <p className="text-sm text-stone-600">
          <Link
            to={`/products/${item.product_slug}`}
            className="font-medium text-brand-800 underline"
          >
            <span lang="en">{item.product_name}</span>
          </Link>
          {" · "}
          {t("admin.reviews.by", {
            name: item.author_name,
            at: formatDateTime(item.edited_at ?? item.created_at, i18n.language),
          })}
          {item.edited_at && <> · {t("reviews.edited")}</>}
        </p>
        <Stars
          value={item.rating}
          size="sm"
          label={t("reviews.ratedOf5", { count: item.rating })}
        />
      </div>
      <blockquote lang="en" className="space-y-1 border-l-4 border-stone-200 pl-3">
        {item.title && <p className="font-semibold text-stone-900">{item.title}</p>}
        <p className="text-pretty whitespace-pre-line text-stone-800">{item.body}</p>
      </blockquote>
      <div className="space-y-2">
        <p className="text-sm font-medium text-stone-800">{t("admin.reviews.why")}</p>
        {item.flags.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {item.flags.map((flag) => (
              <li
                key={flag}
                className="rounded-full bg-stone-200 px-3 py-1 text-sm font-medium text-stone-800"
              >
                {t(`reviewFlags.${flag}`)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">{t("admin.reviews.noFlags")}</p>
        )}
        <p className="text-sm text-pretty text-stone-600">{t("admin.reviews.caution")}</p>
      </div>
      {removing ? (
        <form onSubmit={remove} noValidate className="space-y-3 rounded-xl bg-stone-50 p-4">
          <p className="text-pretty text-stone-800">{t("admin.reviews.removeBody")}</p>
          <ReasonField
            label={t("admin.reviews.reason")}
            hint={t("admin.reviews.reasonHint")}
            value={reason}
            invalid={tooShort}
            onChange={(value) => {
              setReason(value);
              setTooShort(false);
            }}
          />
          {decide.isError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
              {t(adminErrorKey(decide.error))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={decide.isPending} className="btn-danger max-sm:w-full">
              {decide.isPending ? t("admin.saving") : t("admin.reviews.confirmRemove")}
            </button>
            <button
              type="button"
              onClick={() => {
                setRemoving(false);
                decide.reset();
              }}
              className="btn-secondary max-sm:w-full"
            >
              {t("admin.cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2 border-t border-stone-100 pt-4">
          {decide.isError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
              {t(adminErrorKey(decide.error))}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={decide.isPending}
              onClick={publish}
              className="btn-primary max-sm:w-full"
            >
              {decide.isPending ? t("admin.saving") : t("admin.reviews.publish")}
            </button>
            <button
              type="button"
              onClick={() => setRemoving(true)}
              className="btn-secondary max-sm:w-full"
            >
              {t("admin.reviews.remove")}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
