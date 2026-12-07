"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { StatusOverlay } from "./StatusOverlay";
import {
  isPublicStatusRoute,
  subscribeStatus,
  type StatusRequest,
} from "@/lib/errors/status";
import { getAccessToken } from "@/lib/api/client";
import { decodeTokenIdentity } from "@/lib/auth/roles";
import { homeForRole } from "@/lib/auth/home";

/** Don't re-open the overlay for the same failure twice in a burst. */
const DEDUPE_WINDOW_MS = 1200;

/**
 * Listens for page-level status events (API client, role guards, React Query)
 * and renders the unified overlay above whichever desk the user is on. It never
 * navigates on its own — the actions inside the overlay are the only exits.
 */
export function StatusOverlayProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [request, setRequest] = React.useState<StatusRequest | null>(null);
  const lastKey = React.useRef({ key: "", at: 0 });
  const pathname = usePathname();

  React.useEffect(
    () =>
      subscribeStatus((next) => {
        const key = `${next.code}:${next.title ?? ""}`;
        const now = Date.now();
        if (key === lastKey.current.key && now - lastKey.current.at < DEDUPE_WINDOW_MS) {
          return;
        }
        lastKey.current = { key, at: now };
        setRequest(next);
      }),
    [],
  );

  // Read the role at render time — the access token can change (refresh,
  // sign-in) while the overlay is mounted.
  const identity = decodeTokenIdentity(getAccessToken());
  const homeHref = identity ? homeForRole(identity.role) : "/login";

  const retry = React.useCallback(() => {
    const hook = request?.retry;
    setRequest(null);
    if (hook) hook();
    else window.location.reload();
  }, [request]);

  const back = React.useCallback(() => {
    setRequest(null);
    if (window.history.length > 1) window.history.back();
    else window.location.href = homeHref;
  }, [homeHref]);

  const home = React.useCallback(() => {
    setRequest(null);
    window.location.href = homeHref;
  }, [homeHref]);

  const signIn = React.useCallback(() => {
    setRequest(null);
    // Full reload (not router.push): the session is gone, so drop every
    // in-memory query/state before the sign-in screen mounts.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login";
  }, []);

  return (
    <>
      {children}
      {request && !isPublicStatusRoute(pathname) ? (
        <StatusOverlay
          request={request}
          role={identity?.role ?? null}
          onRetry={retry}
          onBack={back}
          onHome={home}
          onSignIn={signIn}
        />
      ) : null}
    </>
  );
}
