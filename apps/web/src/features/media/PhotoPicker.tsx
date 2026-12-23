import { useId, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import { MAX_PHOTO_BYTES, PHOTO_TYPES, type Photo, type PhotoTarget, useUploadPhoto } from "./api";

const ERRORS: Record<string, string> = {
  not_an_image: "media.errors.type",
  image_too_large: "media.errors.size",
  payload_too_large: "media.errors.size",
  rate_limited: "media.errors.tooMany",
  no_photos_needed: "media.errors.closed",
  not_in_dispute: "media.errors.closed",
};

const ACTION = "flex min-h-11 w-full items-center text-left text-sm underline";

/** Pick and remove photos. For a product the first one is its main photo, so there they can also
 * be put in order. Uploads start at once. */
export function PhotoPicker({
  target,
  max,
  value,
  onChange,
  label,
  note,
}: {
  target: PhotoTarget;
  max: number;
  value: Photo[];
  onChange: (photos: Photo[]) => void;
  label: string;
  /** What the photos are for, or who sees them. */
  note?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const upload = useUploadPhoto(target);
  const ordered = target === "product";
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(0);

  async function add(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    setProblem(null);
    let photos = value;
    for (const file of files) {
      if (photos.length >= max) {
        setProblem(t("media.errors.max", { count: max }));
        break;
      }
      if (!PHOTO_TYPES.includes(file.type)) {
        setProblem(t("media.errors.type"));
        continue;
      }
      if (file.size > MAX_PHOTO_BYTES) {
        setProblem(t("media.errors.size"));
        continue;
      }
      setBusy((n) => n + 1);
      try {
        const photo = await upload.mutateAsync(file);
        photos = [...photos, photo];
        onChange(photos);
      } catch (error) {
        const code = error instanceof ApiError ? error.problem.code : "";
        setProblem(t(ERRORS[code] ?? "media.errors.failed"));
      } finally {
        setBusy((n) => n - 1);
      }
    }
  }

  function move(index: number, to: number) {
    const next = [...value];
    const [photo] = next.splice(index, 1);
    next.splice(to, 0, photo!);
    onChange(next);
  }

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <p id={`${id}-hint`} className="text-sm text-pretty text-stone-600">
        {note && <>{note} </>}
        {t("media.hint", { count: max })}
        {ordered && <> {t("media.mainHint")}</>}
      </p>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-x-3">
          {value.map((photo, index) => (
            <li key={photo.id} className="w-29">
              <img
                src={photo.thumb}
                alt={t("media.photoAlt", { number: index + 1 })}
                className="aspect-square w-29 rounded-lg border border-stone-200 object-cover"
              />
              {ordered && index === 0 && (
                <p className="flex min-h-11 items-center text-sm font-semibold text-brand-800">
                  {t("media.main")}
                </p>
              )}
              {ordered && index > 0 && (
                <button type="button" className={ACTION} onClick={() => move(index, 0)}>
                  {t("media.makeMain", { number: index + 1 })}
                </button>
              )}
              <button
                type="button"
                className={`${ACTION} text-red-700`}
                onClick={() => onChange(value.filter((p) => p.id !== photo.id))}
              >
                {t("media.remove", { number: index + 1 })}
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < max && (
        <label className="btn-secondary inline-flex cursor-pointer">
          {busy > 0 ? t("media.uploading") : t("media.add")}
          <input
            type="file"
            accept={PHOTO_TYPES.join(",")}
            multiple={max - value.length > 1}
            disabled={busy > 0}
            aria-describedby={`${id}-hint`}
            onChange={(event) => void add(event)}
            className="sr-only"
          />
        </label>
      )}
      {problem && (
        <p role="alert" className="text-sm text-red-700">
          {problem}
        </p>
      )}
    </fieldset>
  );
}
