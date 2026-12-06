import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";

import { FormField } from "../../components/FormField";
import { useRegister } from "./api";
import { authErrorKey } from "./errorMessage";
import { fieldErrors, registerSchema, type FieldErrors, type RegisterForm } from "./schemas";

const EMPTY: RegisterForm = {
  role: "buyer",
  full_name: "",
  email: "",
  password: "",
  business_name: "",
  pan_vat_number: "",
};

export function RegisterPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const register = useRegister();
  const [form, setForm] = useState<RegisterForm>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors<RegisterForm>>({});
  const isSeller = form.role === "seller";

  function update<K extends keyof RegisterForm>(key: K, value: RegisterForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    const { business_name, pan_vat_number, ...rest } = parsed.data;
    const body = isSeller ? { ...rest, business_name, pan_vat_number } : rest;
    register.mutate(body, { onSuccess: () => navigate("/account", { replace: true }) });
  }

  return (
    <div className="mx-auto max-w-sm space-y-6">
      <h1 className="text-2xl font-bold">{t("auth.register.title")}</h1>
      <form noValidate onSubmit={onSubmit} className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("auth.fields.accountType")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["buyer", "seller"] as const).map((role) => (
              <label
                key={role}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-stone-300 bg-white px-3 py-2 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50"
              >
                <input
                  type="radio"
                  name="role"
                  value={role}
                  checked={form.role === role}
                  onChange={() => update("role", role)}
                />
                {t(`auth.roles.${role}`)}
              </label>
            ))}
          </div>
        </fieldset>
        <FormField
          label={t("auth.fields.fullName")}
          autoComplete="name"
          value={form.full_name}
          error={errors.full_name && t(errors.full_name)}
          onChange={(e) => update("full_name", e.target.value)}
        />
        <FormField
          label={t("auth.fields.email")}
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email && t(errors.email)}
          onChange={(e) => update("email", e.target.value)}
        />
        <FormField
          label={t("auth.fields.password")}
          type="password"
          autoComplete="new-password"
          hint={t("auth.validation.passwordLength")}
          value={form.password}
          error={errors.password && t(errors.password)}
          onChange={(e) => update("password", e.target.value)}
        />
        {isSeller && (
          <>
            <FormField
              label={t("auth.fields.businessName")}
              autoComplete="organization"
              value={form.business_name}
              error={errors.business_name && t(errors.business_name)}
              onChange={(e) => update("business_name", e.target.value)}
            />
            <FormField
              label={t("auth.fields.pan")}
              inputMode="numeric"
              maxLength={9}
              hint={t("auth.fields.panHint")}
              value={form.pan_vat_number}
              error={errors.pan_vat_number && t(errors.pan_vat_number)}
              onChange={(e) => update("pan_vat_number", e.target.value)}
            />
          </>
        )}
        {register.isError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
            {t(authErrorKey(register.error))}
          </p>
        )}
        <button
          type="submit"
          disabled={register.isPending}
          className="w-full rounded-md bg-brand-700 px-4 py-2 font-medium text-white hover:bg-brand-900 disabled:opacity-60"
        >
          {register.isPending ? t("auth.register.submitting") : t("auth.register.submit")}
        </button>
      </form>
      <p className="text-sm">
        {t("auth.register.haveAccount")}{" "}
        <Link to="/login" className="text-brand-700 underline">
          {t("auth.login.link")}
        </Link>
      </p>
    </div>
  );
}
