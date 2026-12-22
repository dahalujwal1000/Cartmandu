import { useState, useRef, useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { User } from "../../api/client";
import { LoginPanel, type PanelView, type SignInReason } from "./login/LoginPanel";
import { RegisterPanel } from "./RegisterPage";
import type { RegisterForm } from "./schemas";
import { safeNext } from "./login/safeNext";

export function AuthFlow({
  dialog = false,
  headingId,
  initialView = "signin",
  reason,
  onSignedIn,
}: {
  dialog?: boolean;
  headingId: string;
  initialView?: PanelView;
  reason?: SignInReason;
  onSignedIn: (user: User, created?: boolean) => void;
}) {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const location = useLocation();
  const [mode, setMode] = useState(initialView);
  const registering = dialog ? mode === "register" : location.pathname === "/register";
  const [draft, setDraft] = useState<RegisterForm>(() => ({
    role: !dialog && params.get("as") === "seller" ? "seller" : "buyer",
    full_name: "",
    email: "",
    password: "",
    business_name: "",
    pan_vat_number: "",
  }));
  const sellerLink = !dialog && registering && params.get("as") === "seller";
  useEffect(() => {
    if (sellerLink) setDraft((current) => ({ ...current, role: "seller" }));
  }, [sellerLink]);
  const [phone, setPhone] = useState("");
  const previous = useRef(registering);
  useEffect(() => {
    if (previous.current !== registering) {
      previous.current = registering;
      const title = document.getElementById(headingId);
      title?.focus({ preventScroll: true });
      if (dialog) title?.closest('[role="dialog"]')?.scrollTo?.(0, 0);
    }
  }, [registering, headingId, dialog]);
  const next = safeNext(params.get("next"));
  const heading = dialog ? "h2" : "h1";
  const link = (
    <p className="text-center text-[0.9375rem] text-stone-600">
      {t(registering ? "auth.register.haveAccount" : "auth.panel.newHere")}{" "}
      <Link
        to={
          (registering ? "/login" : "/register") + (next ? "?next=" + encodeURIComponent(next) : "")
        }
        state={dialog ? undefined : location.state}
        className="font-semibold text-brand-700 underline hover:text-brand-900"
        onClick={(e) => {
          if (dialog && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            setMode(registering ? "signin" : "register");
          }
        }}
      >
        {t(registering ? "auth.login.link" : "auth.panel.createAccount")}
      </Link>
    </p>
  );
  return registering ? (
    <RegisterPanel
      form={draft}
      setForm={setDraft}
      headingId={headingId}
      heading={heading}
      onSignedIn={onSignedIn}
      switchLink={link}
    />
  ) : (
    <LoginPanel
      headingId={headingId}
      heading={heading}
      initialView={mode}
      reason={reason}
      onSignedIn={onSignedIn}
      switchLink={link}
      email={draft.email}
      setEmail={(email) => setDraft((d) => ({ ...d, email }))}
      phone={phone}
      setPhone={setPhone}
    />
  );
}
