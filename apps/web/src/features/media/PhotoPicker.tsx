import { useId, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import { MAX_PHOTO_BYTES, PHOTO_TYPES, type Photo, type PhotoPurpose, useUploadPhoto } from "./api";

const ERRORS: Record<string, string> = {
  not_an_image: "media.errors.type",
  image_too_large: "media.errors.size",
  payload_too_large: "media.errors.size",
  rate_limited: "media.errors.tooMany",
};

/** Pick, order and remove photos; the first is the main photo. Uploads start at once. */
export function PhotoPicker({
  purpose,
  max,
  value,
  onChange,
  label,
}: {
  purpose: PhotoPurpose;
  max: number;
  value: Photo[];
  onChange: (photos: Photo[]) => void;
  label: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const upload = useUploadPhoto(purpose);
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
      <p id={`${id}-hint`} className="text-sm text-stone-600">
        {t("media.hint", { count: max })}
      </p>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {value.map((photo, index) => (
            <li key={photo.id} className="w-32 space-y-1">
              <img
                src={photo.thumb}
                alt={t("media.photoAlt", { number: index + 1 })}
                className="aspect-square w-32 rounded-lg border border-stone-200 object-cover"
              />
              {index === 0 ? (
                <p className="text-xs font-semibold text-brand-800">{t("media.main")}</p>
              ) : (
                <button type="button" className="text-xs underline" onClick={() => move(index, 0)}>
                  {t("media.makeMain", { number: index + 1 })}
                </button>
              )}
              <button
                type="button"
                className="block text-xs text-red-700 underline"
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
