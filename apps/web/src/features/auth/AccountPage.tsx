import { useTranslation } from "react-i18next";

import { AddressBook } from "../checkout/AddressBook";
import { useCurrentUser } from "./api";

export function AccountPage() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();
  if (!user) return null; // RequireRole guarantees a user

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t("account.title")}</h1>
      <dl className="grid gap-3 rounded-lg border border-stone-200 bg-white p-4 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-stone-500">{t("auth.fields.fullName")}</dt>
          <dd className="font-medium">{user.full_name}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">{t("auth.fields.email")}</dt>
          <dd className="font-medium break-all">{user.email}</dd>
        </div>
        <div>
          <dt className="text-sm text-stone-500">{t("auth.fields.accountType")}</dt>
          <dd className="font-medium">{t(`auth.roles.${user.role}`)}</dd>
        </div>
      </dl>
      {user.seller_profile && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <h2 className="font-semibold">{user.seller_profile.business_name}</h2>
          <p className="mt-1 text-sm">
            {t(`account.sellerStatus.${user.seller_profile.verification_status}`)}
          </p>
        </section>
      )}
      {user.role === "buyer" && <AddressBook />}
    </div>
  );
}
