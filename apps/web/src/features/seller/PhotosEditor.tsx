import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import type { SellerListing } from "../../api/client";
import { type Photo, usePhotoOnItsWay } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";
import { useSetPhotos } from "./api";
import { sellerErrorKey } from "./errors";

/** Order, add and remove the photos of a product the seller added themselves. */
export function PhotosEditor({
  item,
  onClose,
}: {
  item: SellerListing;
  onClose: (saved: boolean) => void;
}) {
  const { t } = useTranslation();
  const save = useSetPhotos(item.offer_id);
  const photoOnItsWay = usePhotoOnItsWay();
  const [photos, setPhotos] = useState<Photo[]>(() =>
    (item.photos ?? []).flatMap((p) => (p.media_id ? [{ id: p.media_id, thumb: p.thumb }] : [])),
  );

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate(
      photos.map((p) => p.id),
      { onSuccess: () => onClose(true) },
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-4 border-t border-stone-100 pt-4">
      <PhotoPicker
        target="product"
        max={8}
        value={photos}
        onChange={setPhotos}
        label={t("seller.newProduct.photos")}
      />
      {save.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(sellerErrorKey(save.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={save.isPending || photoOnItsWay} className="btn-primary">
          {t("seller.products.savePhotos")}
        </button>
        <button type="button" onClick={() => onClose(false)} className="btn-secondary">
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
