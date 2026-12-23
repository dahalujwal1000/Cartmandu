import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { ApiError } from "../../api/client";
import { FormField } from "../../components/FormField";
import { useCurrentUser } from "../auth/api";
import { fieldErrors, type FieldErrors } from "../auth/schemas";
import { type Photo, usePhotoOnItsWay } from "../media/api";
import { PhotoPicker } from "../media/PhotoPicker";
import { useCreateListing } from "./api";
import { CategorySelect } from "./CategorySelect";
import { sellerErrorKey } from "./errors";
import { FindProduct } from "./FindProduct";
import { EMPTY, readDraft, writeDraft, type NewListingDraft } from "./newListingDraft";
import { newListingSchema, sizedListingSchema, type NewListingForm } from "./schemas";
import { readSizes, SizesField } from "./SizesField";
import { comesInSizes } from "./usualSizes";

/** A product the catalogue does not have yet, with the seller's offer for it. */
export function NewListingPage() {
  const { t } = useTranslation();
  const [existing, setExisting] = useState(false);
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const create = useCreateListing();
  const draftKey = `cartmandu.new-product.${user?.id ?? ""}`;
  const [form, setForm] = useState<NewListingDraft>(() => readDraft(draftKey) ?? EMPTY);
  const [restored, setRestored] = useState(form !== EMPTY);
  useEffect(() => writeDraft(draftKey, form), [draftKey, form]);
  const [errors, setErrors] = useState<FieldErrors<NewListingForm>>({});
  const [asked, setAsked] = useState(false);
  const photoOnItsWay = usePhotoOnItsWay();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const sized = form.sized ?? comesInSizes(form.category);
  const verified = user?.seller_profile?.verification_status === "verified";

  function set<K extends keyof NewListingDraft>(key: K, value: NewListingDraft[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setAsked(true);
    const parsed = (sized ? sizedListingSchema : newListingSchema).safeParse(form);
    const sizes = sized ? readSizes(form.sizes) : [];
    setErrors(parsed.success ? {} : fieldErrors(parsed.error));
    if (!parsed.success || !sizes) return;
    const { name_ne, brand, description, sku, ...rest } = parsed.data;
    create.mutate(
      {
        ...rest,
        ...(sized && { sizes }),
        name_ne: name_ne || null,
        brand: brand || null,
        description: description || null,
        sku: sku || null,
        photo_ids: photos.map((p) => p.id),
      },
      {
        onSuccess: (item) => {
          writeDraft(draftKey, EMPTY);
          navigate("/seller/products", { state: { created: item.name_en } });
        },
        // Point at the field the server refused, not only at the bottom of a long form.
        onError: (error) => {
          const code = error instanceof ApiError ? error.problem.code : "";
          if (code === "sku_taken") setErrors({ sku: "seller.errors.skuTaken" });
          if (code === "category_not_found") setErrors({ category: "seller.errors.categoryGone" });
          if (code === "price_above_mrp") setErrors({ price_paisa: "seller.errors.priceAboveMrp" });
        },
      },
    );
  }

  const text = (key: keyof NewListingForm) => ({
    value: form[key] as string,
    error: errors[key] && t(errors[key]!),
    onChange: (event: ChangeEvent<HTMLInputElement>) => set(key, event.target.value),
  });

  return (
    <div className="max-w-2xl space-y-5">
      <Link
        to="/seller/products"
        className="inline-flex min-h-11 items-center text-[0.95rem] font-medium text-brand-700 underline"
      >
        {t("seller.newProduct.back")}
      </Link>
      <div className="space-y-2">
        <h1 className="page-title">{t("seller.newProduct.title")}</h1>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button
            type="button"
            className="chip max-sm:whitespace-normal max-sm:py-2 max-sm:leading-tight"
            aria-pressed={!existing}
            onClick={() => setExisting(false)}
          >
            {t("seller.quick.create")}
          </button>
          <button
            type="button"
            className="chip max-sm:whitespace-normal max-sm:py-2 max-sm:leading-tight"
            aria-pressed={existing}
            onClick={() => setExisting(true)}
          >
            {t("seller.quick.find")}
          </button>
        </div>
      </div>
      {existing && <FindProduct />}
      {restored && !existing && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-x-4 rounded-xl bg-brand-50 px-4 py-2 text-brand-900"
        >
          {t("seller.newProduct.draftBack")}
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setForm(EMPTY);
              setErrors({});
              setAsked(false);
              setRestored(false);
            }}
          >
            {t("seller.newProduct.draftClear")}
          </button>
        </div>
      )}
      <form
        hidden={existing}
        noValidate
        onSubmit={onSubmit}
        className="surface space-y-6 p-4 sm:p-6"
      >
        <fieldset className="space-y-4">
          <legend className="panel-title mb-3">{t("seller.newProduct.productDetails")}</legend>
          <FormField label={t("seller.products.fields.nameEn")} lang="en" {...text("name_en")} />
          <FormField label={t("seller.products.fields.nameNe")} lang="ne" {...text("name_ne")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t("seller.products.fields.brand")} {...text("brand")} />
            <CategorySelect
              value={form.category}
              error={errors.category && t(errors.category)}
              onChange={(value) => set("category", value)}
            />
          </div>
          <TextArea
            label={t("seller.products.fields.description")}
            hint={t("seller.newProduct.descriptionHint")}
            value={form.description}
            onChange={(value) => set("description", value)}
          />
          <FormField
            label={t("seller.products.fields.sku")}
            hint={t("seller.newProduct.skuHint")}
            autoCapitalize="characters"
            spellCheck={false}
            {...text("sku")}
          />
        </fieldset>
        <hr className="border-stone-200" />
        <fieldset className="space-y-4">
          <legend className="panel-title mb-3">{t("seller.newProduct.offerDetails")}</legend>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <FormField
              label={t("seller.products.fields.price")}
              inputMode="decimal"
              {...text("price_paisa")}
            />
            <FormField
              label={t("seller.products.fields.mrpOptional")}
              inputMode="decimal"
              hint={t("seller.newProduct.mrpHint")}
              {...text("mrp_paisa")}
            />
            <FormField
              label={t("seller.products.fields.deliveryFee")}
              inputMode="decimal"
              {...text("delivery_fee_paisa")}
            />
            <FormField
              label={t("seller.products.fields.daysMin")}
              inputMode="numeric"
              {...text("delivery_days_min")}
            />
            <FormField
              label={t("seller.products.fields.daysMax")}
              inputMode="numeric"
              {...text("delivery_days_max")}
            />
          </div>
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              checked={form.cod_available}
              onChange={(event) => set("cod_available", event.target.checked)}
            />
            {t("seller.products.fields.cod")}
          </label>
        </fieldset>
        <hr className="border-stone-200" />
        <fieldset className="space-y-4">
          <legend className="panel-title mb-3">{t("seller.sizes.stock")}</legend>
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              checked={sized}
              onChange={(event) => set("sized", event.target.checked)}
            />
            {t("seller.sizes.comesIn")}
          </label>
          {sized ? (
            <SizesField
              category={form.category}
              value={form.sizes}
              asked={asked}
              onChange={(sizes) => set("sizes", sizes)}
            />
          ) : (
            <div className="max-w-40">
              <FormField
                label={t("seller.products.fields.stock")}
                inputMode="numeric"
                {...text("stock")}
              />
            </div>
          )}
        </fieldset>
        <hr className="border-stone-200" />
        <PhotoPicker
          target="product"
          max={8}
          value={photos}
          onChange={setPhotos}
          label={t("seller.newProduct.photos")}
        />
        {create.isError && Object.keys(errors).length === 0 && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {t(sellerErrorKey(create.error))}
          </p>
        )}
        <button
          type="submit"
          disabled={create.isPending || photoOnItsWay || !verified}
          className="btn-primary max-sm:w-full"
        >
          {create.isPending ? t("seller.newProduct.submitting") : t("seller.newProduct.submit")}
        </button>
      </form>
    </div>
  );
}

function TextArea({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        lang="en"
        rows={4}
        maxLength={4000}
        value={value}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        className="field py-2"
      />
      <p id={`${id}-hint`} className="text-xs text-stone-500">
        {hint}
      </p>
    </div>
  );
}
