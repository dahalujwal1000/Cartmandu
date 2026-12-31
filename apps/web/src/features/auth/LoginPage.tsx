import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import type { User } from "../../api/client";
import { BrandPanel } from "./login/BrandPanel";
import { useCurrentUser } from "./api";
import { AuthFlow } from "./AuthFlow";
import { ROLE_HOME, safeNext } from "./login/safeNext";

/**
 * The full sign-in page (docs/design/login): the brand panel beside the form on wide screens,
 * the form alone on phones. Protected pages and shared links land here; elsewhere sign-in opens
 * as a popup (LoginDialog).
 */
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const from = (location.state as { from?: string } | null)?.from;
  const next = safeNext(from) ?? safeNext(params.get("next"));

  const { data: user } = useCurrentUser();

  function onSignedIn(user: User, created = false) {
    navigate(next ?? (created ? "/account" : (ROLE_HOME[user.role] ?? "/")), { replace: true });
  }

  // The Android app can't know whether somebody is signed in here: it asks for this page and `next`.
  const goOn = safeNext(params.get("next"));
  if (user && goOn) return <Navigate to={goOn} replace />;

  return (
    <div className="grid grid-cols-1 gap-10 min-[1081px]:grid-cols-[minmax(0,500px)_minmax(0,1fr)] min-[1081px]:gap-16">
      <BrandPanel registering={location.pathname === "/register"} />
      <div className="flex min-w-0 items-center justify-center">
        <div className="min-w-0 w-full max-w-[420px] sm:py-4">
          <AuthFlow
            headingId="login-title"
            // The Android app opens the page for a new password with ?forgot=1.
            initialView={params.has("forgot") ? "forgot" : "signin"}
            onSignedIn={onSignedIn}
          />
        </div>
      </div>
    </div>
  );
}
