import { useTranslation } from "react-i18next";

const TRUST_POINTS = ["escrow", "payment", "address"] as const;

export function HomePage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold text-brand-900 sm:text-3xl">{t("app.name")}</h1>
        <p className="text-lg text-stone-700">{t("app.tagline")}</p>
        <p className="rounded-md border border-brand-100 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          {t("home.comingSoon")}
        </p>
      </section>

      <ul className="grid gap-4 sm:grid-cols-3">
        {TRUST_POINTS.map((key) => (
          <li key={key} className="rounded-lg border border-stone-200 bg-white p-4">
            <h2 className="font-semibold">{t(`home.trust.${key}Title`)}</h2>
            <p className="mt-1 text-sm text-stone-600">{t(`home.trust.${key}Body`)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
