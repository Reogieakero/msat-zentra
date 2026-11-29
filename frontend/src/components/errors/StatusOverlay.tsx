"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  Database,
  HeartHandshake,
  Hourglass,
  LayoutDashboard,
  LifeBuoy,
  Lock,
  LogIn,
  MapPinOff,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  UserCog,
  Wifi,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  StickerWall,
  type StickerWallItem,
} from "@/components/aicanvas/sticker-wall";
import {
  STATUS_PRESETS,
  type StatusCode,
  type StatusRequest,
} from "@/lib/errors/status";
import { STATUS_ICONS, STATUS_LABELS } from "./status-icons";
import { roleLabel } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import matrixStyles from "@/components/ui/message-overlay.module.css";
import styles from "./status-overlay.module.css";

type StickerSpec = Omit<StickerWallItem, "id" | "x" | "y" | "rotate">;

/** Where the stickers sit — a loose scatter, like a real wall of notes. */
const SLOTS = [
  { x: 12, y: 14, rotate: -6 },
  { x: 34, y: 38, rotate: 4 },
  { x: 54, y: 12, rotate: -3 },
  { x: 76, y: 34, rotate: 6 },
  { x: 88, y: 66, rotate: -5 },
  { x: 12, y: 68, rotate: 5 },
  { x: 38, y: 84, rotate: -4 },
  { x: 64, y: 76, rotate: 7 },
  { x: 86, y: 90, rotate: -3 },
  { x: 24, y: 50, rotate: 3 },
];

const REASSURANCE: StickerSpec[] = [
  { label: "Saved", icon: <ShieldCheck />, tone: "green" },
  { label: "Nothing lost", icon: <Lock />, tone: "blue" },
  { label: "Your data is safe", icon: <Database />, tone: "mint" },
];

const BY_STATUS: Record<StatusCode, StickerSpec[]> = {
  "401": [
    { label: "Sign in again", icon: <LogIn />, tone: "blue" },
    { label: "Session expired", icon: <Hourglass />, tone: "orange" },
  ],
  "403": [
    { label: "Ask an admin", icon: <UserCog />, tone: "orange" },
    { label: "Your own desk", icon: <LayoutDashboard />, tone: "blue" },
  ],
  "404": [
    { label: "Wrong turn", icon: <MapPinOff />, tone: "orange" },
    { label: "Go back", icon: <ArrowLeft />, tone: "yellow" },
  ],
  "429": [
    { label: "One moment", icon: <Hourglass />, tone: "orange" },
    { label: "Almost there", icon: <Sparkles />, tone: "pink" },
  ],
  "500": [
    { label: "Not your fault", icon: <HeartHandshake />, tone: "pink" },
    { label: "We're on it", icon: <LifeBuoy />, tone: "violet" },
  ],
  offline: [
    { label: "Check Wi-Fi", icon: <Wifi />, tone: "orange" },
    { label: "Try again", icon: <RefreshCw />, tone: "yellow" },
  ],
  generic: [
    { label: "We're on it", icon: <LifeBuoy />, tone: "violet" },
    { label: "Try again", icon: <RefreshCw />, tone: "yellow" },
  ],
};

function buildStickers(code: StatusCode): StickerWallItem[] {
  const specific = BY_STATUS[code];
  const all = [...specific, ...REASSURANCE, ...specific.slice(0, 2)];
  return all.slice(0, SLOTS.length).map((spec, index) => ({
    ...spec,
    id: `${code}-${index}`,
    ...SLOTS[index],
  }));
}

export interface StatusOverlayProps {
  request: StatusRequest;
  /** Zentra role of the signed-in user; drives the eyebrow label. */
  role?: string | null;
  onRetry: () => void;
  onBack: () => void;
  onHome: () => void;
  onSignIn: () => void;
}

/**
 * The one page-level status surface: every 401/403/404/429/500/offline state
 * is shown here, in place, over the desk the person is already on.
 *
 * Layout follows the AI Canvas sticker wall: the headline sits at the top, a
 * draggable wall of pastel icon stickers fills the middle, and the only exits
 * are real actions in the footer. There is deliberately no close button, Esc
 * handler or backdrop dismissal — the message stays until the person signs in,
 * retries, or leaves for their own workspace.
 */
