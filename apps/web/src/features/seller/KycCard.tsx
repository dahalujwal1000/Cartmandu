import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../../api/client";
import { formatDateTime } from "../../lib/dates";
import { withSession } from "../cart/api";
import { sellerErrorKey } from "./errors";

const KYC_TYPES = ["image/jpeg", "image/png", "application/pdf"];
const MAX_BYTES = 5_000_000;
const kycKey = ["seller", "kyc-document"] as const;

function readBytes(file: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error("could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}

/** The seller's PAN or VAT certificate for verification (Nepal roadmap N12). Only admins can
 * open it; it is deleted 30 days after their decision. */
export function KycCard() {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const headingId = useId();
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const current = useQuery({
    queryKey: kycKey,
    queryFn: () => withSession(() => api.GET("/api/v1/seller/kyc-document")),
  });
  const upload = useMutation({
    mutationFn: async (chosen: File) => {
      const bytes = await readBytes(chosen);
      return withSession(() =>
        api.POST("/api/v1/seller/kyc-document", {
          body: bytes as unknown as string,
          bodySerializer: (body) => body,
          headers: { "Content-Type": chosen.type },
        }),
      );
    },
    onSuccess: (doc) => {
      queryClient.setQueryData(kycKey, doc);
      setFile(null);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!file || !KYC_TYPES.includes(file.type) || file.size > MAX_BYTES) {
      setProblem(t("seller.kyc.wrongFile"));
      return;
    }
    setProblem(null);
    upload.mutate(file);
  }

  const doc = current.data;
  return (
    <section aria-labelledby={headingId} className="surface space-y-3 p-4 sm:p-5 print:hidden">
      <h2 id={headingId} className="font-semibold">
        {t("seller.kyc.title")}
      </h2>
      <p className="max-w-[65ch] text-sm text-pretty text-stone-700">{t("seller.kyc.intro")}</p>
      {current.isPending ? null : doc ? (
        <p className="text-sm font-medium text-juniper-800">
          {t("seller.kyc.onFile", {
            kind: doc.content_type === "application/pdf" ? "PDF" : t("seller.kyc.photo"),
            date: formatDateTime(doc.uploaded_at, i18n.language),
          })}
        </p>
      ) : (
        <p className="text-sm text-stone-600">{t("seller.kyc.none")}</p>
      )}
      <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-3">
        <label htmlFor={inputId} className="space-y-1 text-sm font-medium">
          <span className="block">{t("seller.kyc.file")}</span>
          <input
            id={inputId}
            type="file"
            accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block text-sm"
          />
        </label>
        <button type="submit" disabled={upload.isPending} className="btn-secondary">
          {t(doc ? "seller.kyc.replace" : "seller.kyc.upload")}
        </button>
      </form>
      {problem && <p className="text-sm text-red-700">{problem}</p>}
      {upload.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(upload.error))}
        </p>
      )}
    </section>
  );
}
