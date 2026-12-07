import { friendlyErrorMessage } from "./errorText";

/**
 * Kept for the many call sites that already import it; the logic lives in
 * `errorText.ts` so raw Axios text ("Request failed with status code 409")
 * can never reach a toast. `fallback` is only used when the API sent no
 * explanation of its own.
 */
export function apiErrorMessage(err: unknown, fallback?: string): string {
  return friendlyErrorMessage(err, fallback);
}
