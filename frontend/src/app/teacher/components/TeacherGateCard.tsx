"use client";

import type * as React from "react";
import { KeyRound } from "lucide-react";

import { DeskGateCard } from "@/components/shared/desk-gate-card/DeskGateCard";

/** Where the gate cards send a teacher: the classes page opens its code drawer. */
export const TEACHER_CODE_HREF = "/teacher/classes?link=1";

interface Props {
  title: string;
  /** One line under the title naming what the page needs. */
  subtitle: string;
  /** Status chip text — "Not linked yet", "Term not entered", … */
  status: string;
  tone?: "amber" | "neutral" | "green";
  description: string;
  termLabel: string;
  /** Optional "how this works" lines shown in the muted info block. */
  facts?: string[];
  actionLabel?: string;
  href?: string;
  icon?: React.ComponentType<{ size?: number | string; "aria-hidden"?: boolean }>;
  /** Editor-facing label for the action, read by screen readers. */
  actionAriaLabel?: string;
}

/**
 * The shared "you cannot use this page yet" card for the teacher desks —
 * grading, lock-grades and attendance all render it so an unlinked code, an
 * unentered term or an empty load looks exactly like the My Classes action
 * card. Its action deep-links to /teacher/classes?link=1, which opens the
 * teacher-code drawer there automatically.
 */
export function TeacherGateCard({
  title,
  subtitle,
  status,
  tone = "amber",
  description,
  termLabel,
  facts,
  actionLabel = "Link now",
  href = TEACHER_CODE_HREF,
  icon: Icon = KeyRound,
  actionAriaLabel,
}: Props) {
  return (
    <DeskGateCard
      title={title}
      subtitle={subtitle}
      status={status}
      tone={tone}
      description={description}
      termLabel={termLabel}
      facts={facts}
      hint="Opens on My Classes"
      actionLabel={actionLabel}
      href={href}
      icon={Icon}
      actionAriaLabel={actionAriaLabel}
    />
  );
}
