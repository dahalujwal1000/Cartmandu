import { useMutation } from "@tanstack/react-query";

import { api } from "../../api/client";
import { withSession } from "../cart/api";

/** Where a photo goes: public, with a product or a review, or private proof about one order. */
export type PhotoTarget = "product" | "review" | { order: string; by: "buyer" | "seller" };
export type Photo = { id: string; thumb: string };

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTO_BYTES = 5_000_000;
/** Photos with a return, a report or the seller's side of a dispute. */
export const MAX_PROOF_PHOTOS = 3;

function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}

/** Send the photo's bytes as they are; the server checks and re-encodes them (ADR 0023). */
export function useUploadPhoto(target: PhotoTarget) {
  return useMutation({
    mutationFn: async (file: File): Promise<Photo> => {
      const bytes = await readBytes(file);
      const photo = {
        body: bytes as unknown as string,
        bodySerializer: (body: string) => body,
        headers: { "Content-Type": file.type },
      };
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
