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
import { Drawer } from "../../components/Drawer";
import { Records, RecordButton } from "./Records";
import { formatDay, kathmanduIsoDay } from "../../lib/dates";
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

  const [selected, setSelected] = useState<string>();
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState(false);
  const account = items.find((u) => u.id === selected);
  function close() {
    setSelected(undefined);
    setReason("");
    setInvalid(false);
    change.reset();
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
      <PageHeader title={t("admin.users.title")} />
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="min-w-0 flex-1 space-y-1 max-sm:basis-full text-sm font-medium text-stone-900 sm:max-w-sm">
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
      {notice && (
        <p role="status" className="text-juniper-800">
          {notice}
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
          <Records
            file="accounts"
            total={total}
            columns={[
              t("admin.ui.user"),
              t("admin.users.role"),
              t("admin.ui.status"),
              t("admin.ui.joined"),
            ]}
            rows={items.map((u) => [
              u.full_name,
              u.role,
              u.is_active ? "active" : "inactive",
              kathmanduIsoDay(u.created_at),
            ])}
          >
            {items.map((u) => (
              <li key={u.id}>
                <RecordButton
                  name={u.full_name}
                  subtitle={u.email ?? u.phone ?? ""}
                  open={() => {
                    setNotice("");
                    setSelected(u.id);
                  }}
                >
                  <span>{t(`auth.roles.${u.role}`)}</span>
                  <span>
                    <StatusChip tone={u.is_active ? "green" : "red"}>
                      {t(u.is_active ? "admin.ui.active" : "admin.users.inactive")}
                    </StatusChip>
                  </span>
                  <span className="text-stone-600 @max-[43rem]:hidden">
                    {formatDay(kathmanduIsoDay(u.created_at), i18n.language)}
                  </span>
                </RecordButton>
              </li>
            ))}
          </Records>
          {account && (
            <Drawer title={account.full_name} busy={change.isPending} close={close}>
              <div className="space-y-5 p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={account.full_name} />
                  <StatusChip tone={ROLE_TONE[account.role] ?? "neutral"}>
                    {t(`auth.roles.${account.role}`)}
                  </StatusChip>
                  {!account.is_active && (
                    <StatusChip tone="red">{t("admin.users.inactive")}</StatusChip>
                  )}
                </div>
                <div className="space-y-2 wrap-anywhere">
                  {account.business_name && <p>{account.business_name}</p>}
                  <p>{account.email}</p>
                  <p>{account.phone}</p>
                  <p>
                    {t("admin.users.joined", {
                      date: formatDay(kathmanduIsoDay(account.created_at), i18n.language),
                    })}
                  </p>
                  {account.role === "admin" && (
                    <p>
                      {t(
                        account.two_factor ? "admin.users.twoFactorOn" : "admin.users.twoFactorOff",
                      )}
                    </p>
                  )}
                </div>
                {account.id !== me?.id && (
                  <form
                    className="space-y-4 border-t border-stone-200 pt-5"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (change.isPending) return;
                      if (reason.trim().length < 3) {
                        setInvalid(true);
                        return;
                      }
                      change.mutate(
                        { id: account.id, active: !account.is_active, reason: reason.trim() },
                        {
                          onSuccess: () => {
                            setNotice(t("admin.ui.updated", { name: account.full_name }));
                            close();
                          },
                        },
                      );
                    }}
                  >
                    <label className="block space-y-2 font-medium">
                      <span>
                        {t(
                          account.is_active
                            ? "admin.users.deactivateReason"
                            : "admin.users.reactivateReason",
                          { name: account.full_name },
                        )}
                      </span>
                      <textarea
                        className="field font-normal"
                        rows={4}
                        maxLength={500}
                        value={reason}
                        aria-invalid={invalid}
                        onChange={(e) => {
                          setReason(e.target.value);
                          setInvalid(false);
                        }}
                      />
                    </label>
                    {invalid && (
                      <p role="alert" className="text-red-700">
                        {t("admin.ui.short")}
                      </p>
                    )}
                    {changeError && (
                      <p role="alert" className="text-red-700">
                        {changeError}
                      </p>
                    )}
                    {account.is_active && (
                      <p className="text-sm text-stone-600">{t("admin.users.intro")}</p>
                    )}
                    <div className="sticky bottom-0 flex flex-wrap gap-2 bg-white py-3">
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={change.isPending}
                        onClick={close}
                      >
                        {t("common.cancel")}
                      </button>
                      <button
                        type="submit"
                        disabled={change.isPending}
                        className={account.is_active ? "btn-danger" : "btn-primary"}
                      >
                        {t(account.is_active ? "admin.users.deactivate" : "admin.users.reactivate")}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </Drawer>
          )}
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
