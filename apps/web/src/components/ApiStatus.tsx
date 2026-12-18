import { useTranslation } from "react-i18next";

import { useApiHealth } from "../hooks/useApiHealth";

export function ApiStatus({ diagnostics = false }: { diagnostics?: boolean }) {
  const { t } = useTranslation();
  const { data, isPending, isError } = useApiHealth();

  let dot = "bg-stone-400";
  let text = t("status.checking");
  if (isError) {
    dot = "bg-red-600";
    text = t("status.down");
  } else if (!isPending) {
    dot = "bg-juniper-600";
    text = diagnostics ? t("status.ok", { version: data.version }) : t("status.online");
  }

  return (
    <p role="status" aria-label={t("status.label")} className="flex items-center gap-2 text-sm">
      <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full ${dot}`} />
      {text}
    </p>
  );
}
