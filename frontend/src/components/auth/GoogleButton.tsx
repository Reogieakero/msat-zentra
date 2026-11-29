"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createAuthClient } from "@/lib/supabase/client";
import { toast } from "@/components/ui/sonner";
import styles from "./GoogleButton.module.css";

type PortalRole = "student" | "parent" | "staff";

export interface GoogleButtonProps {
  /**
   * Portal the user is signing in/up through; scopes which roles may enter.
   * Omit it on the unified /login page — the verified email's own role decides.
   */
  role?: PortalRole;
  intent: "login" | "signup";
  /** Button copy; defaults to the intent-appropriate label. */
  label?: string;
  disabled?: boolean;
  className?: string;
  /** Surfaces an inline error in the parent form. */
  onError?: (message: string) => void;
}

/**
 * Starts the Supabase Auth Google round-trip. Supabase owns the OAuth
 * conversation; `/auth/callback` exchanges its session for the app's JWT.
 */
export function GoogleButton({
  role,
  intent,
  label,
  disabled,
  className,
  onError,
}: GoogleButtonProps) {
  const [loading, setLoading] = React.useState(false);

  async function handleClick() {
    setLoading(true);
    onError?.("");
    try {
      if (role) window.sessionStorage.setItem("zentra.oauth.role", role);
      else window.sessionStorage.removeItem("zentra.oauth.role");
      window.sessionStorage.setItem("zentra.oauth.intent", intent);
      const supabase = createAuthClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) {
        onError?.(error.message);
        toast.error({ title: "Google sign-in failed", description: error.message });
        setLoading(false);
      }
      // On success the browser is already navigating to Google.
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      onError?.(message);
      toast.error({ title: "Google sign-in failed", description: message });
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={`${styles.btn}${className ? ` ${className}` : ""}`}
      disabled={disabled || loading}
      onClick={handleClick}
    >
      {loading ? (
        <>
          <Loader2 size={16} className={styles.spinner} />
          Connecting to Google
        </>
      ) : (
        <>
          <GoogleIcon />
          {label ?? (intent === "signup" ? "Sign up with Google" : "Sign in with Google")}
        </>
      )}
    </Button>
  );
}

function GoogleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 48 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}
