import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { AddressBook } from "../checkout/AddressBook";
import { useCurrentUser, useLogout } from "./api";

export function AccountPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const logout = useLogout();
  if (!user) return null; // RequireRole guarantees a user

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t("account.title")}</h1>
        <button
          type="button"
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/") })}
          className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 hover:border-stone-400 hover:text-stone-900 disabled:opacity-60"
        >
          {t("auth.logout")}
        </button>
      </div>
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
      {user.role === "rider" && (
        <WorkCard to="/rider" title={t("rider.title")} body={t("rider.cardBody")} />
      )}
      {user.role === "seller" && (
        <WorkCard to="/seller/orders" title={t("seller.ordersTitle")} body={t("seller.cardBody")} />
      )}
      {user.role === "buyer" && (
        <Link
          to="/orders"
          className="flex items-center justify-between gap-4 rounded-lg border border-stone-200 bg-white p-4 hover:border-brand-600"
        >
          <span>
            <span className="block font-semibold">{t("account.myOrders")}</span>
            <span className="block text-sm text-stone-600">{t("account.myOrdersBody")}</span>
          </span>
        </Link>
      )}
      {user.role === "buyer" && <AddressBook />}
    </div>
  );
}

function WorkCard({ to, title, body }: { to: string; title: string; body: string }) {
  return (
    <Link
      to={to}
      className="block rounded-lg border border-stone-200 bg-white p-4 hover:border-brand-600"
    >
      <span className="block font-semibold">{title}</span>
      <span className="block text-sm text-stone-600">{body}</span>
    </Link>
  );
}
