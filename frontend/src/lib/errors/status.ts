/**
 * One vocabulary for every page-level status the app can hit: the old
 * `/errors/[code]` pages, the role guards, the API client and the global
 * React Query error surface all speak this.
 *
 * Copy rules: each description explains, in plain language, (1) what happened
 * and (2) that nothing they saved was lost. No HTTP jargon, no stack traces —
 * the raw message lives in an optional, collapsed "Technical details" block.
 */

export type StatusCode =
  | "401"
  | "403"
  | "404"
  | "429"
  | "500"
  | "offline"
  | "generic";

export type StatusTone = "danger" | "warning" | "neutral";

export interface StatusPreset {
  title: string;
  /** What happened, in one or two short sentences. */
  description: string;
  /** What the person can do next. */
  hint: string;
  tone: StatusTone;
}

export const STATUS_PRESETS: Record<StatusCode, StatusPreset> = {
  "401": {
    title: "Your session timed out",
    description:
      "You were signed out to keep learner records safe. Sign in again to pick up where you left off.",
    hint: "Anything you already saved is still there.",
    tone: "warning",
  },
  "403": {
    title: "This area isn't open to your account",
    description:
      "Your account doesn't have access to this page or action. You can keep working in the areas assigned to you.",
    hint: "If you believe you should have access, ask your school administrator.",
    tone: "warning",
  },
  "404": {
    title: "We couldn't find that",
    description:
      "The page, record or link may have moved, or it may no longer exist.",
    hint: "Check the address or head back to your workspace.",
    tone: "neutral",
  },
  "429": {
    title: "Just a moment",
    description:
      "Too many requests reached the system at once. Give it a few seconds, then try again.",
    hint: "Your saved data is safe.",
    tone: "warning",
  },
  "500": {
    title: "The system hit a snag",
    description:
      "Something went wrong on our side while handling this request. Your saved data is safe.",
    hint: "Try again in a moment. If it keeps happening, tell your school administrator.",
    tone: "danger",
  },
  offline: {
    title: "We can't reach the school system",
    description:
      "Your connection may have dropped, or the server is restarting. Your saved data is safe.",
    hint: "Check your internet connection, then try again.",
    tone: "danger",
  },
  generic: {
    title: "Something unexpected happened",
    description:
      "We couldn't finish that request. Your saved data is safe.",
    hint: "Try again, or return to your workspace.",
    tone: "danger",
  },
};

/** A pending overlay request. Extra fields override the preset copy. */
export interface StatusRequest {
  code: StatusCode;
  title?: string;
  description?: string;
  hint?: string;
  /** Raw backend/technical message — shown collapsed, never as the headline. */
  detail?: string;
  /** Retry hook supplied by the caller (e.g. React Query's `reset`). */
  retry?: () => void;
}

type StatusListener = (request: StatusRequest) => void;

const listeners = new Set<StatusListener>();

/** Subscribe to page-level status events. Returns an unsubscribe function. */
export function subscribeStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Routes that own their own surface and have no desk to protect: the public
 * landing page, the auth funnels and the standalone error pages. A page-level
 * status overlay never belongs there — a dropped backend must not cover the
 * marketing page or the sign-in form, which work without the API anyway.
 */
const PUBLIC_STATUS_ROUTE_PREFIXES = ["/login", "/register", "/errors", "/auth"];

export function isPublicStatusRoute(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_STATUS_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Ask the shell to show the unified status overlay. Safe to call from
 * non-React code (the API client, route guards). Dropped silently on public
 * routes, so an unreachable API can never open the overlay over the landing
 * page or an auth screen.
 */
export function emitStatus(request: StatusRequest): void {
  if (typeof window === "undefined") return;
  if (isPublicStatusRoute(window.location.pathname)) return;
  for (const listener of listeners) listener(request);
}

/** Statuses that describe a form/business-rule rejection, not a broken page. */
const INLINE_ONLY_STATUSES = new Set([400, 409, 422]);

/**
 * Statuses a **read** can answer with when there is simply nothing to show.
 * The backend reuses 404 for domain answers like "no advisory section
 * assigned" (NOT_ADVISER) or "class not found in this term", and reads can also
 * race a record that was just deleted. Those are empty states — every desk
 * renders its own copy for them — so they must not open the page-level
 * overlay. A genuinely missing route is handled by `app/not-found.tsx`, and a
 * failed **mutation** still surfaces 404 (the write could not be completed).
 */
const EMPTY_STATE_QUERY_STATUSES = new Set([400, 404, 409, 422]);

/** The HTTP status on an axios-shaped error, or undefined for network/offline. */
export function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const response = (error as { response?: unknown }).response;
  if (!response || typeof response !== "object") return undefined;
  const status = (response as { status?: unknown }).status;
  return typeof status === "number" ? status : undefined;
}

/** Read the backend's message without leaking a stack trace. */
export function errorDetail(error: unknown): string | undefined {
  if (!error || typeof error !== "object") {
    return typeof error === "string" ? error : undefined;
  }
  const response = (error as { response?: unknown }).response;
  if (response && typeof response === "object") {
    const data = (response as { data?: unknown }).data;
    if (data && typeof data === "object") {
      const message = (data as { message?: unknown }).message;
      if (typeof message === "string" && message.trim()) return message.trim();
      const label = (data as { error?: unknown }).error;
      if (typeof label === "string" && label.trim()) return label.trim();
    }
    if (typeof data === "string" && data.trim()) return data.trim();
  }
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && message.trim() ? message.trim() : undefined;
}

/** Map any thrown value to the friendly preset it should show. */
export function statusFromError(error: unknown): StatusRequest {
  const status = errorStatus(error);
  const detail = errorDetail(error);

  if (status === undefined) {
    return { code: "offline", detail };
  }
  if (status === 401) return { code: "401", detail };
  if (status === 403) return { code: "403", detail };
  if (status === 404) return { code: "404", detail };
  if (status === 429) return { code: "429", detail };
  if (status >= 500) return { code: "500", detail };
  return { code: "generic", detail };
}

/**
 * Page load failures (queries) deserve the overlay only when the system is
 * actually broken (offline, 401/403/429, 5xx). A read that answers 404/400/409/
 * 422 means "no records / not open here", which the page shows as its own empty
 * state — never as the full-screen status overlay.
 */
export function queryErrorShouldSurface(error: unknown): boolean {
  const status = errorStatus(error);
  return status === undefined || !EMPTY_STATE_QUERY_STATUSES.has(status);
}

/**
 * Mutations only escalate to the page-level overlay when they are not the
 * user's fault (server crash, timeout, rate limit or a dropped connection).
 * Permission and not-found answers still surface because the action could not
 * be completed at all.
 */
export function mutationErrorShouldSurface(error: unknown): boolean {
  const status = errorStatus(error);
  if (status === undefined) return true;
  if (INLINE_ONLY_STATUSES.has(status)) return false;
  return true;
}
