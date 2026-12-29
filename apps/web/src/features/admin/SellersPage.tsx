import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";

import type { SellerApplication, VerificationStatus } from "../../api/client";
import {
  Avatar,
  EmptyState,
  PageHeader,
  SkeletonRows,
  StatusChip,
  type ChipTone,
} from "../../components/Panel";
import { Icon } from "../../components/icons";
import { formatDateTime } from "../../lib/dates";
import { districtName } from "../../lib/districtName";
import { formatNumber } from "../../lib/money";
import { useDecideSeller, useSellers } from "./api";
import { adminErrorKey } from "./errors";
import { Drawer } from "../../components/Drawer";
import { Records, RecordButton } from "./Records";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
import { REASON_MIN, ReasonField } from "./ReasonField";

const STATUSES: VerificationStatus[] = ["pending", "verified", "rejected"];
const STATUS_TONE: Record<VerificationStatus, ChipTone> = {
  pending: "navy",
  verified: "green",
  rejected: "red",
};

/** Seller applications, oldest first; verify or reject each one (rejecting needs a reason). */
export function SellersPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const status = (STATUSES as string[]).includes(params.get("status") ?? "")
    ? (params.get("status") as VerificationStatus)
    : "pending";
  const q = params.get("q") ?? "";
  const [draft, setDraft] = useState(q);
  const [notice, setNotice] = useState<string | null>(null);
  const sellers = useSellers(status, q);
  const [active, setActive] = useState<string>();
  const first = sellers.data?.pages[0];
  const items = sellers.data?.pages.flatMap((page) => page.items) ?? [];

  function show(next: Record<string, string>) {
    setNotice(null);
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value && !(key === "status" && value === "pending")) merged.set(key, value);
      else merged.delete(key);
    }
    setParams(merged, { replace: true });
  }

  function search(event: FormEvent) {
    event.preventDefault();
    show({ q: draft.trim() });
  }

  return (
    <div className="space-y-5">
      <PageHeader title={t("admin.sellers.title")} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("admin.sellers.statusLabel")}
          className="flex max-w-full flex-wrap gap-2 max-sm:gap-1.5"
        >
          {STATUSES.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => show({ status: value })}
              className="chip max-sm:gap-1 max-sm:px-2.5 max-sm:text-sm"
            >
              {t(`admin.sellers.status.${value}`)}
              {first && (
                <span className="money text-sm opacity-75">
                  {formatNumber(first.counts[value], i18n.language)}
                </span>
              )}
            </button>
          ))}
        </div>
        <form role="search" onSubmit={search} className="flex w-full gap-2 sm:w-auto">
          <label htmlFor="seller-search" className="sr-only">
            {t("admin.sellers.search")}
          </label>
          <input
            id="seller-search"
            type="search"
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t("admin.sellers.searchPlaceholder")}
            className="field min-w-0 flex-1 sm:w-72"
          />
          <button type="submit" className="btn-secondary">
            {t("admin.sellers.searchButton")}
          </button>
        </form>
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {sellers.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={3} />
      ) : sellers.isError ? (
        <p role="alert" className="text-red-700">
          {t(adminErrorKey(sellers.error))}
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          title={q ? t("admin.sellers.noMatch", { q }) : t(`admin.sellers.empty.${status}`)}
        />
      ) : (
        <Records
          file={"sellers-" + status}
          total={first?.total ?? items.length}
          columns={[
            t("admin.ui.shop"),
            t("admin.sellers.district"),
            t("admin.ui.status"),
            t("admin.sellers.registered"),
          ]}
          rows={items.map((s) => [
            s.business_name,
            s.ships_from_district ?? "",
            s.status,
            kathmanduIsoDay(s.registered_at),
          ])}
        >
          {items.map((seller) => (
            <li key={seller.user_id}>
              <RecordButton
                name={seller.business_name}
                open={() => setActive(seller.user_id)}
                subtitle={seller.kyc_document ? seller.full_name : t("admin.sellers.kycNone")}
              >
                <span className="truncate text-stone-600">
                  {seller.ships_from_district
                    ? districtName(seller.ships_from_district, i18n.language)
                    : t("admin.sellers.noDistrict")}
                </span>
                <span>
                  <StatusChip tone={STATUS_TONE[seller.status]}>
                    {t(`admin.sellers.status.${seller.status}`)}
                  </StatusChip>
                </span>
                <span className="text-stone-600 @max-[43rem]:hidden">
                  {formatDay(kathmanduIsoDay(seller.registered_at), i18n.language)}
                </span>
              </RecordButton>
              {active === seller.user_id && (
                <SellerDetails
                  seller={seller}
                  close={() => setActive(undefined)}
                  onDecided={(message) => {
                    setActive(undefined);
                    setNotice(message);
                  }}
                />
              )}
            </li>
          ))}
        </Records>
      )}
      {sellers.hasNextPage && (
        <button
          type="button"
          disabled={sellers.isFetchingNextPage}
          onClick={() => void sellers.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("admin.showMore")}
        </button>
      )}
    </div>
  );
}

