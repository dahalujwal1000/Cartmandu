import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import type { ListingView, OfferUpdate, SellerListing } from "../../api/client";
import { FormField } from "../../components/FormField";
import { formatNpr, formatNumber, nprInput } from "../../lib/money";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { ProductImage } from "../catalog/ProductImage";
import { useListings, useUpdateListing } from "./api";
import { sellerErrorKey } from "./errors";
import { offerEditSchema, type OfferEditForm } from "./schemas";
import { PhotosEditor } from "./PhotosEditor";
import { StockNote } from "./StockNote";

const VIEWS: ListingView[] = ["all", "low_stock", "hidden"];

function chip(active: boolean) {
  return `inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-[0.95rem] ${
    active
      ? "border-brand-800 bg-brand-800 font-medium text-white"
      : "border-stone-300 bg-white text-stone-800 hover:border-brand-600 hover:text-brand-800"
  }`;
}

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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("seller.products.title")}
        </h1>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Link to="/seller/products/new" className="btn-primary max-sm:w-full">
            {t("seller.products.add")}
          </Link>
          <Link to="/seller/products/import" className="btn-secondary max-sm:w-full">
            {t("seller.products.importExport")}
          </Link>
        </div>
      </div>
      {notice && (
        <p role="status" className="rounded-xl bg-juniper-50 px-4 py-3 text-juniper-800">
          {notice}
        </p>
      )}
      <div className="space-y-3">
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            show({ q: draft.trim() });
          }}
          className="flex gap-2"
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
            className="field"
          />
          <button type="submit" className="btn-secondary">
            {t("seller.products.search")}
          </button>
        </form>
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
              className={chip(view === v)}
            >
              {t(`seller.products.views.${v}`)}
              {counts && <span className="money">{formatNumber(counts[v], lang)}</span>}
            </button>
          ))}
        </div>
      </div>
      {listings.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : listings.isError ? (
        <p role="alert" className="text-red-700">
          {t(sellerErrorKey(listings.error))}
        </p>
      ) : items.length === 0 ? (
        <p className="surface px-6 py-10 text-center text-stone-600">
          {q || view !== "all" ? t("seller.products.noMatches") : t("seller.products.empty")}
        </p>
      ) : (
        <ul className="surface divide-y divide-stone-100">
          {items.map((item) => (
            <ListingRow key={item.offer_id} item={item} />
          ))}
        </ul>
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

function ListingRow({ item }: { item: SellerListing }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [editing, setEditing] = useState<"offer" | "photos" | null>(null);
  const [saved, setSaved] = useState(false);
  const days = { min: item.delivery_days_min, max: item.delivery_days_max };

  return (
    <li className="p-4 sm:p-5">
      <div className="flex gap-3 sm:gap-4">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-stone-100">
          <ProductImage image={item.image} size="thumb" className="h-full w-full" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
            <h2 lang="en" className="font-sans text-base font-semibold tracking-normal">
              {item.name_en}
            </h2>
            <p className="money font-display text-lg font-semibold">
              {formatNpr(item.price_paisa, lang)}
            </p>
          </div>
          <p className="flex flex-wrap gap-x-2 text-sm text-stone-600">
            <span>{t("seller.products.sku", { sku: item.sku })}</span>
            <span aria-hidden="true">·</span>
            <StockNote stock={item.stock} low={item.low_stock} />
          </p>
          <p className="text-sm text-stone-600">
            {item.delivery_fee_paisa === 0
              ? t("seller.products.freeDelivery", days)
              : t("seller.products.delivery", {
                  ...days,
                  fee: formatNpr(item.delivery_fee_paisa, lang),
                })}
            {!item.cod_available && <> · {t("seller.products.noCod")}</>}
          </p>
          {!item.is_active && (
            <p>
              <span className="inline-flex rounded-full bg-stone-200 px-2.5 py-0.5 text-sm font-medium text-stone-800">
                {t("seller.products.hidden")}
              </span>
            </p>
          )}
        </div>
      </div>
      {editing === "offer" ? (
        <ListingEditor
          item={item}
          onClose={(didSave) => {
            setEditing(null);
            setSaved(didSave);
          }}
        />
      ) : editing === "photos" ? (
        <PhotosEditor
          item={item}
          onClose={(didSave) => {
            setEditing(null);
            setSaved(didSave);
          }}
        />
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 sm:pl-20">
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setEditing("offer");
            }}
            className="btn-secondary"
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
              className="btn-secondary"
            >
              {t("seller.products.photos")}
              <span lang="en" className="sr-only">
                {" "}
                {item.name_en}
              </span>
            </button>
          )}
          <Link
            to={`/products/${item.product_slug}`}
            className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-brand-700 underline"
          >
            {t("seller.products.viewInShop")}
          </Link>
          {saved && (
            <span role="status" className="text-[0.95rem] font-medium text-juniper-700">
              {t("seller.products.saved")}
            </span>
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
    <form noValidate onSubmit={onSubmit} className="mt-4 space-y-4 border-t border-stone-100 pt-4">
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