export function StatusOverlay({
  request,
  role,
  onRetry,
  onBack,
  onHome,
  onSignIn,
}: StatusOverlayProps) {
  const preset = STATUS_PRESETS[request.code];
  const tone = preset.tone;
  const Icon = STATUS_ICONS[request.code];
  const reduceMotion = useReducedMotion() ?? false;
  const titleId = React.useId();
  const descriptionId = React.useId();

  const title = request.title ?? preset.title;
  const description = request.description ?? preset.description;
  const hint = request.hint ?? preset.hint;
  const stickers = React.useMemo(
    () => buildStickers(request.code),
    [request.code],
  );

  if (typeof document === "undefined") return null;

  const actionButton = (
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    variant: "default" | "outline" = "outline",
    autoFocus = false,
  ) => (
    <Button
      key={label}
      variant={variant}
      size="sm"
      className="h-8 px-3 text-[12px]"
      onClick={onClick}
      autoFocus={autoFocus}
    >
      {icon}
      {label}
    </Button>
  );

  const actions =
    request.code === "401"
      ? actionButton("Sign in again", <LogIn aria-hidden />, onSignIn, "default", true)
      : request.code === "403" || request.code === "404"
        ? [
            actionButton("Go back", <ArrowLeft aria-hidden />, onBack),
            actionButton(
              "My workspace",
              <LayoutDashboard aria-hidden />,
              onHome,
              "default",
              true,
            ),
          ]
        : [
            actionButton("My workspace", <LayoutDashboard aria-hidden />, onHome),
            actionButton(
              "Try again",
              <RotateCw aria-hidden />,
              onRetry,
              "default",
              true,
            ),
          ];

  const overlay = (
    <div
      className={cn(
        "pointer-events-auto fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px] dark:bg-black/75",
        matrixStyles.scrim,
      )}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      aria-live="assertive"
    >
      <motion.div
        className={cn(
          "relative flex w-full max-w-[46rem] min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-2xl",
        )}
        initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.16, ease: "easeOut" }}
      >
        <div className={styles.glow} aria-hidden />

        <div className="relative px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-lg border",
                tone === "danger"
                  ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
                  : tone === "warning"
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    : "border-border bg-muted text-muted-foreground",
              )}
              aria-hidden
            >
              <Icon size={15} />
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
              Zentra{role ? ` · ${roleLabel(role)}` : ""}
            </span>
            <span className="shrink-0 rounded-md border border-border bg-muted px-1.5 py-0.5 text-[12px] font-semibold text-muted-foreground">
              {STATUS_LABELS[request.code]}
            </span>
          </div>

          <h2
            id={titleId}
            className="mt-3 text-[21px] leading-tight font-semibold tracking-[-0.015em] text-foreground sm:text-[23px]"
          >
            {title}
          </h2>
          <p
            id={descriptionId}
            className="mt-1.5 max-w-[34rem] text-[13px] leading-[1.6] text-muted-foreground"
          >
            {description}
          </p>

          <p
            className={cn(
              "mt-3 inline-flex max-w-full rounded-lg border px-3 py-2 text-[12px] leading-[1.5]",
              tone === "danger"
                ? "border-red-500/25 bg-red-500/5 text-red-700 dark:text-red-400"
                : tone === "warning"
                  ? "border-amber-500/25 bg-amber-500/5 text-amber-700 dark:text-amber-400"
                  : "border-border bg-muted/40 text-muted-foreground",
            )}
          >
            {hint}
          </p>
        </div>

        <div className={styles.wallArea}>
          <StickerWall items={stickers} ariaLabel="Reassurance stickers" />
        </div>

        <div className="relative flex items-center gap-2 border-t border-border bg-muted/30 px-4 py-3 sm:px-6">
          <span className="mr-auto hidden text-[12px] text-muted-foreground sm:block">
            This stays open until the issue is resolved.
          </span>
          <span className="ml-auto flex items-center gap-2">{actions}</span>
        </div>

        {request.detail ? (
          <details className={styles.details}>
            <summary className={styles.summary}>Technical details</summary>
            <p className={styles.detailText}>{request.detail}</p>
          </details>
        ) : null}
      </motion.div>
    </div>
  );

  return createPortal(overlay, document.body);
}
