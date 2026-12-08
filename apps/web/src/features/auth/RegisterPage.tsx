import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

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
  // "Sell on Cartmandu" links here with ?as=seller, so the seller form is already chosen.
  const [params] = useSearchParams();
  const [form, setForm] = useState<RegisterForm>(() => ({
    ...EMPTY,
    role: params.get("as") === "seller" ? "seller" : "buyer",
  }));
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
    <div className="mx-auto max-w-sm space-y-6 sm:pt-6">
      <h1 className="text-[1.85rem] leading-tight font-semibold">{t("auth.register.title")}</h1>
      <form noValidate onSubmit={onSubmit} className="surface space-y-4 p-5 sm:p-6">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("auth.fields.accountType")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["buyer", "seller"] as const).map((role) => (
              <label
                key={role}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-stone-300 bg-white px-3 has-[:checked]:border-brand-600 has-[:checked]:bg-brand-50 has-[:checked]:ring-1 has-[:checked]:ring-brand-600"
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
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
            {t(authErrorKey(register.error))}
          </p>
        )}
        <button type="submit" disabled={register.isPending} className="btn-primary w-full">
          {register.isPending ? t("auth.register.submitting") : t("auth.register.submit")}
        </button>
      </form>
      <p className="text-sm text-stone-700">
        {t("auth.register.haveAccount")}{" "}
        <Link to="/login" className="font-semibold text-brand-700 underline">
          {t("auth.login.link")}
        </Link>
      </p>
    </div>
  );
}
