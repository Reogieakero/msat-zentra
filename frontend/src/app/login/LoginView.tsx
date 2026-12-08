"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BookOpenCheck,
  Eye,
  EyeOff,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { setAccessToken } from "@/lib/api/client";
import { isTeacherRole } from "@/lib/auth/roles";
import { loginErrorMessage } from "@/lib/auth/loginError";
import { homeForRole } from "@/lib/auth/home";
import { useTerm } from "@/lib/term/TermContext";
import { toast } from "@/components/ui/sonner";
import styles from "./login.module.css";

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "One sign-in, role-scoped access",
    text: "Your account opens only the desks your role owns.",
  },
  {
    icon: BookOpenCheck,
    title: "Living learner record",
    text: "Grades, attendance and support notes stay in sync all term.",
  },
  {
    icon: Timer,
    title: "Term-aware by default",
    text: "Every view follows the active school year and trimester.",
  },
];

const GLANCE = [
  { label: "Workspaces", value: "10" },
  { label: "Terms / year", value: "3" },
  { label: "Grade levels", value: "7–12" },
];

export function LoginView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setPromptRequired } = useTerm();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [agreed, setAgreed] = React.useState(false);
  const [remember, setRemember] = React.useState(true);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!agreed) {
      setError("Please agree to the Terms of Use and Privacy Policy to sign in.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/auth/login`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          // No portal: the account's own role decides which desk it enters.
          body: JSON.stringify({ email, password, remember }),
        },
      );
      let data: {
        error?: { message?: string };
        message?: string;
        role?: string;
        accessToken?: string;
      } = {};
      const contentType = res.headers.get("content-type") ?? "";
      if (contentType.includes("application/json")) {
        data = await res.json();
      }
      if (!res.ok) {
        const message = loginErrorMessage(res.status, data);
        setError(message);
        toast.error({ title: "Sign in failed", description: message });
        return;
      }
      if (data.accessToken) setAccessToken(data.accessToken, { persist: remember });

      queryClient.clear();
      setPromptRequired(isTeacherRole(data.role));
      toast.success({ title: "Signed in", description: "Redirecting you now." });
      router.push(homeForRole(data.role ?? ""));
    } catch (err) {
      const message = err instanceof Error ? err.message : "Something went wrong.";
      setError(message);
      toast.error({ title: "Sign in failed", description: message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.stage}>
        <section className={styles.formColumn}>
          <div className={styles.card}>
            <header className={styles.cardHead}>
              <span className={styles.cardIcon} aria-hidden="true">
                <LockKeyhole size={17} />
              </span>
              <div className={styles.cardHeadText}>
                <h1 className={styles.cardTitle}>Sign in</h1>
                <p className={styles.cardSubtitle}>
                  Use the school email and password issued to you.
                </p>
              </div>
            </header>

            <form className={styles.form} onSubmit={handleSubmit} noValidate>
              <div className={styles.field}>
                <Label htmlFor="email">School email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="name@msat.edu"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={styles.input}
                  required
                />
              </div>

              <div className={styles.field}>
                <div className={styles.passwordHead}>
                  <Label htmlFor="password">Password</Label>
                  <Link href="/login/reset" className={styles.forgot}>
                    Forgot password?
                  </Link>
                </div>
                <div className={styles.passwordWrap}>
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className={`${styles.input} ${styles.passwordInput}`}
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
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <label className={styles.remember}>
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(event) => setRemember(event.target.checked)}
                  className={styles.legalCheckBox}
                />
                <span>Remember me on this device</span>
              </label>

              {error ? (
                <p role="alert" className={styles.error}>
                  {error}
                </p>
              ) : null}

              <label className={styles.legalCheck}>
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                  className={styles.legalCheckBox}
                  required
                />
                <span>
                  I agree to the{" "}
                  <a
                    href="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.legalLink}
                  >
                    Terms of Use
                  </a>{" "}
                  and{" "}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.legalLink}
                  >
                    Privacy Policy
                  </a>
                  .
                </span>
              </label>

              <Button type="submit" disabled={loading || !agreed} className={styles.submit}>
                {loading ? (
                  <>
                    <Loader2 size={15} className={styles.spinner} />
                    Signing in
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </>
                )}
              </Button>

              <div className={styles.divider}>
                <span className={styles.dividerLine} />
                <span className={styles.dividerText}>or</span>
                <span className={styles.dividerLine} />
              </div>

              <GoogleButton
                intent="login"
                disabled={loading || !agreed}
                onError={setError}
                className={styles.google}
                label="Continue with Google"
              />

              <p className={styles.signup}>
                No account yet?{" "}
                <Link href="/register" className={styles.signupLink}>
                  Sign up
                </Link>
              </p>
            </form>
          </div>

          <p className={styles.support}>
            Forgot your password?{" "}
            <Link href="/login/reset" className={styles.supportLink}>
              Reset it with an emailed code
            </Link>
            .
          </p>
        </section>

        <section className={styles.intro}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowDot} aria-hidden="true" />
            Mati School of Arts and Trades
          </p>

          <h2 className={styles.title}>
            Every learner in focus, every desk in <span className={styles.titleAccent}>sync</span>
          </h2>

          <p className={styles.lede}>
            Zentra keeps grading, attendance, learner records and support work in one place —
            so the school sees a learner&apos;s whole term, not last month&apos;s printout.
          </p>

          <ul className={styles.highlights}>
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className={styles.highlight}>
                  <span className={styles.highlightIcon} aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className={styles.highlightText}>
                    <span className={styles.highlightTitle}>{item.title}</span>
                    <span className={styles.highlightBody}>{item.text}</span>
                  </span>
                </li>
              );
            })}
          </ul>

          <dl className={styles.glance}>
            {GLANCE.map((stat) => (
              <div key={stat.label} className={styles.glanceItem}>
                <dt>{stat.label}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </main>
  );
}
