import { type ComponentType, lazy } from "react";
import { useTranslation } from "react-i18next";

/** Pages from a module that is downloaded when the first of them is opened. */
export function lazyPages<Name extends string>(load: () => Promise<Record<Name, ComponentType>>) {
  return (name: Name) => {
    const Page = lazy<ComponentType>(async () => ({ default: (await load())[name] }));
    return <Page />;
  };
}

/** The page's code did not arrive (no connection, or a new release replaced it): load afresh. */
export function LoadFailed() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="surface flex flex-col items-center gap-3 px-6 py-10 text-center">
      <h1 className="text-3xl font-semibold text-balance text-stone-900">
        {t("common.loadFailed.title")}
      </h1>
      <p className="max-w-[45ch] text-pretty text-stone-700">{t("common.loadFailed.hint")}</p>
      <button type="button" className="btn-primary mt-1" onClick={() => window.location.reload()}>
        {t("common.retry")}
      </button>
    </div>
  );
}
