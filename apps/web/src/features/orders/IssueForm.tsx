import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError, type OrderDetail } from "../../api/client";
import { cartErrorKey } from "../cart/errors";
import { MAX_PROOF_PHOTOS, type Photo, usePhotoOnItsWay } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";
import { type IssueKind, type IssueReason, useOpenIssue } from "./api";

const REASONS: IssueReason[] = [
  "damaged",
  "wrong_item",
  "not_as_described",
  "missing_items",
  "other",
];

/** What went wrong, in words and photos (ADR 0022, 0042). */
export function IssueForm({
  order,
  kind,
  onDone,
}: {
  order: OrderDetail;
  kind: IssueKind;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const send = useOpenIssue(order.id, kind);
  const [reason, setReason] = useState<IssueReason | null>(null);
  const [details, setDetails] = useState("");
  const photoOnItsWay = usePhotoOnItsWay();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [missing, setMissing] = useState<"reason" | "details" | null>(null);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!reason) return setMissing("reason");
        if (reason === "other" && details.trim().length < 10) return setMissing("details");
        setMissing(null);
        send.mutate(
          { reason, details: details.trim(), photo_ids: photos.map((photo) => photo.id) },
          { onSuccess: onDone },
        );
      }}
      className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
    >
      <fieldset>
        <legend className="mb-1 font-medium">{t("orders.after.reasonLabel")}</legend>
        {REASONS.map((r) => (
          <label key={r} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="issue-reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
              className="h-5 w-5 accent-brand-700"
            />
            {t(`orders.after.reason.${r}`)}
          </label>
        ))}
        {missing === "reason" && (
          <p role="alert" className="text-sm text-red-700">
            {t("orders.after.reasonNeeded")}
          </p>
        )}
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span>{t("orders.after.detailsLabel")}</span>
        <textarea
          value={details}
          maxLength={1000}
          rows={3}
          onChange={(e) => setDetails(e.target.value)}
          className="field"
        />
      </label>
      {missing === "details" && (
        <p role="alert" className="text-sm text-red-700">
          {t("orders.after.detailsNeeded")}
        </p>
      )}
      <PhotoPicker
        target={{ order: order.id, by: "buyer" }}
        max={MAX_PROOF_PHOTOS}
        value={photos}
        onChange={setPhotos}
        label={t("orders.after.photosLabel")}
        note={t("orders.after.photosNote")}
      />
      {send.error && (
        <p role="alert" className="text-sm text-red-700">
          {t(issueErrorKey(send.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={send.isPending || photoOnItsWay} className="btn-primary">
          {t(kind === "return" ? "orders.after.sendReturn" : "orders.after.sendReport")}
        </button>
        <button type="button" onClick={onDone} className="btn-secondary">
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}

/** The window can close, or the request was already sent from another tab. */
function issueErrorKey(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.problem.code === "transition_guard_failed") return "orders.after.windowClosed";
    if (error.problem.code === "issue_exists") return "orders.after.alreadySent";
    if (error.problem.code === "illegal_transition") return "orders.after.notNow";
    if (error.problem.code === "media_not_found") return "media.errors.gone";
  }
  return cartErrorKey(error);
}
