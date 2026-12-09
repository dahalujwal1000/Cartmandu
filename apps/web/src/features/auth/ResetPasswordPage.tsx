import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";

import { ApiError } from "../../api/client";
import { useResetPassword } from "./api";
import { authErrorKey } from "./errorMessage";
import { FieldError, PasswordField, SubmitButton } from "./login/LoginPanel";
import { SignInLink } from "./login/LoginDialog";

/** Read the token from the link's fragment once, then drop it from the address bar. */
function takeToken(): string | null {
  const match = /(?:^|[#&])token=([^&]+)/.exec(window.location.hash);
  if (match) window.history.replaceState(window.history.state, "", window.location.pathname);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** Choose a new password from an emailed reset link (ADR 0013). */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [token] = useState(takeToken);
  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const expired =
    !token || (reset.error instanceof ApiError && reset.error.problem.code === "reset_invalid");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (reset.isPending || !token) return;
    if (password.length < 8 || password.length > 128) {
      setError("auth.validation.passwordLength");
      return;
    }
    reset.mutate({ token, password }, { onError: (e) => setError(authErrorKey(e)) });
  }

  return (
    <div className="mx-auto max-w-[420px] space-y-5 sm:pt-6">
      <h1 className="font-display text-[2rem] leading-[1.1] font-semibold tracking-[-0.015em]">
        {t(reset.isSuccess ? "auth.reset.doneTitle" : "auth.reset.title")}
      </h1>
      {reset.isSuccess ? (
        <>
          <p className="text-[1.0625rem] text-stone-600">{t("auth.reset.doneBody")}</p>
          <SignInLink className="btn-primary h-[52px] w-full rounded-xl text-[1.0625rem]">
            {t("auth.panel.login")}
          </SignInLink>
        </>
      ) : expired ? (
        <>
          <p className="text-[1.0625rem] text-stone-600">{t("auth.errors.resetInvalid")}</p>
          <SignInLink
            view="forgot"
            className="btn-primary h-[52px] w-full rounded-xl text-[1.0625rem]"
          >
            {t("auth.reset.newLink")}
          </SignInLink>
        </>
      ) : (
        <form noValidate onSubmit={onSubmit} className="space-y-5">
          <p className="text-[1.0625rem] text-stone-600">{t("auth.reset.body")}</p>
          <PasswordField
            label={t("auth.reset.newPassword")}
            autoComplete="new-password"
            value={password}
            hint={t("auth.validation.passwordLength")}
            onChange={(value) => {
              setPassword(value);
              setError(null);
            }}
            error={error && error !== "auth.errors.network" ? t(error) : null}
          />
          {error === "auth.errors.network" && <FieldError>{t(error)}</FieldError>}
          <SubmitButton busy={reset.isPending} busyLabel={t("auth.reset.saving")}>
            {t("auth.reset.save")}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
