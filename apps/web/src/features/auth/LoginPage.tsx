import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { FormField } from "../../components/FormField";
import { useLogin } from "./api";
import { authErrorKey } from "./errorMessage";
import { fieldErrors, loginSchema, type FieldErrors, type LoginForm } from "./schemas";

const ROLE_HOME: Partial<Record<string, string>> = {
  rider: "/rider",
  seller: "/seller/orders",
};

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const login = useLogin();
  const [form, setForm] = useState<LoginForm>({ email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors<LoginForm>>({});

  const from = (location.state as { from?: string } | null)?.from;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    // A page that sent the visitor here wins; otherwise each role lands where it works.
    login.mutate(parsed.data, {
      onSuccess: (user) => navigate(from ?? ROLE_HOME[user.role] ?? "/", { replace: true }),
    });
  }

  return (
    <div className="mx-auto max-w-sm space-y-6 sm:pt-6">
      <h1 className="text-[1.85rem] leading-tight font-semibold">{t("auth.login.title")}</h1>
      <form noValidate onSubmit={onSubmit} className="surface space-y-4 p-5 sm:p-6">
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
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {t(authErrorKey(login.error))}
          </p>
        )}
        <button type="submit" disabled={login.isPending} className="btn-primary w-full">
          {login.isPending ? t("auth.login.submitting") : t("auth.login.submit")}
        </button>
      </form>
      <p className="text-sm text-stone-700">
        {t("auth.login.noAccount")}{" "}
        <Link to="/register" className="font-semibold text-brand-700 underline">
          {t("auth.register.link")}
        </Link>
      </p>
    </div>
  );
}
