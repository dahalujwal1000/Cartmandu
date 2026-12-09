import { ApiError } from "../../api/client";

const KNOWN_CODES: Record<string, string> = {
  invalid_credentials: "auth.errors.invalidCredentials",
  email_taken: "auth.errors.emailTaken",
  rate_limited: "auth.errors.rateLimited",
  validation_error: "auth.errors.validation",
  google_not_allowed: "auth.errors.googleNotAllowed",
  google_token_invalid: "auth.errors.googleInvalid",
  google_email_unverified: "auth.errors.googleUnverified",
  google_unavailable: "auth.errors.googleUnavailable",
  google_not_configured: "auth.errors.googleNotConfigured",
  code_invalid: "auth.errors.codeInvalid",
  code_attempts_exceeded: "auth.errors.codeAttempts",
  account_unavailable: "auth.errors.accountUnavailable",
  reset_invalid: "auth.errors.resetInvalid",
  weak_password: "auth.errors.weakPassword",
};

/** Map an API error to an i18n key. Unknown errors get a generic message. */
export function authErrorKey(error: unknown): string {
  if (error instanceof ApiError) return KNOWN_CODES[error.problem.code] ?? "auth.errors.generic";
  return "auth.errors.network";
}
