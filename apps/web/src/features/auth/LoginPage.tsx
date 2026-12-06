import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { FormField } from "../../components/FormField";
import { useLogin } from "./api";
import { authErrorKey } from "./errorMessage";
import { fieldErrors, loginSchema, type FieldErrors, type LoginForm } from "./schemas";

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const login = useLogin();
  const [form, setForm] = useState<LoginForm>({ email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors<LoginForm>>({});

  const redirectTo = (location.state as { from?: string } | null)?.from ?? "/";

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    login.mutate(parsed.data, { onSuccess: () => navigate(redirectTo, { replace: true }) });
  }

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <h1 className="text-2xl font-bold">{t("auth.login.title")}</h1>
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <FormField
          label={t("auth.fields.email")}
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email && t(errors.email)}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <FormField
          label={t("auth.fields.password")}
          type="password"
          autoComplete="current-password"
          value={form.password}
          error={errors.password && t(errors.password)}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        {login.isError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {t(authErrorKey(login.error))}
          </p>
        )}
        <button
          type="submit"
          disabled={login.isPending}
          className="w-full rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-900 disabled:opacity-60"
        >
          {login.isPending ? t("auth.login.submitting") : t("auth.login.submit")}
        </button>
      </form>
      <p className="text-sm">
        {t("auth.login.noAccount")}{" "}
        <Link to="/register" className="text-brand-700 underline">
          {t("auth.register.link")}
        </Link>
      </p>
    </div>
  );
}
