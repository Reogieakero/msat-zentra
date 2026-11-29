"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ArrowLeft, RotateCw, LogIn } from "lucide-react";
import { FluidBackground } from "@/components/auth/FluidBackground";
import {
  STATUS_PRESETS,
  type StatusCode,
} from "@/lib/errors/status";
import { STATUS_ICONS } from "./status-icons";
import styles from "./status.module.css";

export type StatusVariant = StatusCode;

export interface StatusPageProps {
  code?: StatusVariant;
  title?: string;
  description?: string;
  onRetry?: () => void;
  onBack?: () => void;
  backHref?: string;
}

const SHOW_RETRY: ReadonlySet<StatusVariant> = new Set([
  "429",
  "500",
  "offline",
  "generic",
]);

/**
 * Standalone status screen — what a direct visit to `/errors/<code>` (or a
 * root-level crash boundary) renders. Inside the app, the same copy is shown
 * by `StatusOverlay` over the user's own desk instead of navigating here.
 */
export function StatusPage({
  code = "generic",
  title,
  description,
  onRetry,
  onBack,
  backHref,
}: StatusPageProps) {
  const preset = STATUS_PRESETS[code];
  const Icon = STATUS_ICONS[code];

  const heading = title ?? preset.title;
  const body = description ?? preset.description;
  const showRetry = Boolean(onRetry) || SHOW_RETRY.has(code);
  const isSignIn = code === "401";

  return (
    <main className={styles.wrap} role="alert" aria-live="assertive">
      <FluidBackground />

      <div className={styles.card}>
        <div className={styles.codeBlock} aria-hidden="true">
          <Icon className={styles.codeIcon} />
        </div>

        <div className={styles.content}>
          <div className={styles.iconRow}>
            <span className={styles.eyebrow}>Zentra</span>
            <span className={styles.codeLabel}>
              {code === "offline" || code === "generic" ? "System" : code}
            </span>
          </div>

          <h1 className={styles.title}>{heading}</h1>
          <p className={styles.description}>{body}</p>
          <p className={styles.hint}>{preset.hint}</p>

          <div className={styles.actions}>
            {isSignIn ? (
              <Button variant="default" size="lg" onClick={() => (window.location.href = backHref ?? "/login")}>
                <LogIn />
                Sign in again
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={
                    onBack ??
                    (backHref
                      ? () => (window.location.href = backHref)
                      : () => history.back())
                  }
                >
                  <ArrowLeft />
                  Back
                </Button>

                {showRetry ? (
                  <Button
                    variant="default"
                    size="lg"
                    onClick={onRetry ?? (() => location.reload())}
                  >
                    <RotateCw />
                    Try again
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>

      <p className={styles.footnote}>
        Mati School of Arts and Trades · Student Information System
      </p>
    </main>
  );
}
