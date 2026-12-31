import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation } from "react-router-dom";

import type { User } from "../../api/client";
import { PageLoading } from "../../components/Skeletons";
import { useCurrentUser } from "./api";

interface RequireRoleProps {
  /** Allowed roles. Omit to allow any signed-in user. The API enforces the same rule. */
  roles?: User["role"][];
  children: ReactNode;
}

/** Route guard for role-gated screens. A UX convenience only: the API is the real check. */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data: user, isPending } = useCurrentUser();

  if (isPending) return <PageLoading />;
  if (!user) {
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div role="alert" className="space-y-2">
        <h1 className="text-2xl font-semibold">{t("auth.forbidden.title")}</h1>
        <p className="text-stone-600">{t("auth.forbidden.body")}</p>
      </div>
    );
  }
  return <>{children}</>;
}
