import {
  useState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import type { User } from "../../api/client";
import { useGoogleSignIn, useRegister } from "./api";
import { authErrorKey } from "./errorMessage";
import { GoogleButton } from "./GoogleButton";
import { AuthHeading, Choice } from "./login/AuthControls";
import { FieldError, PasswordField, SubmitButton, TextField } from "./login/LoginPanel";
import {
  fieldErrors,
  personalSchema,
  businessSchema,
  type RegisterForm,
  type FieldErrors,
} from "./schemas";

export function RegisterPanel({
  form,
  setForm,
  headingId,
  heading,
  onSignedIn,
  switchLink,
}: {
  form: RegisterForm;
  setForm: Dispatch<SetStateAction<RegisterForm>>;
  headingId: string;
  heading: "h1" | "h2";
  onSignedIn: (user: User, created?: boolean) => void;
  switchLink: ReactNode;
}) {
  const { t } = useTranslation();
  const register = useRegister();
  const google = useGoogleSignIn();
  const [errors, setErrors] = useState<FieldErrors<RegisterForm>>({});
  const [existing, setExisting] = useState<string | null>(null);
  const [step, setStep] = useState<"personal" | "business">("personal");
  const [credential, setCredential] = useState<string | null>(null);
  const seller = form.role === "seller";
  const business = step === "business";
  const busy = register.isPending || google.isPending;
  const previous = useRef(step);
  useEffect(() => {
    if (previous.current === step) return;
    previous.current = step;
    const title = document.getElementById(headingId);
    title?.focus({ preventScroll: true });
    title?.scrollIntoView?.({ block: "nearest" });
    title?.closest('[role="dialog"]')?.scrollTo?.(0, 0);
  }, [step, headingId]);

  function clearFeedback() {
    register.reset();
    google.reset();
    setExisting(null);
  }
  function update(field: keyof RegisterForm, value: string) {
    if (busy) return;
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    clearFeedback();
  }
  function submitGoogle(token: string) {
    google.mutate(
      {
        credential: token,
        remember: true,
        role: form.role,
        ...(seller
          ? {
              business_name: form.business_name.trim(),
              pan_vat_number: form.pan_vat_number.trim(),
            }
          : {}),
      },
      {
        onSuccess: ({ user, created }) => {
          if (!created && user.role !== form.role) {
            setExisting(t("auth.google.existing", { role: t(`auth.roles.${user.role}`) }));
            return;
          }
          onSignedIn(user, created);
        },
      },
    );
  }
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    clearFeedback();
    const details = business ? businessSchema.safeParse(form) : null;
    if (details && !details.success) {
      setErrors(fieldErrors(details.error));
      return;
    }
    if (credential) {
      submitGoogle(credential);
      return;
    }
    const parsed = personalSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setStep("personal");
      return;
    }
    setErrors({});
    if (seller && !business) {
      setStep("business");
      return;
    }
    register.mutate(
      { ...parsed.data, ...details?.data },
      {
        onSuccess: (user) => onSignedIn(user, true),
        onError: () => {
          if (seller) setStep("personal");
        },
      },
    );
  }
  const error = (k: keyof RegisterForm) => (errors[k] ? t(errors[k]) : null);
  const password = form.password;
  const hint =
    !password || password.length < 8 || password.length > 128
      ? "passwordLength"
      : new Set(password.toLowerCase()).size < 5 ||
          /^(password|12345678|qwerty|cartmandu)/i.test(password)
        ? "guessable"
        : password.length < 14
          ? "longer"
          : "passphrase";
  return (
    <div className="space-y-5">
      <AuthHeading
        id={headingId}
        heading={heading}
        title={t(business ? "auth.register.shop" : "auth.register.title")}
        subtitle={t(
          business
            ? "auth.register.stepTwo"
            : seller
              ? "auth.register.stepOne"
              : "auth.register.subtitle",
        )}
      />
      <form className="space-y-5" noValidate onSubmit={onSubmit}>
        {business ? (
          <div className="space-y-4" key="business">
            <TextField
              label={t("auth.fields.businessName")}
              autoComplete="organization"
              value={form.business_name}
              onChange={(v) => update("business_name", v)}
              error={error("business_name")}
            />
            <TextField
              label={t("auth.fields.pan")}
              inputMode="numeric"
              maxLength={9}
              value={form.pan_vat_number}
              onChange={(v) => update("pan_vat_number", v)}
              error={error("pan_vat_number")}
            />
            <p className="text-sm text-stone-600">{t("auth.fields.panHint")}</p>
          </div>
        ) : (
          <div key="personal" className="space-y-4">
            <Choice<RegisterForm["role"]>
              name={headingId + "-role"}
              legend={t("auth.fields.accountType")}
              options={[
                { value: "buyer", label: t("auth.roles.buyer") },
                { value: "seller", label: t("auth.roles.seller") },
              ]}
              value={form.role}
              onChange={(role) => {
                if (busy) return;
                clearFeedback();
                setErrors({});
                setForm((current) => ({ ...current, role }));
              }}
            />
            <TextField
              label={t("auth.fields.fullName")}
              autoComplete="name"
              value={form.full_name}
              onChange={(v) => update("full_name", v)}
              error={error("full_name")}
            />
            <TextField
              label={t("auth.fields.email")}
              autoComplete="email"
              type="email"
              value={form.email}
              onChange={(v) => update("email", v)}
              error={error("email")}
            />
            <PasswordField
              label={t("auth.fields.password")}
              autoComplete="new-password"
              value={password}
              onChange={(v) => update("password", v)}
              error={error("password")}
              hint={t("auth.validation." + hint)}
            />
          </div>
        )}
        {(register.error ?? google.error) && (
          <FieldError>{t(authErrorKey(register.error ?? google.error))}</FieldError>
        )}
        {existing ? (
          <p role="status">
            {existing}{" "}
            <Link to="/account" className="font-semibold text-brand-700 underline">
              {t("auth.google.toAccount")}
            </Link>
          </p>
        ) : (
          <div className="flex gap-3">
            {business && (
              <button
                type="button"
                className="btn-secondary rounded-xl"
                disabled={busy}
                onClick={() => {
                  clearFeedback();
                  setCredential(null);
                  setErrors({});
                  setStep("personal");
                }}
              >
                {t("auth.register.back")}
              </button>
            )}
            <SubmitButton
              busy={busy}
              busyLabel={t(google.isPending ? "auth.google.signingIn" : "auth.register.submitting")}
            >
              {t(seller && !business ? "auth.register.next" : "auth.register.submit")}
            </SubmitButton>
          </div>
        )}
      </form>
      {!business && !existing && (
        <GoogleButton
          context="signup"
          onCredential={(token) => {
            if (busy) return;
            clearFeedback();
            setErrors({});
            if (seller) {
              setCredential(token);
              setStep("business");
            } else submitGoogle(token);
          }}
        />
      )}
      {!busy && !existing && switchLink}
    </div>
  );
}
