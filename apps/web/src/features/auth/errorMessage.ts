import { ApiError } from "../../api/client";

const KNOWN_CODES: Record<string, string> = {
  invalid_credentials: "auth.errors.invalidCredentials",
  email_taken: "auth.errors.emailTaken",
  rate_limited: "auth.errors.rateLimited",
  validation_error: "auth.errors.validation",
};

/** Map an API error to an i18n key. Unknown errors get a generic message. */
export function authErrorKey(error: unknown): string {
  if (error instanceof ApiError) return KNOWN_CODES[error.problem.code] ?? "auth.errors.generic";
  return "auth.errors.network";
}
