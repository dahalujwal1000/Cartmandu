import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useGoogleConfig } from "./api";

const SCRIPT_URL = "https://accounts.google.com/gsi/client";

interface GoogleCredentialResponse {
  credential: string;
}

interface GoogleAccountsId {
  initialize(options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: "popup" | "redirect";
    context?: "signin" | "signup" | "use";
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type?: "standard";
      theme?: "outline" | "filled_blue";
      size?: "large";
      text?: "continue_with" | "signup_with" | "signin_with";
      shape?: "pill" | "rectangular";
      width?: number;
      locale?: string;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleAccountsId } };
  }
}

let loading: Promise<void> | null = null;

/** Load Google Identity Services once per page. */
function loadGoogle(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      reject(new Error("Google sign-in did not load"));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Google's own "Continue with Google" button (its branding rules ask for the rendered button).
 * Hidden when the server has no Google client ID. `onCredential` gets the ID token to send to
 * the API, which checks it with Google's keys (ADR 0012).
 */
export function GoogleButton({
  context,
  onCredential,
  divider = true,
}: {
  context: "signin" | "signup";
  onCredential: (credential: string) => void;
  /** Draw "or with email" under the button (off when an email button follows directly). */
  divider?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const config = useGoogleConfig();
  const origins = import.meta.env.VITE_GOOGLE_ORIGINS?.split(",").map((origin: string) =>
    origin.trim(),
  );
  const allowed = origins?.includes(window.location.origin) ?? import.meta.env.PROD;
  const clientId = allowed ? config.data?.client_id : null;
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(onCredential);
  const [failed, setFailed] = useState(false);
  latest.current = onCredential;

  useEffect(() => {
    if (!clientId || !box.current) return;
    let cancelled = false;
    let observer: ResizeObserver | undefined;
    loadGoogle()
      .then(() => {
        const id = window.google?.accounts.id;
        if (cancelled || !id || !box.current) return;
        id.initialize({
          client_id: clientId,
          callback: (response) => latest.current(response.credential),
          ux_mode: "popup",
          context,
        });
        const host = box.current;
        let last = 0;
        const draw = () => {
          const width = Math.max(200, Math.min(400, Math.floor(host.clientWidth || 320)));
          if (width === last || cancelled) return;
          last = width;
          host.replaceChildren();
          id.renderButton(host, {
            type: "standard",
            theme: "outline",
            size: "large",
            text: context === "signup" ? "signup_with" : "continue_with",
            shape: "pill",
            // Google's button is 200 to 400px wide; match the form on phones.
            width,
            locale: i18n.language.startsWith("ne") ? "ne" : "en",
          });
        };
        draw();
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(draw);
          observer.observe(host);
        }
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      observer?.disconnect();
      cancelled = true;
    };
  }, [clientId, context, i18n.language]);

  if (!clientId) return null;
  return (
    <div className={divider ? "space-y-4" : undefined}>
      {failed ? (
        <p role="alert" className="text-sm text-red-700">
          {t("auth.google.loadFailed")}
        </p>
      ) : (
        <div
          ref={box}
          className="flex w-full min-w-0 min-h-11 justify-center [contain:inline-size]"
        />
      )}
      {divider && (
        <div className="flex items-center gap-3 text-sm text-stone-500" aria-hidden="true">
          <span className="h-px flex-1 bg-stone-200" />
          {t("auth.google.or")}
          <span className="h-px flex-1 bg-stone-200" />
        </div>
      )}
    </div>
  );
}
