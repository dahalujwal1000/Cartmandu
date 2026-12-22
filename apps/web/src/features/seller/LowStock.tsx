import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import type { SellerDashboard, SellerListing } from "../../api/client";
import { Icon } from "../../components/icons";
import { OptionText } from "../../components/OptionText";
import { nameWithOption } from "../../lib/options";
import { useUpdateListing } from "./api";
import { sellerErrorKey } from "./errors";
import { quantitySchema } from "./schemas";
import { StockNote } from "./StockNote";

/** What is nearly sold out, with its stock to change on the spot. */
export function LowStock({ dashboard, first }: { dashboard: SellerDashboard; first: boolean }) {
  const [editing, setEditing] = useState<string>();
  const [notice, setNotice] = useState("");
  const { t } = useTranslation();
  const { low_stock: items, listings } = dashboard;
  const named = (item: SellerListing) => nameWithOption(item.name_en, item.variant_attributes, t);

  return (
    <section
      aria-labelledby="low-stock"
      className={`surface space-y-3 p-4 sm:p-5 ${first ? "max-lg:order-first" : ""}`}
    >
      <h2 id="low-stock" className="panel-title">
        {t("seller.overview.lowStock")}
      </h2>
      {notice && (
        <p role="status" className="text-sm text-juniper-800">
          {notice}
        </p>
      )}
      {items.length === 0 ? (
        <p className="text-stone-600">{t("seller.overview.noLowStock")}</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((item) => (
            <li key={item.offer_id}>
              <button
                type="button"
                aria-expanded={editing === item.offer_id}
                title={t("seller.quick.edit", { name: named(item) })}
                onClick={() => {
                  setNotice("");
                  setEditing(editing === item.offer_id ? undefined : item.offer_id);
                }}
                className="flex min-h-12 w-full items-center gap-2 py-3 text-left hover:text-brand-700"
              >
                <span className="min-w-0 flex-1">
                  <span lang="en" className="line-clamp-2 font-medium text-stone-900">
                    {item.name_en}
                  </span>{" "}
                  <OptionText
                    attributes={item.variant_attributes}
                    className="block text-sm font-semibold text-stone-700"
                  />
                </span>
                <StockNote stock={item.stock} low={item.low_stock} />
                <Icon name="edit" className="size-4 text-brand-700" />
              </button>
              {editing === item.offer_id && (
                <QuantityEditor
                  item={item}
                  close={() => setEditing(undefined)}
                  saved={() => {
                    setEditing(undefined);
                    setNotice(t("seller.quick.saved", { name: named(item) }));
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {dashboard.restock_alerts > 0 && (
        <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
          <Link to="/seller/restock" className="font-semibold underline">
            {t("seller.overview.restockAlerts", { count: dashboard.restock_alerts })}
          </Link>
        </p>
      )}
      {listings.low_stock > 0 && (
        <Link to="/seller/products?view=low_stock" className="btn-secondary w-full">
          {t("seller.overview.updateStock")}
        </Link>
      )}
    </section>
  );
}

function QuantityEditor({
  item,
  close,
  saved,
}: {
  item: SellerListing;
  close: () => void;
  saved: () => void;
}) {
  const { t } = useTranslation();
  const update = useUpdateListing();
  const [value, setValue] = useState(String(item.stock));
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      className="space-y-2 pb-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (update.isPending) return;
        const result = quantitySchema.safeParse(value);
        if (!result.success) {
          setInvalid(true);
          return;
        }
        if (result.data === item.stock) {
          close();
          return;
        }
        update.mutate(
          { offerId: item.offer_id, changes: { stock: result.data } },
          { onSuccess: saved },
        );
      }}
    >
      <label className="block text-sm font-medium">
        {t("seller.products.fields.stock")}
        <input
          className="field"
          inputMode="numeric"
          value={value}
          disabled={update.isPending}
          aria-invalid={invalid}
          onChange={(event) => {
            setInvalid(false);
            setValue(event.target.value);
          }}
        />
      </label>
      {invalid && (
        <p role="alert" className="text-sm text-red-700">
          {t("seller.products.validation.stock")}
        </p>
      )}
      {update.isError && (
        <p role="alert" className="text-sm text-red-700">
          {t(sellerErrorKey(update.error))}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary" disabled={update.isPending}>
          {t("seller.quick.save")}
        </button>
        <button type="button" className="btn-secondary" disabled={update.isPending} onClick={close}>
          {t("common.cancel")}
        </button>
      </div>
    </form>
  );
}
