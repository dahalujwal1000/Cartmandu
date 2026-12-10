import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import { formatDay } from "../../lib/dates";
import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { useAdminUsers, useSetUserActive } from "./api";

const ROLES = ["", "buyer", "seller", "rider", "admin"] as const;

/** Accounts: search, filter by role, deactivate or reactivate with a reason (M10a). */
export function UsersPage() {
  const { t, i18n } = useTranslation();
  const me = useCurrentUser().data;
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<string>("");
  const users = useAdminUsers(search, role);
  const change = useSetUserActive();
  const items = users.data?.pages.flatMap((p) => p.items) ?? [];
  const total = users.data?.pages[0]?.total ?? 0;

  function toggle(id: string, active: boolean, name: string) {
    const reason = window.prompt(
      t(active ? "admin.users.reactivateReason" : "admin.users.deactivateReason", { name }),
    );
    if (reason && reason.trim().length >= 3) change.mutate({ id, active, reason: reason.trim() });
  }

  const changeError =
    change.error instanceof ApiError &&
    ["cannot_deactivate_self", "last_admin"].includes(change.error.problem.code)
      ? t(`admin.users.errors.${change.error.problem.code}`)
      : change.error
        ? t(cartErrorKey(change.error))
        : null;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-[1.85rem] leading-tight font-semibold sm:text-4xl">
          {t("admin.users.title")}
        </h1>
        <p className="max-w-[65ch] text-pretty text-stone-700">{t("admin.users.intro")}</p>
      </div>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="space-y-1 text-sm">
          <span className="block">{t("admin.users.search")}</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} className="field w-64" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block">{t("admin.users.role")}</span>
          <select value={role} onChange={(e) => setRole(e.target.value)} className="field">
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r ? t(`auth.roles.${r}`) : t("admin.users.allRoles")}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn-secondary">
          {t("admin.users.find")}
        </button>
      </form>
      {changeError && (
        <p role="alert" className="text-sm text-red-700">
          {changeError}
        </p>
      )}
      {users.isPending ? (
        <div aria-busy="true" className="h-40 animate-pulse rounded-xl bg-stone-200">
          <p className="sr-only">{t("common.loading")}</p>
        </div>
      ) : users.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(users.error))}
        </p>
      ) : (
        <>
          <p className="text-sm text-stone-600">{t("admin.users.count", { count: total })}</p>
          <ul className="surface divide-y divide-stone-100">
            {items.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium">
                    {u.full_name}
                    {u.business_name && (
                      <span className="text-stone-600" lang="en">
                        {" "}
                        · {u.business_name}
                      </span>
                    )}
                  </p>
                  <p className="text-sm break-all text-stone-600">
                    {u.email ?? u.phone} · {t(`auth.roles.${u.role}`)} ·{" "}
                    {t("admin.users.joined", {
                      date: formatDay(u.created_at.slice(0, 10), i18n.language),
                    })}
                    {u.role === "admin" &&
                      ` · ${u.two_factor ? t("admin.users.twoFactorOn") : t("admin.users.twoFactorOff")}`}
                  </p>
                  {!u.is_active && (
                    <p className="text-sm font-semibold text-madder-700">
                      {t("admin.users.inactive")}
                    </p>
                  )}
                </div>
                {u.id !== me?.id && (
                  <button
                    type="button"
                    disabled={change.isPending}
                    onClick={() => toggle(u.id, !u.is_active, u.full_name)}
                    className="btn-secondary"
                  >
                    {u.is_active ? t("admin.users.deactivate") : t("admin.users.reactivate")}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {users.hasNextPage && (
            <button
              type="button"
              onClick={() => void users.fetchNextPage()}
              className="btn-secondary"
            >
              {t("admin.users.more")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
