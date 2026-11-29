"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { LandingPage } from "@/components/landing/LandingPage";
import { getAccessToken, subscribeAuthChange } from "@/lib/api/client";
import { decodeTokenIdentity } from "@/lib/auth/roles";
import { homeForRole } from "@/lib/auth/home";

type SessionSnapshot =
  | { kind: "unknown" }
  | { kind: "signedOut" }
  | { kind: "signedIn"; role: string };

// The server (and the hydration pass) cannot read localStorage, so it renders
// neither the landing page nor a redirect until the client snapshot arrives.
const SERVER_SNAPSHOT: SessionSnapshot = { kind: "unknown" };

/** Whether the token in storage is still within its `exp`. */
function isLiveToken(token: string): boolean {
  try {
    // JWT payloads are base64url; atob only understands standard base64.
    const { exp } = JSON.parse(
      atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
    ) as { exp?: unknown };
    return typeof exp !== "number" || exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

function computeSnapshot(): SessionSnapshot {
  const token = getAccessToken();
  if (!token) return { kind: "signedOut" };
  // decodeTokenIdentity does not check `exp`; an expired access token is a
  // signed-out visitor here (the API client still refreshes it on the next call).
  const identity = decodeTokenIdentity(token);
  if (!identity || !isLiveToken(token)) return { kind: "signedOut" };
  return { kind: "signedIn", role: identity.role };
}

// `useSyncExternalStore` re-reads the snapshot on every render, so the result
// has to be cached until the underlying token actually changes.
let cachedToken: string | null | undefined;
let cachedSnapshot: SessionSnapshot = SERVER_SNAPSHOT;

function getSnapshot(): SessionSnapshot {
  const token = getAccessToken();
  if (token !== cachedToken) {
    cachedToken = token;
    cachedSnapshot = computeSnapshot();
  }
  return cachedSnapshot;
}

function getServerSnapshot(): SessionSnapshot {
  return SERVER_SNAPSHOT;
}

export default function Page() {
  const router = useRouter();
  const session = React.useSyncExternalStore(
    subscribeAuthChange,
    getSnapshot,
    getServerSnapshot,
  );
  const role = session.kind === "signedIn" ? session.role : null;

  React.useEffect(() => {
    if (role) router.replace(homeForRole(role));
  }, [role, router]);

  // Unknown (server render) and signed-in both render nothing: the landing page
  // must never flash for an authenticated visitor before the replace lands.
  if (session.kind !== "signedOut") return null;

  return <LandingPage />;
}
