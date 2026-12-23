import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerReturn } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { MAX_PROOF_PHOTOS, type Photo, usePhotoOnItsWay } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";
import { useAnswerDispute } from "./api";
import { ReturnFacts, caseErrorKey } from "./ReturnFacts";

const MIN_TEXT = 10; // the same as the API's
const MAX_TEXT = 1000;

/** One order that Cartmandu is deciding. The seller can tell their side of it, once. */
export function DisputeRow({ item }: { item: SellerReturn }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  // Without a complaint (the delivery code locked) there is nothing to answer.
  const canAnswer = item.issue && !item.issue.answer;

  return (
    <li className="surface space-y-3 p-4 sm:p-5">
      <ReturnFacts item={item}>
        <p className="text-sm text-stone-600">
          {t("seller.returns.disputedSince", {
            date: formatDateTime(item.requested_at, i18n.language),
          })}
        </p>
      </ReturnFacts>
      {canAnswer &&
        (open ? (
          <SideForm orderId={item.id} onClose={() => setOpen(false)} />
        ) : (
          <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
            {t("seller.returns.side.tell")}
          </button>
        ))}
    </li>
  );
}

function SideForm({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const answer = useAnswerDispute(orderId);
  const [text, setText] = useState("");
  const photoOnItsWay = usePhotoOnItsWay();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [short, setShort] = useState(false);
  const problem = short
    ? "seller.returns.side.tooShort"
    : answer.error && caseErrorKey(answer.error);

  function submit(event: FormEvent) {
    event.preventDefault();
    const tooShort = text.trim().length < MIN_TEXT;
    setShort(tooShort);
    if (tooShort) return;
    answer.mutate(
      { text: text.trim(), photo_ids: photos.map((photo) => photo.id) },
      { onSuccess: onClose },
    );
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-3 rounded-xl border border-stone-200 bg-white p-4"
    >
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t("seller.returns.side.label")}</span>
        <textarea
          value={text}
          maxLength={MAX_TEXT}
          rows={3}
          onChange={(event) => setText(event.target.value)}
          className="field"
        />
      </label>
      <PhotoPicker
        target={{ order: orderId, by: "seller" }}
        max={MAX_PROOF_PHOTOS}
        value={photos}
        onChange={setPhotos}
        label={t("seller.returns.side.photos")}
        note={t("seller.returns.side.note")}
      />
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {t(problem, { count: MIN_TEXT })}
        </p>
      )}
      <div className="flex flex-wrap gap-2 max-sm:*:grow">
        <button type="submit" disabled={answer.isPending || photoOnItsWay} className="btn-primary">
          {t("seller.returns.confirm.escalate")}
        </button>
        <button type="button" className="btn-secondary" onClick={onClose}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
