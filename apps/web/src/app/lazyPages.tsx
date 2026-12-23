import { type ComponentType, lazy, Suspense, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouteError } from "react-router-dom";

import { PageLoading } from "../components/Skeletons";
import { useOnline } from "../hooks/useOnline";
import { loadAfresh } from "../lib/loadAfresh";

/** A page's code did not arrive: no connection, or a new release replaced it. */
class MissingCode extends Error {}

/** Pages from a module that is downloaded when the first of them is opened, or in advance with
 * `fetch`. A page whose code is already here shows at once, without a loading screen. */
export function lazyPages<Name extends string>(load: () => Promise<Record<Name, ComponentType>>) {
  let here: Record<Name, ComponentType> | undefined;
  const fetch = async () => {
    try {
      here = await load();
    } catch (cause) {
      throw new MissingCode("This page's code did not arrive", { cause });
    }
    return here;
  };

  function Page({ name }: { name: Name }) {
    // Decided once: a page must not start over because its code arrived in the meantime.
    const [Content] = useState(
      (): ComponentType =>
        here?.[name] ?? lazy<ComponentType>(async () => ({ default: (await fetch())[name] })),
    );
    return (
      <Suspense fallback={<PageLoading />}>
        <Content />
      </Suspense>
    );
  }

  return Object.assign((name: Name) => <Page key={name} name={name} />, { fetch });
}

/** Stands in for a page that cannot be shown. Missing code is first asked for with a fresh page,
 * as soon as there is a connection. */
export function LoadFailed() {
  const { t } = useTranslation();
  const error = useRouteError();
  const online = useOnline();
  const [starting, setStarting] = useState(error instanceof MissingCode);
  useEffect(() => {
    if (starting && online && !loadAfresh()) setStarting(false);
  }, [starting, online]);

  if (starting) return <PageLoading />;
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
