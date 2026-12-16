import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { api, ApiError } from "../../api/client";
import { withSession } from "../cart/api";
import { cartErrorKey } from "../cart/errors";

const key = ["auth", "2fa"] as const;

function errorText(t: (k: string) => string, error: unknown): string {
  if (error instanceof ApiError && error.problem.code === "two_factor_invalid")
    return t("auth.twoFactor.wrongCode");
  if (error instanceof ApiError && error.problem.code === "wrong_password")
    return t("auth.twoFactor.wrongPassword");
  return t(cartErrorKey(error));
}

/** Two-step sign-in for admins (M10a): an authenticator app plus single-use recovery codes. */
export function TwoFactorSection() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: key,
    queryFn: () => withSession(() => api.GET("/api/v1/auth/2fa")),
  });
  const setup = useMutation({
    mutationFn: () => withSession(() => api.POST("/api/v1/auth/2fa/setup")),
  });
  const enable = useMutation({
    mutationFn: (code: string) =>
      withSession(() => api.POST("/api/v1/auth/2fa/enable", { body: { code } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  const regenerate = useMutation({
    mutationFn: (code: string) =>
      withSession(() => api.POST("/api/v1/auth/2fa/recovery-codes", { body: { code } })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  const disable = useMutation({
    mutationFn: (body: { password: string; code: string }) =>
      withSession(() => api.POST("/api/v1/auth/2fa/disable", { body })),
    onSuccess: () => {
      setup.reset();
      enable.reset();
      void queryClient.invalidateQueries({ queryKey: key });
    },
  });
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const codes = enable.data?.codes ?? regenerate.data?.codes;

  function onEnable(event: FormEvent) {
    event.preventDefault();
    if (code.trim().length === 6) enable.mutate(code.trim(), { onSuccess: () => setCode("") });
  }

  return (
    <section
      id="two-step"
      aria-labelledby="twofa-heading"
      className="surface scroll-mt-24 space-y-4 p-5 sm:p-6"
    >
      <div className="space-y-1">
        <h2 id="twofa-heading" className="panel-title">
          {t("auth.twoFactor.title")}
        </h2>
        <p className="max-w-[68ch] text-sm text-pretty text-stone-600">
          {t("auth.twoFactor.intro")}
        </p>
      </div>

      {codes && (
        <div className="space-y-2 rounded-lg bg-brass-50 p-4">
          <p className="font-semibold">{t("auth.twoFactor.codesTitle")}</p>
          <p className="text-sm text-stone-700">{t("auth.twoFactor.codesNote")}</p>
          <ul className="money grid grid-cols-2 gap-1 font-mono text-sm sm:grid-cols-3">
            {codes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      {status.isPending ? (
        <div aria-busy="true" className="h-16 animate-pulse rounded-lg bg-stone-100">
          <span className="sr-only">{t("common.loading")}</span>
        </div>
      ) : status.data?.enabled ? (
        <div className="space-y-4">
          <p className="font-medium text-juniper-700">
            {t("auth.twoFactor.on", { count: status.data.recovery_codes_left })}
          </p>
          <label className="block max-w-xs space-y-1 text-sm">
            <span>{t("auth.twoFactor.codeLabel")}</span>
            <input
              value={code}
              autoComplete="one-time-code"
              onChange={(e) => setCode(e.target.value)}
              className="field"
            />
          </label>
          <label className="block max-w-xs space-y-1 text-sm">
            <span>{t("account.password.current")}</span>
            <input
              type="password"
              value={password}
              autoComplete="current-password"
              onChange={(e) => setPassword(e.target.value)}
              className="field"
            />
          </label>
          {(regenerate.isError || disable.isError) && (
            <p role="alert" className="text-sm text-red-700">
              {errorText(t, regenerate.error ?? disable.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={regenerate.isPending || code.trim().length < 6}
              onClick={() => regenerate.mutate(code.trim(), { onSuccess: () => setCode("") })}
              className="btn-secondary"
            >
              {t("auth.twoFactor.newCodes")}
            </button>
            <button
              type="button"
              disabled={disable.isPending || code.trim().length < 6 || !password}
              onClick={() =>
                disable.mutate(
                  { password, code: code.trim() },
                  {
                    onSuccess: () => {
                      setCode("");
                      setPassword("");
                    },
                  },
                )
              }
              className="btn-secondary"
            >
              {t("auth.twoFactor.turnOff")}
            </button>
          </div>
        </div>
      ) : setup.data ? (
        <form onSubmit={onEnable} className="space-y-3">
          <ol className="list-decimal space-y-2 pl-5 text-pretty text-stone-800">
            <li>
              {t("auth.twoFactor.step1")}{" "}
              <a href={setup.data.otpauth_uri} className="text-brand-700 underline">
                {t("auth.twoFactor.openApp")}
              </a>
            </li>
            <li>
              {t("auth.twoFactor.step2")}{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 break-all">
                {setup.data.secret}
              </code>
            </li>
            <li>{t("auth.twoFactor.step3")}</li>
          </ol>
          <label className="block max-w-xs space-y-1 text-sm">
            <span>{t("auth.twoFactor.codeLabel")}</span>
            <input
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              onChange={(e) => setCode(e.target.value)}
              className="field"
            />
          </label>
          {enable.isError && (
            <p role="alert" className="text-sm text-red-700">
              {errorText(t, enable.error)}
            </p>
          )}
          <button type="submit" disabled={enable.isPending} className="btn-primary">
            {t("auth.twoFactor.confirm")}
          </button>
        </form>
      ) : (
        <div className="space-y-2">
          <p className="text-stone-700">{t("auth.twoFactor.off")}</p>
          {setup.isError && (
            <p role="alert" className="text-sm text-red-700">
              {errorText(t, setup.error)}
            </p>
          )}
          <button
            type="button"
            disabled={setup.isPending}
            onClick={() => setup.mutate()}
            className="btn-primary"
          >
            {t("auth.twoFactor.start")}
          </button>
        </div>
      )}
    </section>
  );
}
