import { useTranslation } from "react-i18next";

/**
 * The welcome side of the /login page (docs/design/login), in the site's indigo. Hidden on
 * narrow screens, where the form comes first.
 */
export function BrandPanel({ registering }: { registering: boolean }) {
  const { t } = useTranslation();
  const perks = [
    {
      key: "perk1",
      icon: <path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6zM9 12l2 2 4-4" />,
    },
    {
      key: "perk2",
      icon: (
        <>
          <path d="M2 6h12v10H2zM14 9h4.5l3.5 3.5V16h-8" />
          <circle cx="6.5" cy="17.5" r="2" />
          <circle cx="17.5" cy="17.5" r="2" />
        </>
      ),
    },
    { key: "perk3", icon: <path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /> },
  ];

  return (
    <aside
      aria-label={t("auth.brand.label")}
      className="relative hidden overflow-hidden rounded-[20px] bg-brand-900 px-12 pt-12 pb-36 text-white min-[1081px]:flex min-[1081px]:flex-col min-[1081px]:justify-between min-[1081px]:gap-10"
    >
      <div className="max-w-[420px] space-y-9">
        <div>
          <p className="text-base font-semibold tracking-[0.04em] text-brand-100">
            <span lang="ne">नमस्ते</span> ·{" "}
            {t(registering ? "auth.brand.welcome" : "auth.brand.eyebrow")}
          </p>
          <p className="mt-3.5 font-display text-[2.5rem] leading-[1.08] font-semibold tracking-[-0.015em] text-balance">
            {t("auth.brand.headline")}
          </p>
        </div>
        <ul className="space-y-5.5">
          {perks.map(({ key, icon }) => (
            <li key={key} className="flex items-start gap-4">
              <span className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-brand-700">
                <svg
                  viewBox="0 0 24 24"
                  className="h-[22px] w-[22px]"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {icon}
                </svg>
              </span>
              <span>
                <span className="block text-[1.0625rem] font-semibold">
                  {t(`auth.brand.${key}Title`)}
                </span>
                <span className="mt-0.5 block text-[0.9375rem] text-brand-100">
                  {t(`auth.brand.${key}Text`)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-1 text-brand-100">{t("auth.brand.payWith")}</span>
        {[t("auth.brand.cod"), "eSewa", "Khalti"].map((name) => (
          <span key={name} className="rounded-full border border-brand-400 px-3 py-1 font-semibold">
            {name}
          </span>
        ))}
      </div>
      {/* Dhaka-topi-inspired band. */}
      <svg aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[88px] w-full">
        <defs>
          <pattern id="cm-dhaka" width="44" height="44" patternUnits="userSpaceOnUse">
            <path
              d="M22 3L41 22 22 41 3 22z"
              fill="none"
              stroke="#fff"
              strokeOpacity="0.18"
              strokeWidth="1.5"
            />
            <path d="M22 13l9 9-9 9-9-9z" fill="#fff" fillOpacity="0.09" />
            <circle cx="22" cy="22" r="2.2" fill="#fff" fillOpacity="0.4" />
            <circle cx="0" cy="0" r="2.2" fill="#fff" fillOpacity="0.25" />
            <circle cx="44" cy="0" r="2.2" fill="#fff" fillOpacity="0.25" />
            <circle cx="0" cy="44" r="2.2" fill="#fff" fillOpacity="0.25" />
            <circle cx="44" cy="44" r="2.2" fill="#fff" fillOpacity="0.25" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#cm-dhaka)" />
      </svg>
    </aside>
  );
}
