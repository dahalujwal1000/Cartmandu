import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/EmptyState";
import { usePageTitle } from "../../hooks/usePageTitle";
import { KeepShopping } from "./KeepShopping";

export function NotFoundPage() {
  const { t } = useTranslation();
  usePageTitle(t("notFound.title"));

  return (
    <div className="space-y-8">
      <EmptyState
        level={1}
        title={t("notFound.title")}
        hint={t("notFound.hint")}
        action={{ to: "/", label: t("notFound.back") }}
      />
      <KeepShopping />
    </div>
  );
}
