"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/button";
import { setAccessToken } from "@/lib/api/client";
import { isTeacherRole } from "@/lib/auth/roles";
import { homeForRole } from "@/lib/auth/home";
import { useTerm } from "@/lib/term/TermContext";
import { createAuthClient } from "@/lib/supabase/client";
import styles from "./callback.module.css";

type PortalRole = "student" | "parent" | "staff";
type Phase = "working" | "pending" | "error";

interface ExchangeResponse {
  accessToken?: string;
  role?: string;
  status?: "pending" | "needsProfile" | "noAccount";
  portal?: PortalRole;
  error?: { message?: string };
  message?: string;
}

/**
 * Supabase Auth lands here after the Google consent screen. The Supabase
 * session is only a bridge: we exchange its access token for the app's own JWT
 * and then drop the Supabase session.
 */
export default function GoogleCallbackPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setPromptRequired } = useTerm();
  const started = React.useRef(false);

  const [portalRole, setPortalRole] = React.useState<PortalRole>("student");
  const [phase, setPhase] = React.useState<Phase>("working");
  const [message, setMessage] = React.useState("Completing your Google sign-in…");

  React.useEffect(() => {
    if (started.current) return;
    started.current = true;

    const storedRole = window.sessionStorage.getItem("zentra.oauth.role");
    // No stored portal (the unified /login page sends none): the exchange lets
    // the verified email's own role decide which desk it enters.
    const portal: PortalRole | null =
      storedRole === "student" || storedRole === "parent" || storedRole === "staff"
        ? storedRole
        : null;
    const intent = window.sessionStorage.getItem("zentra.oauth.intent") === "signup"
      ? "signup"
      : "login";

    void (async () => {
      if (portal) setPortalRole(portal);
      const supabase = createAuthClient();
      try {
        let { data } = await supabase.auth.getSession();
        // The browser client exchanges the PKCE code on first init; give it one
        // more tick before giving up on a slow round-trip.
        if (!data.session) {
          await new Promise((resolve) => setTimeout(resolve, 700));
          data = (await supabase.auth.getSession()).data;
        }
        const accessToken = data.session?.access_token;
        if (!accessToken) {
          throw new Error("Google sign-in could not be completed. Please try again.");
        }

        const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
        const res = await fetch(`${base}/api/auth/google/exchange`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            supabaseAccessToken: accessToken,
            ...(portal ? { role: portal } : {}),
            intent,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as ExchangeResponse;

        if (!res.ok) {
          throw new Error(
            payload.error?.message ??
              payload.message ??
              "We could not finish signing you in. Go back and try again.",
          );
        }

        if (payload.accessToken) {
          setAccessToken(payload.accessToken);
          queryClient.clear();
          setPromptRequired(isTeacherRole(payload.role));
          // The app JWT is the session from here on; never keep the Supabase one.
          void supabase.auth.signOut({ scope: "local" });
          router.replace(homeForRole(payload.role ?? ""));
          return;
        }

        if (payload.status === "needsProfile") {
          // Keep the Supabase session: the completion page re-sends its token
          // to finish the sign-up, then clears it itself.
          router.replace(
            payload.role === "subject_teacher" || payload.role === "adviser"
              ? "/register/teacher/complete"
              : "/register/complete",
          );
          return;
        }

        if (payload.status === "noAccount") {
          window.sessionStorage.removeItem("zentra.oauth.role");
          window.sessionStorage.removeItem("zentra.oauth.intent");
          void supabase.auth.signOut({ scope: "local" });
          // No Zentra account behind that Google identity: send them to the
          // sign-up page, which explains it and starts a teacher request.
          router.replace("/register?reason=no-account");
          return;
        }

        window.sessionStorage.removeItem("zentra.oauth.role");
        window.sessionStorage.removeItem("zentra.oauth.intent");
        void supabase.auth.signOut({ scope: "local" });
        setMessage("Your account is waiting for school approval.");
        setPhase("pending");
      } catch (err) {
        void supabase.auth.signOut({ scope: "local" });
        setMessage(err instanceof Error ? err.message : "Something went wrong.");
        setPhase("error");
      }
    })();
  }, [queryClient, router, setPromptRequired]);

  return (
    <AuthShell role={portalRole}>
      <div className={styles.panel}>
        {phase === "working" ? (
          <>
            <h1 className={styles.title}>Signing you in</h1>
            <p className={styles.subtitle}>
              <Loader2 size={16} className={styles.spinner} />
              {message}
            </p>
          </>
        ) : null}

        {phase === "pending" ? (
          <>
            <h1 className={styles.title}>Request received</h1>
            <p className={styles.subtitle}>
              {message} You can sign in once the school office has approved your account.
            </p>
            <Button asChild size="lg">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </>
        ) : null}

        {phase === "error" ? (
          <>
            <h1 className={styles.title}>Sign-in failed</h1>
            <p className={styles.error} role="alert">
              {message}
            </p>
            <Button asChild size="lg">
              <Link href="/login">Try again</Link>
            </Button>
          </>
        ) : null}
      </div>
    </AuthShell>
  );
}
