import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { usePageTitle } from "../../hooks/usePageTitle";

export function NotFoundPage() {
  const { t } = useTranslation();
  usePageTitle(t("notFound.title"));

  return (
    <div className="mx-auto max-w-md space-y-5 py-12 text-center">
      <h1 className="text-3xl font-semibold">{t("notFound.title")}</h1>
      <Link to="/" className="btn-primary">
        {t("notFound.back")}
      </Link>
    </div>
  );
}
