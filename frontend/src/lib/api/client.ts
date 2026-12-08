import axios, { isAxiosError, type AxiosInstance } from "axios";
import { friendlyErrorMessage } from "@/lib/api/errorText";
import { decodeTokenIdentity, canSteerTermRole } from "@/lib/auth/roles";
import { clearTermStorage, readStoredTerm, type StoredTerm } from "@/lib/term/termStorage";
import { isRealtimeFresh } from "@/lib/api/fresh";
import { emitStatus } from "@/lib/errors/status";

export const apiClient: AxiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_BASE_URL,
  headers: { "Content-Type": "application/json" },

  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Only term-steering roles (teachers + staff desks that picked a school
  // year/term in Settings) carry a term. Every other desk is scoped
  // server-side, so its requests must never send term headers.
  const identity = decodeTokenIdentity(token);
  if (identity && canSteerTermRole(identity.role)) {
    const scope = getActiveTermScope();
    if (scope?.schoolYearId) {
      (config.headers as Record<string, string>)["x-school-year-id"] = scope.schoolYearId;
    }
    if (scope?.termId) {
      (config.headers as Record<string, string>)["x-term-id"] = scope.termId;
    }
  }
  // Realtime just told us the data changed: make the follow-up GET skip the
  // API's Redis cache read so the screen updates in the same tick as the alert
  // instead of racing the write's (fire-and-forget) tag invalidation.
  if (isRealtimeFresh()) {
    (config.headers as Record<string, string>)["x-zentra-fresh"] = "1";
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

apiClient.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      try {
        const token = await (refreshPromise ?? (refreshPromise = refreshAccessToken()));
        refreshPromise = null;
        if (token) {
          original.headers.Authorization = `Bearer ${token}`;
          return apiClient(original);
        }
        surfaceSessionExpired();
      } catch {
        refreshPromise = null;
        surfaceSessionExpired();
      }
    }
    // Rewrite Axios's transport text once, here: every desk reads
    // `err.message`, so "Request failed with status code 409" would otherwise
    // reach the user. The server's own explanation wins when it sent one.
    if (isAxiosError(error)) {
      (error as { message: string }).message = friendlyErrorMessage(error);
    }
    return Promise.reject(error);
  },
);

function surfaceSessionExpired() {
  if (typeof window === "undefined") return;
  const identity = decodeTokenIdentity(getAccessToken());
  setAccessToken(null);
  clearTermStorage(identity?.sub ?? null);
  // Stay on the desk the person was using; the unified overlay asks them to
  // sign in again instead of yanking them to a bare /errors page.
  emitStatus({ code: "401" });
}

export type ActiveTermScope = StoredTerm;

export function getActiveTermScope(): ActiveTermScope | null {
  if (typeof window === "undefined") return null;
  const identity = decodeTokenIdentity(getAccessToken());
  if (!identity || !canSteerTermRole(identity.role)) return null;
  return readStoredTerm(identity.sub);
}

export const ACCESS_KEY = "zentra.access";

/**
 * Fired after the access token changes. Root providers that read the token from
 * storage while rendering (e.g. `TermProvider`) are never re-rendered by a
 * client-side sign-in — the login form only pushes a route — so without this
 * event they keep the pre-login (signed-out) session until a hard reload.
 */
export const AUTH_CHANGED_EVENT = "zentra:auth-changed";

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return (
    window.localStorage.getItem(ACCESS_KEY) ??
    window.sessionStorage.getItem(ACCESS_KEY)
  );
}

/** True when the current token lives only in this browser session. */
function isSessionOnlyToken(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.sessionStorage.getItem(ACCESS_KEY) !== null &&
    window.localStorage.getItem(ACCESS_KEY) === null
  );
}

/**
 * Stores the access token. `persist: false` keeps it in `sessionStorage`, so
 * closing the browser signs the person out ("remember me" unchecked). Omitting
 * the option keeps the token where it already is, which is what a silent
 * refresh needs — it must never upgrade a session-only login to persistent.
 */
export function setAccessToken(
  token: string | null,
  options?: { persist?: boolean },
) {
  if (typeof window === "undefined") return;
  const persist = options?.persist ?? !isSessionOnlyToken();
  if (token) {
    if (persist) {
      window.localStorage.setItem(ACCESS_KEY, token);
      window.sessionStorage.removeItem(ACCESS_KEY);
    } else {
      window.sessionStorage.setItem(ACCESS_KEY, token);
      window.localStorage.removeItem(ACCESS_KEY);
    }
  } else {
    window.localStorage.removeItem(ACCESS_KEY);
    window.sessionStorage.removeItem(ACCESS_KEY);
  }
  window.dispatchEvent(new CustomEvent(AUTH_CHANGED_EVENT));
}

/**
 * Notifies on every auth change: the custom event for this tab (sign-in,
 * sign-out, token refresh) and the native `storage` event for the other tabs,
 * which is how a sign-out in one tab reaches the rest of them.
 */
export function subscribeAuthChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    // `key === null` means `localStorage.clear()`.
    if (event.key === null || event.key === ACCESS_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(AUTH_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(AUTH_CHANGED_EVENT, listener);
  };
}

async function refreshAccessToken(): Promise<string | null> {
  try {
    const { data } = await axios.post(
      `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/auth/refresh`,
      {},
      { withCredentials: true },
    );
    setAccessToken(data.accessToken);
    return data.accessToken as string;
  } catch {
    setAccessToken(null);
    return null;
  }
}

export async function logout(): Promise<void> {
  const identity = decodeTokenIdentity(getAccessToken());
  const token = getAccessToken();
  try {
    await axios.post(
      `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/auth/logout`,
      {},
      {
        withCredentials: true,
        // Lets the API drop this user from the admin presence board instantly.
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      },
    );
  } catch {

  }
  setAccessToken(null);
  if (typeof window !== "undefined") {

    window.localStorage.removeItem("zentra.refresh");
  }
  clearTermStorage(identity?.sub ?? null);
}
