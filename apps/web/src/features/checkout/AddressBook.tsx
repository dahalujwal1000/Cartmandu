import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Address } from "../../api/client";
import { cartErrorKey } from "../cart/errors";
import { useAddresses, useDeleteAddress, useSaveAddress } from "./api";
import { toFormValues } from "./addressSchema";
import { AddressForm } from "./AddressForm";
import { AddressSummary } from "./AddressSummary";
import { QualityHints } from "./QualityHints";

/** Saved addresses on the account page: add, edit, make default, delete. */
export function AddressBook() {
  const { t } = useTranslation();
  const addresses = useAddresses(true);
  const save = useSaveAddress();
  const remove = useDeleteAddress();
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const error = save.error ?? remove.error;

  return (
    <section
      id="addresses"
      aria-labelledby="addresses-heading"
      className="surface scroll-mt-24 space-y-4 p-5 sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="addresses-heading" className="panel-title">
          {t("address.bookTitle")}
        </h2>
        {editing === null && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="text-sm font-medium text-brand-700 underline"
          >
            {t("address.add")}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {t(cartErrorKey(error))}
        </p>
      )}

      {editing !== null ? (
        <AddressForm
          key={editing === "new" ? "new" : editing.id}
          initial={editing === "new" ? undefined : toFormValues(editing)}
          submitLabel={t("address.save")}
          busy={save.isPending}
          onCancel={() => setEditing(null)}
          onSubmit={(body) =>
            save.mutate(
              {
                id: editing === "new" ? undefined : editing.id,
                body: { ...body, is_default: editing !== "new" && editing.is_default },
              },
              { onSuccess: () => setEditing(null) },
            )
          }
        />
      ) : addresses.isPending ? (
        <p aria-busy="true">{t("common.loading")}</p>
      ) : (addresses.data ?? []).length === 0 ? (
        <p className="text-sm text-stone-600">{t("address.none")}</p>
      ) : (
        <ul className="divide-y divide-stone-100 border-t border-stone-100">
          {(addresses.data ?? []).map((address) => (
            <li key={address.id} className="space-y-2 pt-3.5 pb-1 [&:not(:last-child)]:pb-3.5">
              <AddressSummary address={address} />
              <QualityHints flags={address.quality_flags} />
              <div className="flex flex-wrap items-center gap-x-4 text-sm [&_button]:min-h-11">
                {address.is_default ? (
                  <span className="font-medium text-brand-700">{t("address.default")}</span>
                ) : (
                  <button
                    type="button"
                    disabled={save.isPending}
                    onClick={() =>
                      save.mutate({ id: address.id, body: { ...address, is_default: true } })
                    }
                    className="text-brand-700 underline"
                  >
                    {t("address.makeDefault")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditing(address)}
                  className="text-stone-700 underline"
                >
                  {t("address.edit")}
                </button>
                <button
                  type="button"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(address.id)}
                  className="text-stone-700 underline hover:text-red-700"
                >
                  {t("address.delete")}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
