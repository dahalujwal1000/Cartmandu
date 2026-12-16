import { useState } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import {
  Avatar,
  PageHeader,
  SkeletonRows,
  StatusChip,
  type ChipTone,
} from "../../components/Panel";
import { formatDay } from "../../lib/dates";
import { useCurrentUser } from "../auth/api";
import { cartErrorKey } from "../cart/errors";
import { useAdminUsers, useSetUserActive } from "./api";

const ROLES = ["", "buyer", "seller", "rider", "admin"] as const;
const ROLE_TONE: Record<string, ChipTone> = {
  // Only admins stand out: everyone else is one plain chip.
  admin: "navy",
};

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
      <PageHeader title={t("admin.users.title")} lead={t("admin.users.intro")} />
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="min-w-0 flex-1 space-y-1 text-sm font-medium text-stone-900 sm:max-w-sm">
          <span className="block">{t("admin.users.search")}</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="field w-full font-normal"
          />
        </label>
        <label className="space-y-1 text-sm font-medium text-stone-900">
          <span className="block">{t("admin.users.role")}</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="field font-normal"
          >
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
        <SkeletonRows label={t("common.loading")} rows={6} />
      ) : users.isError ? (
        <p role="alert" className="text-red-700">
          {t(cartErrorKey(users.error))}
        </p>
      ) : (
        <>
          <p className="text-sm text-stone-600">{t("admin.users.count", { count: total })}</p>
          <ul className="surface divide-y divide-stone-100 overflow-hidden">
            {items.map((u) => (
              <li
                key={u.id}
                className={`flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3 sm:px-5 ${
                  u.is_active ? "" : "bg-stone-50"
                }`}
              >
                <Avatar name={u.full_name} />
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold text-stone-900">{u.full_name}</span>
                    {u.business_name && u.business_name !== u.full_name && (
                      <span className="text-stone-600" lang="en">
                        {u.business_name}
                      </span>
                    )}
                    <StatusChip tone={ROLE_TONE[u.role] ?? "neutral"}>
                      {t(`auth.roles.${u.role}`)}
                    </StatusChip>
                    {!u.is_active && (
                      <StatusChip tone="red">{t("admin.users.inactive")}</StatusChip>
                    )}
                  </p>
                  <p className="text-sm break-all text-stone-600">
                    {u.email ?? u.phone} ·{" "}
                    {t("admin.users.joined", {
                      date: formatDay(u.created_at.slice(0, 10), i18n.language),
                    })}
                    {u.role === "admin" &&
                      ` · ${u.two_factor ? t("admin.users.twoFactorOn") : t("admin.users.twoFactorOff")}`}
                  </p>
                </div>
                {u.id !== me?.id && (
                  <button
                    type="button"
                    disabled={change.isPending}
                    onClick={() => toggle(u.id, !u.is_active, u.full_name)}
                    className={`btn px-3 ${
                      u.is_active
                        ? "text-stone-600 hover:bg-red-50 hover:text-red-800"
                        : "text-brand-700 hover:bg-brand-50"
                    }`}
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
              className="btn-secondary max-sm:w-full"
            >
              {t("admin.users.more")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
