import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "../../components/Panel";
import { cartErrorKey } from "../cart/errors";
import { useSellerDisputes, useSellerReturns } from "./api";
import { DisputeRow } from "./DisputeRow";
import { ReturnRow } from "./ReturnRow";

type IssueList = ReturnType<typeof useSellerReturns>;
const rows = (list: IssueList) => list.data?.pages.flatMap((page) => page.items) ?? [];

/** Return requests on my orders and open disputes, longest waiting first (ADR 0022). */
export function SellerReturnsPage() {
  const { t } = useTranslation();
  const returns = useSellerReturns();
  const disputes = useSellerDisputes();
  const waiting = rows(returns);
  const [notice, setNotice] = useState<string | null>(null);
  const said = useRef<HTMLParagraphElement>(null);
  // The decided case is gone, and with it the button that was pressed. It may have been far down.
  useEffect(() => {
    if (notice) said.current?.focus();
  }, [notice]);

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="page-title">{t("seller.returns.title")}</h1>
        <p className="page-lead">{t("seller.returns.intro")}</p>
      </div>
      {notice && (
        <p
          ref={said}
          role="status"
          tabIndex={-1}
          className="scroll-mt-24 rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800"
        >
          {notice}
        </p>
      )}
      {returns.isPending ? (
        <div aria-busy="true" className="h-28 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : (
        <>
          {waiting.length > 0 ? (
            <section aria-labelledby="waiting" className="space-y-3">
              <h2 id="waiting" className="panel-title">
                {t("seller.returns.waiting")}
              </h2>
              <ul className="space-y-3">
                {waiting.map((item) => (
                  <ReturnRow key={item.id} item={item} onNotice={setNotice} />
                ))}
              </ul>
              <ListEnd list={returns} />
            </section>
          ) : returns.isError ? (
            <ListEnd list={returns} />
          ) : (
            <EmptyState title={t("seller.returns.none")} />
          )}
          <Disputes list={disputes} />
        </>
      )}
    </div>
  );
}

function Disputes({ list }: { list: IssueList }) {
  const { t } = useTranslation();
  const items = rows(list);
  if (items.length === 0) return <ListEnd list={list} />;
  return (
    <section aria-labelledby="disputes" className="space-y-3">
      <div className="space-y-1">
        <h2 id="disputes" className="panel-title">
          {t("seller.returns.disputes")}
        </h2>
        <p className="text-sm text-pretty text-stone-600">{t("seller.returns.disputesBody")}</p>
      </div>
      <ul className="space-y-3">
        {items.map((item) => (
          <DisputeRow key={item.id} item={item} />
        ))}
      </ul>
      <ListEnd list={list} />
    </section>
  );
}

/** The next page, and what went wrong if one did not come. The rows already here stay. */
function ListEnd({ list }: { list: IssueList }) {
  const { t } = useTranslation();
  return (
    <>
      {list.isError && (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(list.error))}
        </p>
      )}
      {list.hasNextPage && (
        <button
          type="button"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("seller.payouts.showMore")}
        </button>
      )}
    </>
  );
}
