"use client";

import * as React from "react";
import Link from "next/link";
import { BadgeCheck, Briefcase, MailCheck, UserRoundCheck } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/button";
import styles from "./register.module.css";

const STEPS = [
  {
    icon: MailCheck,
    title: "Choose how to sign up",
    text: "Use a Google account, or an email and password with a code to confirm the address.",
  },
  {
    icon: UserRoundCheck,
    title: "Confirm your details",
    text: "Name, contact number, employee ID and teaching area, for the administrator to verify.",
  },
  {
    icon: BadgeCheck,
    title: "Wait for approval",
    text: "The administrator reviews every request before the account can sign in.",
  },
];

export default function RegisterPage() {
  const [notice, setNotice] = React.useState<string | null>(null);

  // /auth/callback bounces an unrecognised Google account here with
  // ?reason=no-account so the visitor knows why they landed on sign up.
  // Read it after mount (URL is browser-only) and set the notice in a callback
  // tick — a synchronous setState inside an effect trips the React compiler.
  React.useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get("reason");
    if (reason !== "no-account") return;
    const id = window.setTimeout(() => {
      setNotice(
        "That Google account has no Zentra account yet. Continue below to request a teacher account with it.",
      );
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <AuthShell role="staff">
      <div className={styles.card}>
        <header className={styles.heading}>
          <span className={styles.icon} aria-hidden="true">
            <Briefcase size={18} />
          </span>
          <div>
            <h1 className={styles.title}>Teacher sign up</h1>
            <p className={styles.subtitle}>
              Sign up with a Google account or an email and password. The school administrator
              verifies every teacher account.
            </p>
          </div>
        </header>

        {notice ? (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        ) : null}

        <GoogleButton
          role="staff"
          intent="signup"
          label="Sign up with Google"
          className={styles.google}
          onError={(message) => message && setNotice(message)}
        />

        <div className={styles.divider} aria-hidden="true">
          <span className={styles.dividerLine} />
          <span className={styles.dividerText}>or</span>
          <span className={styles.dividerLine} />
        </div>

        <Button asChild variant="outline" size="lg" className={styles.manual}>
          <Link href="/register/teacher/email">Sign up with email &amp; password</Link>
        </Button>

        <ol className={styles.steps}>
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className={styles.step}>
                <span className={styles.stepIcon} aria-hidden="true">
                  <Icon size={15} />
                </span>
                <span className={styles.stepText}>
                  <span className={styles.stepTitle}>
                    <span className={styles.stepIndex}>{index + 1}</span>
                    {step.title}
                  </span>
                  <span className={styles.stepBody}>{step.text}</span>
                </span>
              </li>
            );
          })}
        </ol>

        <p className={styles.note}>
          This page creates <strong>teacher</strong> accounts only. Nurse, guidance, ADM
          coordinator, registrar, record keeper, principal and administrator accounts are
          provisioned by the school.
        </p>

        <p className={styles.signin}>
          Already approved?{" "}
          <Link href="/login" className={styles.signinLink}>
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
