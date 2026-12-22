import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { Address } from "../../api/client";
import { Icon } from "../../components/icons";
import { Box, Loading } from "../../components/Skeletons";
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
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const error = save.error ?? remove.error;
  const busy = save.isPending || remove.isPending;
  function edit(address: Address | "new" | null) {
    setConfirmId(null);
    save.reset();
    remove.reset();
    setEditing(address);
  }

  return (
    <section id="addresses" aria-labelledby="addresses-heading" className="surface">
      <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-4 py-3 md:px-6 md:py-4">
        <div>
          <h2 id="addresses-heading" className="panel-title">
            {t("address.bookTitle")}
          </h2>
          <p className="hidden text-sm text-stone-600 md:block">{t("address.bookHint")}</p>
        </div>
        {editing === null && !addresses.isError && (addresses.data?.length ?? 0) < 10 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => edit("new")}
            className="btn-ghost shrink-0 px-2 text-brand-800 md:btn-secondary"
          >
            <Icon name="plus" className="size-4" />
            <span className="md:hidden">{t("address.shortAdd")}</span>
            <span className="hidden md:inline">{t("address.add")}</span>
          </button>
        )}
      </div>

      <div className="space-y-3 p-4 md:p-6">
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
            onCancel={() => edit(null)}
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
          <Loading>
            <Box className="h-52 rounded-xl lg:w-1/2" />
          </Loading>
        ) : addresses.isError ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-800">
              {t("address.loadError")}
            </p>
            <button
              type="button"
              disabled={addresses.isFetching}
              onClick={() => void addresses.refetch()}
              className="btn-secondary"
            >
              {t("address.retry")}
            </button>
          </div>
        ) : addresses.data.length === 0 ? (
          <p className="text-sm text-stone-600">{t("address.none")}</p>
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {addresses.data.map((address) => (
              <li
                key={address.id}
                className={
                  "flex min-w-0 flex-col gap-3 rounded-xl border p-4 " +
                  (address.is_default ? "border-brand-800" : "border-stone-200")
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-semibold [overflow-wrap:anywhere]">
                    <Icon name="home" className="size-4" />
                    {address.tole || address.municipality}
                  </span>
                  {address.is_default && (
                    <span className="shrink-0 rounded bg-brand-900 px-2 py-0.5 text-xs font-medium text-white">
                      {t("address.default")}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-3 [overflow-wrap:anywhere]">
                  <AddressSummary address={address} />
                  <QualityHints flags={address.quality_flags} />
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3 text-sm [&_button]:min-h-11 max-md:[&_button]:flex-1">
                  {!address.is_default && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        save.mutate({ id: address.id, body: { ...address, is_default: true } })
                      }
                      className="btn-ghost text-brand-700"
                    >
                      {t("address.makeDefault")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => edit(address)}
                    className="btn-ghost md:px-1 max-md:btn-secondary"
                  >
                    {t("address.edit")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-expanded={confirmId === address.id}
                    onClick={() => {
                      remove.reset();
                      setConfirmId(confirmId === address.id ? null : address.id);
                    }}
                    className="btn-ghost text-red-800 hover:bg-red-50 md:px-2 max-md:border max-md:border-stone-300"
                  >
                    {t("address.delete")}
                  </button>
                </div>
                {confirmId === address.id && (
                  <div className="flex w-full flex-wrap items-center gap-2 border-t border-red-100 pt-3">
                    <p role="alert" className="mr-auto text-sm font-medium text-red-800">
                      {t("address.confirmPrompt", { name: address.recipient_name })}
                    </p>
                    <button
                      type="button"
                      disabled={remove.isPending}
                      className="btn-secondary"
                      onClick={() => {
                        remove.reset();
                        setConfirmId(null);
                      }}
                    >
                      {t("common.cancel")}
                    </button>
                    <button
                      type="button"
                      disabled={remove.isPending}
                      className="btn-danger"
                      onClick={() =>
                        remove.mutate(address.id, { onSuccess: () => setConfirmId(null) })
                      }
                    >
                      {t("address.confirmDelete")}
                    </button>
                  </div>
                )}
              </li>
            ))}
            {addresses.data.length < 10 && (
              <li className="hidden md:block">
                <button
                  type="button"
                  className="flex h-full min-h-36 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 p-4 hover:border-brand-700 hover:bg-brand-50/40"
                  disabled={busy}
                  onClick={() => edit("new")}
                >
                  <span className="rounded-full bg-stone-100 p-2">
                    <Icon name="plus" className="size-5" />
                  </span>
                  <span className="font-semibold">{t("address.addAnother")}</span>
                  <span className="text-sm text-stone-600">{t("address.addHint")}</span>
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
    </section>
  );
}
