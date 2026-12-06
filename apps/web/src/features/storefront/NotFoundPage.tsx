import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

export function NotFoundPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("notFound.title")}</h1>
      <Link to="/" className="text-brand-700 underline">
        {t("notFound.back")}
      </Link>
    </div>
  );
}
