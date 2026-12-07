"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import styles from "./reset.module.css";

type Step = "email" | "code" | "password" | "done";

interface ApiError {
  error?: { message?: string; fields?: Record<string, string[]> };
  message?: string;
}

/**
 * Forgot-password flow for every role: email → 6-digit code → new password.
 * The first step never says whether the address has an account.
 */
export default function ResetPasswordPage() {
  const [step, setStep] = React.useState<Step>("email");
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState("");
  const [proofToken, setProofToken] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  async function post<T>(path: string, body: unknown): Promise<T> {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await res.json().catch(() => ({}))) as T & ApiError;
    if (!res.ok) {
      const fieldMessage = payload.error?.fields
        ? Object.values(payload.error.fields)[0]?.[0]
        : undefined;
      throw new Error(
        fieldMessage ??
          payload.error?.message ??
          payload.message ??
          "Something went wrong. Try again in a moment.",
      );
    }
    return payload;
  }

  async function handleEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await post("/api/auth/password/forgot", { email });
      setStep("code");
      setNotice(
        `If ${email.trim().toLowerCase()} has a Zentra account, a 6-digit code is on its way. Check your inbox and spam folder.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const result = await post<{ proofToken: string }>("/api/auth/password/verify", {
        email,
        code,
      });
      setProofToken(result.proofToken);
      setStep("password");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await post("/api/auth/password/forgot", { email });
      setCode("");
      setNotice("A new code is on its way. Check your inbox and spam folder.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (password.length < 8) {
      setError("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await post("/api/auth/password/reset", { proofToken, password });
      setPassword("");
      setConfirm("");
      setProofToken("");
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  if (step === "done") {
    return (
      <AuthShell role="staff">
        <div className={styles.form}>
          <span
            aria-hidden="true"
            className="inline-flex size-9 items-center justify-center rounded-md border border-amber-200 bg-amber-50 text-amber-700"
          >
            <KeyRound size={18} />
          </span>
          <div className={styles.heading}>
            <h1 className={styles.title}>Password updated</h1>
            <p className={styles.subtitle}>
              Your new password is ready. Any other devices signed in with the old password have
              been signed out.
            </p>
          </div>
          <Button asChild size="lg" className={styles.submit}>
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell role="staff">
      {step === "email" ? (
        <form onSubmit={handleEmail} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Forgot password?</h1>
            <p className={styles.subtitle}>
              Enter the email on your account. If it has one, we will send a 6-digit code to reset
              the password.
            </p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="name@msat.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" disabled={loading} className={styles.submit}>
            {loading ? (
              <>
                <Loader2 size={16} className={styles.spinner} />
                Sending code
              </>
            ) : (
              "Send reset code"
            )}
          </Button>

          <p className={styles.signin}>
            Remembered it?{" "}
            <Link href="/login" className={styles.signinLink}>
              Back to sign in
            </Link>
          </p>
        </form>
      ) : null}

      {step === "code" ? (
        <form onSubmit={handleCode} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Enter the code</h1>
            <p className={styles.subtitle}>Type the 6-digit code sent to {email}.</p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="code">Verification code</Label>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              className={styles.codeInput}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
            <p className={styles.hint}>The code expires in 10 minutes.</p>
          </div>

          {notice ? (
            <p role="status" className={styles.notice}>
              {notice}
            </p>
          ) : null}

          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            disabled={loading || code.length !== 6}
            className={styles.submit}
          >
            {loading ? (
              <>
                <Loader2 size={16} className={styles.spinner} />
                Verifying
              </>
            ) : (
              "Verify code"
            )}
          </Button>

          <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={handleResend}>
            Resend code
          </Button>

          <p className={styles.signin}>
            Wrong address?{" "}
            <button
              type="button"
              className={`${styles.signinLink} bg-transparent p-0`}
              onClick={() => {
                setStep("email");
                setCode("");
                setError(null);
                setNotice(null);
              }}
            >
              Change email
            </button>
          </p>
        </form>
      ) : null}

      {step === "password" ? (
        <form onSubmit={handlePassword} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Choose a new password</h1>
            <p className={styles.subtitle}>
              Use at least 8 characters. Signing in will log out other devices.
            </p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="password">New password</Label>
            <div className={styles.passwordWrap}>
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={styles.passwordInput}
                required
              />
              <button
                type="button"
                className={styles.eyeButton}
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className={styles.field}>
            <Label htmlFor="confirm">Retype new password</Label>
            <div className={styles.passwordWrap}>
              <Input
                id="confirm"
                name="confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Repeat your new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={styles.passwordInput}
                required
              />
              <button
                type="button"
                className={styles.eyeButton}
                onClick={() => setShowConfirm((visible) => !visible)}
                aria-label={showConfirm ? "Hide password" : "Show password"}
                aria-pressed={showConfirm}
                title={showConfirm ? "Hide password" : "Show password"}
              >
                {showConfirm ? (
                  <EyeOff size={16} aria-hidden="true" />
                ) : (
                  <Eye size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}

          <Button type="submit" size="lg" disabled={loading} className={styles.submit}>
            {loading ? (
              <>
                <Loader2 size={16} className={styles.spinner} />
                Saving
              </>
            ) : (
              "Update password"
            )}
          </Button>

          <p className={styles.signin}>
            Already changed it?{" "}
            <Link href="/login" className={styles.signinLink}>
              Sign in
            </Link>
          </p>
        </form>
      ) : null}
    </AuthShell>
  );
}
