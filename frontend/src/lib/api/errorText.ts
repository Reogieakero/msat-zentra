import { isAxiosError } from "axios";

/**
 * One place that turns a failed request into copy a person can act on.
 *
 * The API envelope is `{ error: { code, message } }`. Callers that read
 * `err.message` used to get Axios's own text — "Request failed with status code
 * 409" — which tells the user nothing. The interceptor in `client.ts` rewrites
 * `err.message` with this same helper, so every desk, dialog and toast shows the
 * server's explanation, and a status-only failure gets plain language.
 */

export interface ApiErrorBody {
  error?: { message?: unknown; code?: unknown };
  message?: unknown;
}

/** Axios's built-in texts that must never reach a person. */
const RAW_TRANSPORT_MESSAGE =
  /request failed with status code|network error|^timeout of \d+ms exceeded$|^aborted$/i;

export function statusMessage(status?: number): string {
  if (status === 0) return "Cannot reach the server. Check your connection and try again.";
  if (status === 400) {
    return "Some of the information was not accepted. Check the form and try again.";
  }
  if (status === 401) return "Your session has expired. Sign in again to continue.";
  if (status === 403) return "You do not have permission to do that.";
  if (status === 404) return "We could not find that record. It may have been moved or removed.";
  if (status === 409) {
    return "That change conflicts with the record's current state. Refresh the page, then try again.";
  }
  if (status === 413) return "That file is too large. Choose a smaller file.";
  if (status === 422) {
    return "Some details are missing or invalid. Check the form and try again.";
  }
  if (status === 429) return "Too many attempts. Wait a few minutes, then try again.";
  if (status && status >= 500) {
    return "The server is having trouble right now. Try again in a moment.";
  }
  return "Something went wrong. Please try again.";
}

export function friendlyErrorMessage(err: unknown, fallback?: string): string {
  const response =
    typeof err === "object" && err !== null
      ? (err as { response?: { status?: number; data?: ApiErrorBody } }).response
      : undefined;
  const data = response?.data;

  const serverMessage = data?.error?.message ?? data?.message;
  if (typeof serverMessage === "string" && serverMessage.trim()) {
    return serverMessage.trim();
  }

  if (fallback) return fallback;

  if (isAxiosError(err)) {
    const status = response?.status ?? (err.code === "ERR_NETWORK" ? 0 : undefined);
    return statusMessage(status);
  }

  if (err instanceof Error && err.message && !RAW_TRANSPORT_MESSAGE.test(err.message)) {
    return err.message;
  }
  if (typeof err === "string" && !RAW_TRANSPORT_MESSAGE.test(err)) {
    return err;
  }

  return "Something went wrong. Please try again.";
}
