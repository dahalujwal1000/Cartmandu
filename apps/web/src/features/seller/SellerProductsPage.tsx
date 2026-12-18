import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import type { ListingView, OfferUpdate, SellerListing } from "../../api/client";
import { FormField } from "../../components/FormField";
import { EmptyState, PageHeader, SkeletonRows, StatusChip } from "../../components/Panel";
import { formatNpr, formatNumber, nprInput } from "../../lib/money";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { ProductImage, mismatched } from "../catalog/ProductImage";
import { useListings, useUpdateListing } from "./api";
import { sellerErrorKey } from "./errors";
import { offerEditSchema, type OfferEditForm } from "./schemas";
import { PhotosEditor } from "./PhotosEditor";
import { StockNote } from "./StockNote";

const VIEWS: ListingView[] = ["all", "low_stock", "hidden"];

/** The seller's listings: search, a low-stock and a hidden view, and inline editing. */
export function SellerProductsPage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const location = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const view = (VIEWS as string[]).includes(params.get("view") ?? "")
    ? (params.get("view") as ListingView)
    : "all";
  const [draft, setDraft] = useState(q);
  const created = (location.state as { created?: string } | null)?.created;
  const [notice] = useState(created ? t("seller.products.created", { name: created }) : null);
  // Drop the one-time "on sale now" state, so a reload or Back does not announce it again.
  useEffect(() => {
    if (created) void navigate(".", { replace: true, state: null, preventScrollReset: true });
  }, [created, navigate]);
  const listings = useListings(q, view);
  const items = listings.data?.pages.flatMap((page) => page.items) ?? [];
  const counts = listings.data?.pages[0]?.counts;

  function show(next: { q?: string; view?: ListingView }) {
    const updated = new URLSearchParams(params);
    if (next.q !== undefined) {
      if (next.q) updated.set("q", next.q);
      else updated.delete("q");
    }
    if (next.view !== undefined) {
      if (next.view === "all") updated.delete("view");
      else updated.set("view", next.view);
    }
    setParams(updated, { replace: true });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={t("seller.products.title")}
        actions={
          <>
            <Link to="/seller/products/new" className="btn-primary">
              {t("seller.products.add")}
            </Link>
            <details className="relative max-sm:max-w-fit">
              <summary className="btn-secondary cursor-pointer">
                {t("seller.quick.tools")} ▾
              </summary>
              <div className="surface absolute right-0 top-full z-20 mt-1 p-2 shadow-md">
                <Link to="/seller/products/import" className="btn-ghost whitespace-nowrap">
                  {t("seller.products.importExport")}
                </Link>
              </div>
            </details>
          </>
        }
      />
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      {/* One toolbar: the views on the left, search on the right; they stack on phones. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label={t("seller.products.viewsLabel")}
          className="flex flex-wrap gap-2"
        >
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => show({ view: v })}
              className="chip"
            >
              {t(`seller.products.views.${v}`)}
              {counts && (
                <span className="money text-sm opacity-75">{formatNumber(counts[v], lang)}</span>
              )}
            </button>
          ))}
        </div>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            show({ q: draft.trim() });
          }}
          className="flex w-full gap-2 sm:w-auto"
        >
          <label htmlFor="listing-search" className="sr-only">
            {t("seller.products.searchLabel")}
          </label>
          <input
            id="listing-search"
            type="search"
            value={draft}
            maxLength={100}
            placeholder={t("seller.products.searchPlaceholder")}
            onChange={(event) => setDraft(event.target.value)}
            className="field min-w-0 flex-1 sm:w-64"
          />
          <button type="submit" className="btn-secondary">
            {t("seller.products.search")}
          </button>
        </form>
      </div>
      {listings.isPending ? (
        <SkeletonRows label={t("common.loading")} rows={5} />
      ) : listings.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(listings.error))}
        </p>
      ) : items.length === 0 ? (
        q || view !== "all" ? (
          <EmptyState title={t("seller.products.noMatches")} />
        ) : (
          <EmptyState
            title={t("seller.products.empty")}
            body={t("seller.products.emptyBody")}
            action={
              <Link to="/seller/products/new" className="btn-primary">
                {t("seller.products.add")}
              </Link>
            }
          />
        )
      ) : (
        // A table in all but name: every row shares the columns, so prices line up.
        <div className="surface @container">
          <div
            aria-hidden="true"
            className="hidden grid-cols-[3rem_minmax(0,1fr)_7rem_7rem_12rem] gap-x-3 rounded-t-xl border-b border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-600 @min-[49rem]:grid"
          >
            <span className="col-span-2">{t("seller.products.title")}</span>
            <span>{t("seller.products.fields.stock")}</span>
            <span className="text-right">{t("seller.products.fields.price")}</span>
          </div>
          <ul className="divide-y divide-stone-100">
            {items.map((item) => (
              <ListingRow key={item.offer_id} item={item} />
            ))}
          </ul>
        </div>
      )}
      {listings.hasNextPage && (
        <button
          type="button"
          disabled={listings.isFetchingNextPage}
          onClick={() => void listings.fetchNextPage()}
          className="btn-secondary max-sm:w-full"
        >
          {t("seller.products.showMore")}
        </button>
      )}
    </div>
  );
}

// A row action: text until hovered, still a 44px target.
const ACTION =
  "inline-flex min-h-11 items-center rounded-lg px-3 text-[0.9375rem] font-semibold text-brand-700 transition-colors duration-150 hover:bg-brand-50 hover:text-brand-800";

function ListingRow({ item }: { item: SellerListing }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [editing, setEditing] = useState<"offer" | "photos" | null>(null);
  const [saved, setSaved] = useState(false);
  const days = { min: item.delivery_days_min, max: item.delivery_days_max };
  const close = (didSave: boolean) => {
    setEditing(null);
    setSaved(didSave);
  };

  return (
    // Up to 1024px: picture and name on top, actions and price under them. Then one line.
    <li className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 @min-[49rem]:grid-cols-[3rem_minmax(0,1fr)_7rem_7rem_12rem]">
      <div className="row-start-1 h-12 w-12 overflow-hidden rounded-lg bg-stone-100 ring-1 ring-stone-200/70 ring-inset">
        <ProductImage image={item.image} size="thumb" className="h-full w-full" />
      </div>
      <div className="col-span-2 row-start-1 min-w-0 @min-[49rem]:col-span-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h2
            lang="en"
            className="line-clamp-2 min-w-0 font-sans text-[0.975rem] leading-snug font-semibold tracking-normal text-stone-900"
          >
            {item.name_en}
          </h2>
          {(!item.image || mismatched(item.image)) && (
            <span className="text-xs font-semibold text-amber-800">{t("catalog.noImage")}</span>
          )}
          {!item.is_active && <StatusChip>{t("seller.products.hidden")}</StatusChip>}
          {saved && (
            <span
              role="status"
              className="text-sm font-semibold whitespace-nowrap text-juniper-700"
            >
              {t("seller.products.saved")}
            </span>
          )}
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-sm text-stone-600">
          <span className="money">{t("seller.products.sku", { sku: item.sku })}</span>

          <span aria-hidden="true" className="max-sm:hidden">
            ·
          </span>
          <span className="max-sm:hidden">
            {item.delivery_fee_paisa === 0
              ? t("seller.products.freeDelivery", days)
              : t("seller.products.delivery", {
                  ...days,
                  fee: formatNpr(item.delivery_fee_paisa, lang),
                })}
            {!item.cod_available && <> · {t("seller.products.noCod")}</>}
          </span>
        </p>
      </div>
      <div className="col-span-2 row-start-2 text-sm @min-[49rem]:col-span-1 @min-[49rem]:col-start-3 @min-[49rem]:row-start-1">
        <StockNote stock={item.stock} low={item.low_stock} />
      </div>
      <p className="money col-start-3 row-start-2 text-right font-bold text-stone-900 @min-[49rem]:col-start-4 @min-[49rem]:row-start-1">
        {formatNpr(item.price_paisa, lang)}
      </p>
      {editing === null && (
        <div className="col-span-full row-start-3 -ml-3 flex flex-wrap items-center @min-[49rem]:col-span-1 @min-[49rem]:col-start-5 @min-[49rem]:row-start-1 @min-[49rem]:ml-0 @min-[49rem]:justify-end">
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setEditing("offer");
            }}
            className={ACTION}
          >
            {t("seller.products.edit")}
            <span lang="en" className="sr-only">
              {" "}
              {item.name_en}
            </span>
          </button>
          {item.can_edit_photos && (
            <button
              type="button"
              onClick={() => {
                setSaved(false);
                setEditing("photos");
              }}
              className={ACTION}
            >
              {t("seller.products.photos")}
              <span lang="en" className="sr-only">
                {" "}
                {item.name_en}
              </span>
            </button>
          )}
          <Link to={`/products/${item.product_slug}`} className={ACTION}>
            {t("seller.products.viewInShop")}
          </Link>
        </div>
      )}
      {editing && (
        <div className="col-span-full row-start-3 @min-[49rem]:row-start-2">
          {editing === "offer" ? (
            <ListingEditor item={item} onClose={close} />
          ) : (
            <PhotosEditor item={item} onClose={close} />
          )}
        </div>
      )}
    </li>
  );
}

function initialForm(item: SellerListing): OfferEditForm {
  return {
    price_paisa: nprInput(item.price_paisa),
    stock: String(item.stock),
    delivery_fee_paisa: nprInput(item.delivery_fee_paisa),
    delivery_days_min: String(item.delivery_days_min),
    delivery_days_max: String(item.delivery_days_max),
    cod_available: item.cod_available,
    is_active: item.is_active,
  };
}

/** Edits price, stock, delivery and visibility in place; only changed fields are sent. */
function ListingEditor({
  item,
  onClose,
}: {
  item: SellerListing;
  onClose: (saved: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const update = useUpdateListing();
  const [form, setForm] = useState<OfferEditForm>(() => initialForm(item));
  const [errors, setErrors] = useState<FieldErrors<OfferEditForm>>({});
  const [unchanged, setUnchanged] = useState(false);

  function set<K extends keyof OfferEditForm>(key: K, value: OfferEditForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setUnchanged(false);
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = offerEditSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    const next = parsed.data;
    const changes: OfferUpdate = {};
    for (const key of Object.keys(next) as (keyof typeof next)[]) {
      if (next[key] !== item[key]) Object.assign(changes, { [key]: next[key] });
    }
    // The MRP rule applies to a new price only, as on the server.
    if (
      changes.price_paisa != null &&
      item.mrp_paisa !== null &&
      changes.price_paisa > item.mrp_paisa
    ) {
      setErrors({ price_paisa: "seller.products.validation.priceAboveMrp" });
      return;
    }
    setErrors({});
    if (Object.keys(changes).length === 0) {
      setUnchanged(true);
      return;
    }
    update.mutate({ offerId: item.offer_id, changes }, { onSuccess: () => onClose(true) });
  }

  const field = (key: keyof OfferEditForm) => ({
    value: form[key] as string,
    error: errors[key] && t(errors[key]!),
    onChange: (event: ChangeEvent<HTMLInputElement>) => set(key, event.target.value),
  });

  return (
    <form noValidate onSubmit={onSubmit} className="mt-3 space-y-4 border-t border-stone-100 pt-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <FormField
          label={t("seller.products.fields.price")}
          inputMode="decimal"
          hint={
            item.mrp_paisa !== null
              ? t("seller.products.mrpLimit", { amount: formatNpr(item.mrp_paisa, i18n.language) })
              : undefined
          }
          {...field("price_paisa")}
        />
        <FormField
          label={t("seller.products.fields.stock")}
          inputMode="numeric"
          {...field("stock")}
        />
        <FormField
          label={t("seller.products.fields.deliveryFee")}
          inputMode="decimal"
          {...field("delivery_fee_paisa")}
        />
        <FormField
          label={t("seller.products.fields.daysMin")}
          inputMode="numeric"
          {...field("delivery_days_min")}
        />
        <FormField
          label={t("seller.products.fields.daysMax")}
          inputMode="numeric"
          {...field("delivery_days_max")}
        />
      </div>
      <div className="flex flex-wrap gap-x-6">
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            checked={form.cod_available}
            onChange={(event) => set("cod_available", event.target.checked)}
          />
          {t("seller.products.fields.cod")}
        </label>
        <label className="flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            checked={form.is_active}
            onChange={(event) => set("is_active", event.target.checked)}
          />
          {t("seller.products.fields.visible")}
        </label>
      </div>
      {unchanged && (
        <p role="status" className="text-sm text-stone-600">
          {t("seller.products.noChanges")}
        </p>
      )}
      {update.isError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {t(sellerErrorKey(update.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={update.isPending} className="btn-primary max-sm:flex-1">
          {update.isPending ? t("seller.products.saving") : t("seller.products.save")}
        </button>
        <button
          type="button"
          onClick={() => onClose(false)}
          className="btn-secondary max-sm:flex-1"
        >
          {t("seller.products.cancel")}
        </button>
      </div>
    </form>
  );
}
