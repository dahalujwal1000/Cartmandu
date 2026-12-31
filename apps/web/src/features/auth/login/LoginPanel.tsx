import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AuthHeading, Choice } from "./AuthControls";

import { ApiError, type User } from "../../../api/client";
import {
  useForgotPassword,
  useGoogleConfig,
  useGoogleSignIn,
  useLogin,
  useRequestCode,
  useVerifyCode,
} from "../api";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import { usePolicies } from "../../site/policies";
import { authErrorKey } from "../errorMessage";
import { GoogleButton } from "../GoogleButton";
import { CODE_LENGTH, OtpInput } from "./OtpInput";

type Method = "phone" | "email";
type PhoneStep = "enter" | "verify" | "name";
export type PanelView = "signin" | "forgot" | "register";
/** What a shopper was about to do when they were asked to sign in. */
export type SignInReason = "save";

const PHONE_RE = /^9\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY_CODE = (): string[] => Array.from({ length: CODE_LENGTH }, () => "");

/**
 * Sign in to Cartmandu (docs/design/login, ADR 0013): mobile number and SMS code, or email and
 * password, or Google. Used by the sign-in popup and by the /login page. `onSignedIn` decides
 * where to go next.
 */
export function LoginPanel({
  headingId,
  heading: Heading = "h1",
  initialView = "signin",
  reason,
  switchLink,
  email,
  setEmail,
  phone,
  setPhone,
  onSignedIn,
}: {
  headingId: string;
  heading?: "h1" | "h2";
  initialView?: PanelView;
  reason?: SignInReason;
  switchLink: ReactNode;
  email: string;
  setEmail: (value: string) => void;
  phone: string;
  setPhone: (value: string) => void;
  onSignedIn: (user: User) => void;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState<PanelView>(initialView);
  const byPhone = usePolicies().data?.phone_sign_in ?? false;
  const [chosen, setMethod] = useState<Method | null>(null);
  // Until the shop has said that its codes reach somebody, only the way that surely works.
  const method = byPhone ? (chosen ?? (email ? "email" : "phone")) : "email";

  if (view === "forgot") {
    return (
      <ForgotPassword
        headingId={headingId}
        Heading={Heading}
        email={email}
        onEmail={setEmail}
        onBack={() => setView("signin")}
      />
    );
  }

  return (
    <div className="space-y-5">
      <AuthHeading
        id={headingId}
        heading={Heading}
        title={t(reason ? `auth.panel.reasons.${reason}.title` : "auth.panel.title")}
        subtitle={t(reason ? `auth.panel.reasons.${reason}.subtitle` : "auth.panel.subtitle")}
      />
      {byPhone && (
        <Choice<Method>
          name={headingId + "-method"}
          legend={t("auth.panel.methodLegend")}
          options={[
            { value: "phone", label: t("auth.panel.tabPhone") },
            { value: "email", label: t("auth.panel.tabEmail") },
          ]}
          value={method}
          onChange={setMethod}
        />
      )}

      {method === "phone" ? (
        <PhoneSignIn phone={phone} setPhone={setPhone} onSignedIn={onSignedIn} />
      ) : (
        <EmailSignIn
          email={email}
          onEmail={setEmail}
          onForgot={() => setView("forgot")}
          onSignedIn={onSignedIn}
        />
      )}

      <GoogleSection onSignedIn={onSignedIn} />

      {switchLink}
    </div>
  );
}

// --- Mobile number and SMS code --------------------------------------------------------------

function PhoneSignIn({
  onSignedIn,
  phone,
  setPhone,
}: {
  phone: string;
  setPhone: (value: string) => void;
  onSignedIn: (user: User) => void;
}) {
  const { t } = useTranslation();
  const ids = useId();
  const requestCode = useRequestCode();
  const verifyCode = useVerifyCode();
  const [step, setStep] = useState<PhoneStep>("enter");

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [digits, setDigits] = useState<string[]>(EMPTY_CODE);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [focusSignal, setFocusSignal] = useState(0);
  const [resendLeft, setResendLeft] = useState(0);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const phoneInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const timer = window.setTimeout(() => setResendLeft((left) => left - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendLeft]);

  function onPhoneChange(raw: string) {
    let value = raw.replace(/\D/g, "");
    // A pasted "+977 98…" keeps the 10-digit number.
    if (value.startsWith("977") && value.length > 10) value = value.slice(3);
    setPhone(value.slice(0, 10));
    setPhoneError(null);
  }

  function send(event?: FormEvent) {
    event?.preventDefault();
    if (requestCode.isPending) return;
    if (!PHONE_RE.test(phone)) {
      setPhoneError("auth.panel.phoneError");
      phoneInput.current?.focus();
      return;
    }
    requestCode.mutate(phone, {
      onSuccess: ({ resend_after }) => {
        setStep("verify");
        setDigits(EMPTY_CODE());
        setCodeError(null);
        setResendLeft(resend_after);
        setFocusSignal((n) => n + 1);
      },
      onError: (error) => {
        const key = authErrorKey(error);
        const message = key === "auth.errors.generic" ? "auth.panel.sendFailed" : key;
        if (step === "enter") setPhoneError(message);
        else setCodeError(message);
      },
    });
  }

  function verify(code: string, fullName?: string) {
    if (verifyCode.isPending) return;
    verifyCode.mutate(
      { phone, code, full_name: fullName ?? null, remember: true },
      {
        onSuccess: ({ user }) => onSignedIn(user),
        onError: (error) => {
          const problem = error instanceof ApiError ? error.problem.code : null;
          if (problem === "name_required") {
            setStep("name");
            return;
          }
          if (step === "name") setStep("verify");
          setCodeError(problem === "code_invalid" ? "auth.panel.otpError" : authErrorKey(error));
          setDigits(EMPTY_CODE());
          setFocusSignal((n) => n + 1);
        },
      },
    );
  }

  function onVerify(event: FormEvent) {
    event.preventDefault();
    const code = digits.join("");
    if (code.length < CODE_LENGTH) {
      setCodeError("auth.panel.otpIncomplete");
      return;
    }
    verify(code);
  }

  function onName(event: FormEvent) {
    event.preventDefault();
    const fullName = name.trim().replace(/\s+/g, " ");
    if (fullName.length < 2) {
      setNameError("auth.validation.fullName");
      return;
    }
    setNameError(null);
    verify(digits.join(""), fullName);
  }

  function change() {
    setStep("enter");
    setCodeError(null);
    requestCode.reset();
    verifyCode.reset();
    window.setTimeout(() => phoneInput.current?.focus());
  }

  if (step === "enter") {
    return (
      <form noValidate onSubmit={send} className="space-y-5">
        <div className="space-y-2">
          <label htmlFor={`${ids}-phone`} className="block text-sm font-semibold text-stone-800">
            {t("auth.panel.phoneLabel")}
          </label>
          <div
            data-invalid={phoneError ? true : undefined}
            className="flex h-12 overflow-hidden rounded-xl border-[1.5px] border-stone-500 bg-white focus-within:border-brand-700 focus-within:ring-[3px] focus-within:ring-brand-200 data-[invalid]:border-red-700"
          >
            <span className="flex items-center border-r-[1.5px] border-stone-200 bg-stone-50 px-3.5 font-semibold text-stone-800">
              +977
            </span>
            <input
              ref={phoneInput}
              id={`${ids}-phone`}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              placeholder="98XXXXXXXX"
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              aria-invalid={phoneError ? true : undefined}
              aria-describedby={`${ids}-phone-hint${phoneError ? ` ${ids}-phone-error` : ""}`}
              className="min-w-0 flex-1 bg-transparent px-3.5 text-lg text-stone-900 placeholder:text-stone-500 focus:outline-none"
            />
          </div>
          <p
            id={`${ids}-phone-hint`}
            className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700"
          >
            {t("auth.panel.phoneHint")}
          </p>
          {phoneError && <FieldError id={`${ids}-phone-error`}>{t(phoneError)}</FieldError>}
        </div>
        <SubmitButton busy={requestCode.isPending} busyLabel={t("auth.panel.sending")}>
          {t("auth.panel.sendOtp")}
        </SubmitButton>
      </form>
    );
  }

  if (step === "name") {
    return (
      <form noValidate onSubmit={onName} className="space-y-5">
        <div>
          <p className="text-sm font-semibold text-stone-800">{t("auth.panel.newNumber")}</p>
          <p className="mt-1 text-sm text-stone-600">
            {t("auth.panel.newNumberBody", { phone: `+977 ${phone}` })}
          </p>
        </div>
        <TextField
          label={t("auth.fields.fullName")}
          autoComplete="name"
          autoFocus
          value={name}
          onChange={(value) => {
            setName(value);
            setNameError(null);
          }}
          error={nameError ? t(nameError) : null}
        />
        {codeError && <FieldError>{t(codeError)}</FieldError>}
        <SubmitButton busy={verifyCode.isPending} busyLabel={t("auth.panel.creating")}>
          {t("auth.panel.createAndSignIn")}
        </SubmitButton>
        <button
          type="button"
          onClick={change}
          className="min-h-11 w-full text-sm font-semibold text-brand-700 underline"
        >
          {t("auth.panel.useOtherNumber")}
        </button>
      </form>
    );
  }

  const minutes = Math.floor(resendLeft / 60);
  const seconds = String(resendLeft % 60).padStart(2, "0");
  return (
    <form noValidate onSubmit={onVerify} className="space-y-5">
      <div>
        <p id={`${ids}-otp-label`} className="text-sm font-semibold text-stone-800">
          {t("auth.panel.otpLabel")}
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {t("auth.panel.sentTo")}{" "}
          <strong className="font-semibold text-stone-900">+977 {phone}</strong> ·{" "}
          <button
            type="button"
            onClick={change}
            className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline hover:text-brand-900"
          >
            {t("auth.panel.change")}
          </button>
        </p>
      </div>
      <OtpInput
        value={digits}
        onChange={(next) => {
          setDigits(next);
          setCodeError(null);
        }}
        onComplete={(code) => verify(code)}
        invalid={Boolean(codeError)}
        labelledBy={`${ids}-otp-label`}
        describedBy={codeError ? `${ids}-otp-error` : undefined}
        focusSignal={focusSignal}
        disabled={verifyCode.isPending}
      />
      {codeError && <FieldError id={`${ids}-otp-error`}>{t(codeError)}</FieldError>}
      <p className="text-sm text-stone-600" aria-live="polite">
        {t("auth.panel.didntGet")}{" "}
        {resendLeft > 0 ? (
          <span>{t("auth.panel.resendIn", { time: `${minutes}:${seconds}` })}</span>
        ) : (
          <button
            type="button"
            onClick={() => send()}
            disabled={requestCode.isPending}
            className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline hover:text-brand-900"
          >
            {t("auth.panel.resend")}
          </button>
        )}
      </p>
      <p className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700">
        {t("auth.panel.demoCode")}
      </p>
      <SubmitButton busy={verifyCode.isPending} busyLabel={t("auth.panel.verifying")}>
        {t("auth.panel.verify")}
      </SubmitButton>
    </form>
  );
}

// --- Email and password ----------------------------------------------------------------------

function EmailSignIn({
  email,
  onEmail,
  onForgot,
  onSignedIn,
}: {
  email: string;
  onEmail: (email: string) => void;
  onForgot: () => void;
  onSignedIn: (user: User) => void;
}) {
  const { t } = useTranslation();
  const login = useLogin();
  const [password, setPassword] = useState("");
  // A phone with the shop as an app belongs to one person; a browser may be on a shared computer.
  const asApp = useMediaQuery("(display-mode: standalone)", false);
  const [remember, setRemember] = useState(asApp);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // Admins with two-step sign-in (M10a): the API asks for the app code after the password.
  const [needsCode, setNeedsCode] = useState(false);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (login.isPending) return;
    const address = email.trim();
    const badEmail = !EMAIL_RE.test(address);
    setEmailError(badEmail ? "auth.panel.emailError" : null);
    setPasswordError(password ? null : "auth.panel.passwordRequired");
    if (badEmail || !password) return;
    if (needsCode && code.trim().length < 6) {
      setCodeError("auth.twoFactor.codeRequired");
      return;
    }
    login.mutate(
      { email: address, password, remember, ...(needsCode ? { code: code.trim() } : {}) },
      {
        onSuccess: (user) => onSignedIn(user),
        onError: (error) => {
          const problem = error instanceof ApiError ? error.problem.code : null;
          if (problem === "two_factor_required") {
            setNeedsCode(true);
          } else if (problem === "two_factor_invalid") {
            setCodeError("auth.twoFactor.wrongCode");
          } else {
            // One message under the password, whatever was wrong (no account enumeration).
            setPasswordError(authErrorKey(error));
          }
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      <TextField
        label={t("auth.panel.emailLabel")}
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        value={email}
        onChange={(value) => {
          onEmail(value);
          setEmailError(null);
        }}
        error={emailError ? t(emailError) : null}
      />
      <PasswordField
        label={t("auth.fields.password")}
        autoComplete="current-password"
        value={password}
        onChange={(value) => {
          setPassword(value);
          setPasswordError(null);
        }}
        error={passwordError ? t(passwordError) : null}
        aside={
          <button
            type="button"
            onClick={onForgot}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:text-brand-900 hover:underline"
          >
            {t("auth.panel.forgot")}
          </button>
        }
      />
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-stone-700">
        <input
          type="checkbox"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          className="h-[18px] w-[18px] accent-brand-700"
        />
        {t("auth.panel.remember")}
      </label>
      {needsCode && (
        <div className="space-y-1.5">
          <TextField
            label={t("auth.twoFactor.codeLabel")}
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(value) => {
              setCode(value);
              setCodeError(null);
            }}
            error={codeError ? t(codeError) : null}
          />
          <p className="text-sm text-stone-600">{t("auth.twoFactor.codeHint")}</p>
        </div>
      )}
      <SubmitButton busy={login.isPending} busyLabel={t("auth.panel.loggingIn")}>
        {t("auth.panel.login")}
      </SubmitButton>
    </form>
  );
}

// --- Forgot password -------------------------------------------------------------------------

function ForgotPassword({
  headingId,
  Heading,
  email,
  onEmail,
  onBack,
}: {
  headingId: string;
  Heading: "h1" | "h2";
  email: string;
  onEmail: (email: string) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const policies = usePolicies();
  const forgot = useForgotPassword();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const linksArrive = policies.data?.password_reset;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (forgot.isPending) return;
    const address = email.trim();
    if (!EMAIL_RE.test(address)) {
      setError("auth.panel.emailError");
      return;
    }
    forgot.mutate(address, {
      onSuccess: () => setSentTo(address),
      onError: (e) => setError(authErrorKey(e)),
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <Heading
          id={headingId}
          className="font-display text-3xl leading-[1.1] font-semibold tracking-[-0.015em] text-stone-900"
        >
          {t("auth.panel.forgotTitle")}
        </Heading>
        {linksArrive && (
          <p className="mt-1.5 text-lg text-stone-600">
            {sentTo ? t("auth.panel.forgotSent", { email: sentTo }) : t("auth.panel.forgotBody")}
          </p>
        )}
      </div>
      {linksArrive === undefined ? (
        policies.isError && <NotKnown onRetry={() => void policies.refetch()} />
      ) : !linksArrive ? (
        <NoReset />
      ) : sentTo ? (
        <p role="status" className="rounded-lg bg-stone-100 px-3 py-2 text-sm text-stone-700">
          {t(policies.data?.real_emails ? "auth.panel.checkSpam" : "auth.panel.demoLink")}
        </p>
      ) : (
        <form noValidate onSubmit={onSubmit} className="space-y-5">
          <TextField
            label={t("auth.panel.emailLabel")}
            type="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(value) => {
              onEmail(value);
              setError(null);
            }}
            error={error ? t(error) : null}
          />
          <SubmitButton busy={forgot.isPending} busyLabel={t("auth.panel.sendingLink")}>
            {t("auth.panel.sendLink")}
          </SubmitButton>
        </form>
      )}
      <button
        type="button"
        onClick={onBack}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 hover:text-brand-900"
      >
        <svg
          viewBox="0 0 24 24"
          className="h-[18px] w-[18px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 18l-6-6 6-6" />
        </svg>
        {t("auth.panel.backToSignIn")}
      </button>
    </div>
  );
}

/** Without an answer nobody knows whether a link would arrive. */
function NotKnown({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="rounded-lg bg-stone-100 px-3 py-2 text-stone-700">
      <p>{t("common.loadFailed.hint")}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
      >
        {t("common.retry")}
      </button>
    </div>
  );
}

/** Where no emails are sent: what else opens the shop again. */
function NoReset() {
  const { t } = useTranslation();
  const google = useGoogleConfig();
  return (
    <div className="space-y-2 rounded-lg bg-stone-100 px-3 py-2 text-stone-700">
      <p>{t("auth.panel.noReset")}</p>
      {google.data?.client_id && <p>{t("auth.panel.noResetGoogle")}</p>}
    </div>
  );
}

// --- Google ----------------------------------------------------------------------------------

function GoogleSection({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useTranslation();
  const config = useGoogleConfig();
  const google = useGoogleSignIn();
  if (!config.data?.client_id) return null;

  return (
    <div className="space-y-4">
      <GoogleButton
        context="signin"
        onCredential={(credential) =>
          google.mutate(
            { credential, role: "buyer", remember: true },
            { onSuccess: ({ user }) => onSignedIn(user) },
          )
        }
      />
      {google.isPending && <p className="text-sm text-stone-600">{t("auth.google.signingIn")}</p>}
      {google.isError && <FieldError>{t(authErrorKey(google.error))}</FieldError>}
    </div>
  );
}

// --- Small pieces ----------------------------------------------------------------------------

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-red-700">
      <svg
        viewBox="0 0 24 24"
        className="mt-0.5 h-4 w-4 flex-none"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5v.01" />
      </svg>
      <span>{children}</span>
    </p>
  );
}

export function SubmitButton({
  busy,
  busyLabel,
  children,
}: {
  busy: boolean;
  busyLabel: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      disabled={busy}
      aria-busy={busy}
      className="press inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-brand-700 px-5 text-lg font-semibold text-white hover:bg-brand-900 active:bg-brand-950 disabled:cursor-progress disabled:opacity-90"
    >
      {busy && (
        <span
          aria-hidden="true"
          className="h-[18px] w-[18px] animate-spin rounded-full border-[2.5px] border-white/45 border-t-white motion-reduce:[animation-duration:2.4s]"
        />
      )}
      {busy ? busyLabel : children}
    </button>
  );
}

const CONTROL =
  "flex h-12 overflow-hidden rounded-xl border-[1.5px] border-stone-500 bg-white focus-within:border-brand-700 focus-within:ring-[3px] focus-within:ring-brand-200 data-[invalid]:border-red-700";
const INPUT =
  "min-w-0 flex-1 bg-transparent px-3.5 text-lg text-stone-900 placeholder:text-stone-500 focus:outline-none";

export function TextField({
  label,
  value,
  onChange,
  error,
  type = "text",
  autoComplete,
  placeholder,
  autoFocus,
  inputMode,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  autoFocus?: boolean;
  inputMode?: "numeric";
  maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-semibold text-stone-800">
        {label}
      </label>
      <div className={CONTROL} data-invalid={error ? true : undefined}>
        <input
          id={id}
          type={type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          autoFocus={autoFocus}
          inputMode={inputMode}
          maxLength={maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={INPUT}
        />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

export function PasswordField({
  label,
  value,
  onChange,
  error,
  autoComplete,
  aside,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
  autoComplete: "current-password" | "new-password";
  aside?: ReactNode;
  hint?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);
  const describedBy = [hint && !error ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="block text-sm font-semibold text-stone-800">
          {label}
        </label>
        {aside}
      </div>
      <div className={CONTROL} data-invalid={error ? true : undefined}>
        <input
          ref={input}
          id={id}
          type={shown ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={t("auth.panel.passwordPlaceholder")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={INPUT}
        />
        <button
          type="button"
          aria-controls={id}
          aria-label={t(shown ? "auth.panel.hidePassword" : "auth.panel.showPassword")}
          onClick={() => {
            setShown((s) => !s);
            input.current?.focus();
          }}
          className="min-w-16 px-3 text-sm font-semibold text-stone-700 hover:text-stone-900"
        >
          {t(shown ? "auth.panel.hide" : "auth.panel.show")}
        </button>
      </div>
      {hint && !error && (
        <p aria-live="polite" id={`${id}-hint`} className="text-sm text-stone-600">
          {hint}
        </p>
      )}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
