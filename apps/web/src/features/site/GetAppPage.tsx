import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { Box, Loading } from "../../components/Skeletons";
import { useAppFile } from "./appFile";

const STEPS = ["open", "allow", "install"] as const;

/** Where people get the Android app (ADR 0053). It isn't in Google Play, so this page says how to
 * install a file and why the phone asks about it. */
export function GetAppPage() {
  const { t } = useTranslation();
  const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return (
    <article className="mx-auto max-w-[70ch] space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl leading-tight font-semibold sm:text-4xl">{t("site.app.title")}</h1>
        <p className="text-lg text-pretty text-stone-800">{t("site.app.lede")}</p>
      </header>
      {iPhone ? <OnIPhone /> : <ForAndroid />}
      <p className="border-t border-stone-200 pt-4 text-sm text-stone-600">
        {t("site.studentProject")}
      </p>
    </article>
  );
}

function OnIPhone() {
  const { t } = useTranslation();
  return (
    <section className="space-y-4">
      <p className="text-pretty text-stone-800">{t("site.app.iPhone")}</p>
      <Link className="btn-primary" to="/">
        {t("site.app.toShop")}
      </Link>
    </section>
  );
}

function ForAndroid() {
  const { t } = useTranslation();
  return (
    <>
      <Download />
      <section aria-labelledby="app-install" className="space-y-3">
        <h2 id="app-install" className="font-sans text-lg font-semibold">
          {t("site.app.installTitle")}
        </h2>
        <ol className="list-decimal space-y-2 pl-5 text-pretty text-stone-800">
          {STEPS.map((step) => (
            <li key={step}>{t(`site.app.steps.${step}`)}</li>
          ))}
        </ol>
      </section>
      {(["why", "updates"] as const).map((topic) => (
        <section key={topic} aria-labelledby={`app-${topic}`} className="space-y-2">
          <h2 id={`app-${topic}`} className="font-sans text-lg font-semibold">
            {t(`site.app.${topic}Title`)}
          </h2>
          <p className="text-pretty text-stone-800">{t(`site.app.${topic}`)}</p>
        </section>
      ))}
    </>
  );
}

function Download() {
  const { t } = useTranslation();
  const file = useAppFile();
  if (file.failed) {
    return (
      <div role="alert" className="space-y-3">
        <p className="text-red-700">{t("site.app.missing")}</p>
        <button type="button" className="btn-secondary" onClick={file.retry}>
          {t("catalog.retry")}
        </button>
      </div>
    );
  }
  if (!file.address) {
    return (
      <Loading>
        <Box className="h-11 w-56 rounded-lg" />
      </Loading>
    );
  }
  return (
    <div className="space-y-2">
      <a className="btn-primary" href={file.address} download>
        {t("site.app.download")}
      </a>
      <p className="text-sm text-stone-600">{t("site.app.needs")}</p>
      {!/Android/.test(navigator.userAgent) && (
        <p className="text-pretty text-stone-800">
          {t("site.app.onPhone", { address: `${window.location.host}/app` })}
        </p>
      )}
    </div>
  );
}
