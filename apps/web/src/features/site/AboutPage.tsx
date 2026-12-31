import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import shopFor from "../storefront/shopFor.json";

const REPO = "https://github.com/dahalujwal1000/Cartmandu";

/** Feature groups shown on the page, in order; each has a title and a body string. */
const FEATURES = ["escrow", "payments", "search", "nepal", "ml", "panels"] as const;

const STACK = ["React", "TypeScript", "Tailwind CSS", "FastAPI", "PostgreSQL", "scikit-learn"];

/** What the project is, for visitors and search engines: one of the two indexed pages. */
export function AboutPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-[70ch] space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">
          {t("site.about.title")}
        </h1>
        <p className="text-lg text-pretty text-stone-800">{t("site.about.lede")}</p>
      </header>

      <section aria-labelledby="about-problem" className="space-y-2">
        <h2 id="about-problem" className="font-sans text-lg font-semibold">
          {t("site.about.problemTitle")}
        </h2>
        <p className="text-pretty text-stone-800">{t("site.about.problem")}</p>
      </section>

      <section aria-labelledby="about-features" className="space-y-3">
        <h2 id="about-features" className="font-sans text-lg font-semibold">
          {t("site.about.featuresTitle")}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {FEATURES.map((key) => (
            <li key={key} className="rounded-xl border border-stone-200 bg-white p-4">
              <h3 className="font-sans font-semibold text-stone-900">
                {t(`site.about.features.${key}Title`)}
              </h3>
              <p className="mt-1 text-sm text-pretty text-stone-700">
                {t(`site.about.features.${key}`)}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-stack" className="space-y-2">
        <h2 id="about-stack" className="font-sans text-lg font-semibold">
          {t("site.about.stackTitle")}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {STACK.map((name) => (
            <li key={name} className="rounded-full bg-cream-200 px-3 py-1 text-sm text-stone-800">
              {name}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-photos" className="space-y-2">
        <h2 id="about-photos" className="font-sans text-lg font-semibold">
          {t("site.about.photosTitle")}
        </h2>
        <p className="text-pretty text-stone-800">{t("site.about.photos")}</p>
        <ul className="flex flex-wrap gap-x-5">
          {shopFor.tiles.map(({ slug, name, credit_name, credit_url }) => (
            <li key={slug}>
              <a
                href={credit_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center underline"
              >
                {t(name)}: {credit_name}
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="about-credit" className="space-y-2">
        <h2 id="about-credit" className="font-sans text-lg font-semibold">
          {t("site.about.creditTitle")}
        </h2>
        <p className="text-pretty text-stone-800">{t("site.about.credit")}</p>
        <p className="text-pretty text-stone-800">{t("site.studentProject")}</p>
      </section>

      <div className="flex flex-wrap gap-3">
        <a className="btn-primary" href={REPO} target="_blank" rel="noopener noreferrer">
          {t("site.about.code")}
        </a>
        <Link className="btn-secondary" to="/">
          {t("site.about.tryIt")}
        </Link>
      </div>
    </article>
  );
}
