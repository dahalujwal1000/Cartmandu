import { useTranslation } from "react-i18next";

import { sellerErrorKey } from "./errors";

/** The end of a form that edits listings: what came of it, then Save and Cancel. */
export function EditorEnd({
  unchanged,
  error,
  saving,
  onCancel,
}: {
  unchanged: boolean;
  error: Error | null;
  saving: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {unchanged && (
        <p role="status" className="text-sm text-stone-600">
          {t("seller.products.noChanges")}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(sellerErrorKey(error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={saving} className="btn-primary max-sm:flex-1">
          {saving ? t("seller.products.saving") : t("seller.products.save")}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary max-sm:flex-1">
          {t("seller.products.cancel")}
        </button>
      </div>
    </>
  );
}
