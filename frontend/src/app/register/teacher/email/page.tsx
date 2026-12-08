"use client";

import * as React from "react";
import Link from "next/link";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PH_MOBILE_MESSAGE, isValidPhMobile, sanitizePhoneInput } from "@/lib/phone";
import styles from "../../complete/complete.module.css";

type Step = "credentials" | "code" | "details" | "done";

interface ApiError {
  error?: { message?: string; fields?: Record<string, string[]> };
  message?: string;
}

/**
 * Teacher sign-up with email + password, the alternative to the Google card on
 * /register. The code only proves the email address — it is not a login step.
 * The account is created by the last request and then waits for the
 * administrator, exactly like a Google sign-up.
 */
export default function TeacherEmailSignupPage() {
  const [step, setStep] = React.useState<Step>("credentials");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [proofToken, setProofToken] = React.useState("");
  const [fullName, setFullName] = React.useState("");
  const [suffix, setSuffix] = React.useState("");
  const [contactNumber, setContactNumber] = React.useState("");
  const [employeeId, setEmployeeId] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [notice, setNotice] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [agreed, setAgreed] = React.useState(false);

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

  async function handleCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (!agreed) {
      setError("Please agree to the Terms of Use and Privacy Policy to continue.");
      return;
    }
    if (password.length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      await post("/api/auth/register/teacher/start", { email });
      setStep("code");
      setNotice(`We sent a 6-digit code to ${email.trim().toLowerCase()}. It expires in 10 minutes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const result = await post<{ proofToken: string }>(
        "/api/auth/register/teacher/verify",
        { email, code },
      );
      setProofToken(result.proofToken);
      setStep("details");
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
      await post("/api/auth/register/teacher/start", { email });
      setCode("");
      setNotice("A new code is on its way. Check your inbox and spam folder.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    if (contactNumber && !isValidPhMobile(contactNumber)) {
      setError(PH_MOBILE_MESSAGE);
      return;
    }
    setLoading(true);
    try {
      await post("/api/auth/register/teacher/complete", {
        proofToken,
        password,
        fullName,
        suffix: suffix || undefined,
        contactNumber: contactNumber || undefined,
        employeeId: employeeId || undefined,
        department: department || undefined,
      });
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
        <div className={styles.panel}>
          <span aria-hidden="true" className="mb-1 inline-flex size-9 items-center justify-center rounded-md border border-amber-200 bg-amber-50 text-amber-700">
            <MailCheck size={18} />
          </span>
          <h1 className={styles.title}>Request submitted</h1>
          <p className={styles.subtitle}>
            Your teacher account is waiting for administrator approval. Once it is approved you can
            sign in with this email and password.
          </p>
          <Button asChild size="lg">
            <Link href="/login/staff">Back to staff sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell role="staff">
      {step === "credentials" ? (
        <form onSubmit={handleCredentials} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Sign up with email</h1>
            <p className={styles.subtitle}>
              Create a teacher account with an email and password. We will send a code to confirm
              the address before your details.
            </p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@msat.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <Label htmlFor="password">Password</Label>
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
                {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div className={styles.field}>
            <Label htmlFor="confirm">Confirm password</Label>
            <div className={styles.passwordWrap}>
              <Input
                id="confirm"
                name="confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Repeat your password"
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
                {showConfirm ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <label className={styles.legalCheck}>
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className={styles.legalCheckBox}
              required
            />
            <span>
              I agree to the{" "}
              <Link href="/terms" target="_blank" rel="noopener noreferrer" className={styles.legalLink}>
                Terms of Use
              </Link>{" "}
              and{" "}
              <Link href="/privacy" target="_blank" rel="noopener noreferrer" className={styles.legalLink}>
                Privacy Policy
              </Link>
              .
            </span>
          </label>

          {error ? (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          ) : null}

          <Button
            type="submit"
            size="lg"
            disabled={loading || !agreed}
            className={styles.submit}
          >
            {loading ? (
              <>
                <Loader2 size={16} className={styles.spinner} />
                Sending code
              </>
            ) : (
              "Send verification code"
            )}
          </Button>

          <p className={styles.signin}>
            Prefer Google?{" "}
            <Link href="/register" className={styles.signinLink}>
              Go back
            </Link>
          </p>
        </form>
      ) : null}

      {step === "code" ? (
        <form onSubmit={handleVerify} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Confirm your email</h1>
            <p className={styles.subtitle}>Enter the 6-digit code we sent to {email}.</p>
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
              className="text-center text-lg font-semibold tracking-[0.35em]"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              required
            />
            <p className={styles.hint}>The code expires in 10 minutes.</p>
          </div>

          {notice ? (
            <p role="status" className={styles.hint}>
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
              "Verify email"
            )}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={loading}
            onClick={handleResend}
          >
            Resend code
          </Button>

          <p className={styles.signin}>
            Wrong address?{" "}
            <button
              type="button"
              className={`${styles.signinLink} bg-transparent p-0`}
              onClick={() => {
                setStep("credentials");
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

      {step === "details" ? (
        <form onSubmit={handleDetails} className={styles.form} noValidate>
          <div className={styles.heading}>
            <h1 className={styles.title}>Teacher account details</h1>
            <p className={styles.subtitle}>
              Confirm your personal details. An administrator reviews them before your account is
              activated.
            </p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              placeholder="Juan Dela Cruz"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <div className={styles.field}>
            <Label htmlFor="suffix">Name extension (optional)</Label>
            <Input
              id="suffix"
              name="suffix"
              placeholder="Jr., Sr., III"
              value={suffix}
              onChange={(e) => setSuffix(e.target.value)}
            />
          </div>

          <div className={styles.field}>
            <Label htmlFor="contactNumber">Contact number (optional)</Label>
            <Input
              id="contactNumber"
              name="contactNumber"
              type="tel"
              autoComplete="tel"
              inputMode="numeric"
              placeholder="09XXXXXXXXX or +639XXXXXXXXX"
              value={contactNumber}
              onChange={(e) => setContactNumber(sanitizePhoneInput(e.target.value))}
            />
            <p className={styles.hint}>Philippine mobile number (digits only).</p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="employeeId">Employee ID (optional)</Label>
            <Input
              id="employeeId"
              name="employeeId"
              autoComplete="off"
              placeholder="e.g. EMP-001"
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
            />
            <p className={styles.hint}>
              Helps the administrator match your request to the school&apos;s staff records.
            </p>
          </div>

          <div className={styles.field}>
            <Label htmlFor="department">Department / teaching area (optional)</Label>
            <Input
              id="department"
              name="department"
              autoComplete="off"
              placeholder="e.g. Mathematics"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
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
                Submitting
              </>
            ) : (
              "Finish sign up"
            )}
          </Button>

          <p className={styles.signin}>
            Already approved?{" "}
            <Link href="/login/staff" className={styles.signinLink}>
              Sign in
            </Link>
          </p>
        </form>
      ) : null}
    </AuthShell>
  );
}
