import { ApiClientError } from "./client";

/** Codes whose API message is written for people and safe to show as is. */
const SHOW_API_MESSAGE = new Set([
  "NETWORK_ERROR",
  "BUSINESS_LIMIT_REACHED",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_TYPE",
  "INVALID_TIMEZONE",
  "EMAIL_REQUIRED",
  "FORBIDDEN",
  "NOT_A_MEMBER",
  "WALLET_NOT_READY",
  "WALLET_LIMIT_REACHED",
  "WALLET_NETWORK_UNSUPPORTED",
  "HORIZON_UNAVAILABLE",
  "CUSTOMER_NOT_FOUND",
  "INVOICE_NOT_DRAFT",
  "CURRENCY_MISMATCH",
]);

/**
 * A message for a failed API call (docs/design/ux.md, Microcopy): the API's own words
 * when they are meant for people, otherwise `fallback` plus the request id support
 * can look up ("Reference: 3fK9…").
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    if (SHOW_API_MESSAGE.has(error.code)) return error.message;
    if (error.requestId !== null) {
      return `${fallback} (Reference: ${error.requestId})`;
    }
  }
  return fallback;
}