function SellerDetails({
  close,
  seller,
  onDecided,
}: {
  close: () => void;
  seller: SellerApplication;
  onDecided: (notice: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const decide = useDecideSeller();
  const [verifying, setVerifying] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [tooShort, setTooShort] = useState(false);
  const formId = useId();

  function verify() {
    decide.mutate(
      { sellerId: seller.user_id, body: { decision: "verified" } },
      {
        onSuccess: () => {
          setVerifying(false);
          onDecided(t("admin.sellers.verified", { name: seller.business_name }));
        },
      },
    );
  }

  function reject(event: FormEvent) {
    event.preventDefault();
    const text = reason.trim();
    if (text.length < REASON_MIN) {
      setTooShort(true);
      return;
    }
    decide.mutate(
      { sellerId: seller.user_id, body: { decision: "rejected", reason: text } },
      {
        onSuccess: (result) =>
          onDecided(
            t("admin.sellers.rejected", {
              name: seller.business_name,
              count: result.listings_hidden,
            }),
          ),
      },
    );
  }

  const facts = [
    { label: t("admin.sellers.pan"), value: seller.pan_vat_number, mono: true },
    {
      label: t("admin.sellers.district"),
      value: seller.ships_from_district
        ? districtName(seller.ships_from_district, lang)
        : t("admin.sellers.noDistrict"),
    },
    // The owner's name only when it says something the business name does not.
    ...(seller.full_name.trim().toLowerCase() !== seller.business_name.trim().toLowerCase()
      ? [{ label: t("admin.sellers.owner"), value: seller.full_name }]
      : []),
    { label: t("admin.sellers.email"), value: seller.email ?? "" },
    ...(seller.phone ? [{ label: t("admin.sellers.phone"), value: seller.phone }] : []),
    { label: t("admin.sellers.registered"), value: formatDateTime(seller.registered_at, lang) },
    {
      label: t("admin.sellers.listings"),
      value: t("admin.sellers.listingCount", {
        count: seller.listings,
        shown: formatNumber(seller.listings_shown, lang),
      }),
    },
  ];

  return (
    <Drawer title={seller.business_name} close={close} busy={decide.isPending}>
      <div className="space-y-5 p-5">
        <div className="space-y-3">
          <Avatar name={seller.business_name} />
          <div className="min-w-0 flex-1 basis-60 space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusChip tone={STATUS_TONE[seller.status]}>
                {t(`admin.sellers.status.${seller.status}`)}
              </StatusChip>
              {!seller.kyc_document && <StatusChip>{t("admin.sellers.kycNone")}</StatusChip>}
            </div>
            <dl className="divide-y divide-stone-100 text-sm">
              {facts.map((fact) => (
                <div key={fact.label} className="flex min-w-0 justify-between gap-x-3 py-3">
                  <dt className="shrink-0 text-stone-500">{fact.label}:</dt>
                  <dd
                    className={`min-w-0 text-right wrap-anywhere text-stone-900 ${fact.mono ? "money" : ""}`}
                  >
                    {fact.value}
                  </dd>
                </div>
              ))}
            </dl>
            {seller.kyc_document && (
              <a
                href={`/api/v1/admin/sellers/${seller.user_id}/kyc-document`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline"
              >
                <Icon name="folder" className="h-[18px] w-[18px]" />
                {t("admin.sellers.kycOpen", {
                  name: seller.business_name,
                  kind:
                    seller.kyc_document.content_type === "application/pdf"
                      ? "PDF"
                      : t("admin.sellers.kycPhoto"),
                })}
              </a>
            )}
          </div>
          {!rejecting && !verifying && (
            <div className="flex w-full flex-wrap gap-2 border-t border-stone-200 pt-4">
              {seller.status !== "verified" && (
                <button
                  type="button"
                  disabled={decide.isPending}
                  onClick={() => setVerifying(true)}
                  className="btn-primary max-sm:flex-1"
                >
                  {decide.isPending ? t("admin.saving") : t("admin.sellers.verify")}
                  <span lang="en" className="sr-only">
                    {" "}
                    {seller.business_name}
                  </span>
                </button>
              )}
              {seller.status !== "rejected" && (
                <button
                  type="button"
                  onClick={() => setRejecting(true)}
                  className="btn px-3 text-red-800 hover:bg-red-50 max-sm:flex-1"
                >
                  {seller.status === "verified"
                    ? t("admin.sellers.revoke")
                    : t("admin.sellers.reject")}
                  <span lang="en" className="sr-only">
                    {" "}
                    {seller.business_name}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
        {verifying && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-stone-50 p-4">
            <p
              role="status"
              className={seller.kyc_document ? "font-medium" : "font-medium text-amber-900"}
            >
              {t(seller.kyc_document ? "admin.sellers.review" : "admin.sellers.reviewMissing", {
                name: seller.business_name,
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={decide.isPending}
                className="btn-secondary max-sm:px-2.5"
                onClick={() => {
                  setVerifying(false);
                  decide.reset();
                }}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                className="btn-primary max-sm:px-2.5"
                onClick={verify}
              >
                {decide.isPending ? t("admin.saving") : t("admin.sellers.confirmVerify")}
              </button>
            </div>
          </div>
        )}
        {decide.isError && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {t(adminErrorKey(decide.error))}
          </p>
        )}
        {rejecting ? (
          <form
            id={formId}
            onSubmit={reject}
            className="space-y-3 rounded-xl bg-stone-50 p-4"
            noValidate
          >
            <ReasonField
              label={t("admin.sellers.rejectReason")}
              hint={t("admin.sellers.rejectHint")}
              value={reason}
              invalid={tooShort}
              onChange={(value) => {
                setReason(value);
                setTooShort(false);
              }}
            />
            {seller.listings_shown > 0 && (
              <p className="text-sm text-pretty text-stone-800">
                {t("admin.sellers.hideWarning", { count: seller.listings_shown })}
              </p>
            )}
            <div className="sticky bottom-0 flex flex-wrap gap-2 bg-stone-50 py-2">
              <button
                type="submit"
                disabled={decide.isPending}
                className="btn-danger max-sm:w-full"
              >
                {decide.isPending ? t("admin.saving") : t("admin.sellers.confirmReject")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRejecting(false);
                  setReason("");
                  decide.reset();
                }}
                className="btn-secondary max-sm:w-full"
              >
                {t("admin.cancel")}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </Drawer>
  );
}
