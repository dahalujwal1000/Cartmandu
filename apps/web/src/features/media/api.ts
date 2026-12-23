import { useIsMutating, useMutation } from "@tanstack/react-query";

import { api } from "../../api/client";
import { withSession } from "../cart/api";
import { fileBody } from "./fileBody";

/** Where a photo goes: public, with a product or a review, or private proof about one order. */
export type PhotoTarget = "product" | "review" | { order: string; by: "buyer" | "seller" };
export type Photo = { id: string; thumb: string };

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Wider than the widest copy the server keeps (1200), so that one is as sharp as before. */
const SEND_WIDTH = 1600;
/** Photos with a return, a report or the seller's side of a dispute. */
export const MAX_PROOF_PHOTOS = 3;

const uploadKey = ["media", "upload"] as const;

/** True while a photo is on its way: a form that is sent now would go without it. */
export const usePhotoOnItsWay = () => useIsMutating({ mutationKey: uploadKey }) > 0;

/** Send the photo's bytes; the server checks and re-encodes them (ADR 0023). */
export function useUploadPhoto(target: PhotoTarget) {
  return useMutation({
    mutationKey: uploadKey,
    mutationFn: async (file: File): Promise<Photo> => {
      const photo = await fileBody(file, SEND_WIDTH, "image_too_large");
      const out = await withSession(() => {
        if (typeof target === "string") {
          return api.POST("/api/v1/media", { params: { query: { purpose: target } }, ...photo });
        }
        const path =
          target.by === "seller"
            ? "/api/v1/seller/orders/{order_id}/photos"
            : "/api/v1/orders/{order_id}/photos";
        return api.POST(path, { params: { path: { order_id: target.order } }, ...photo });
      });
      return { id: out.id, thumb: out.thumb };
    },
  });
}
