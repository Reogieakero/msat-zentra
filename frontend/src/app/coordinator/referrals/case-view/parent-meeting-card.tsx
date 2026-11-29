"use client";
import type { ReactNode } from "react";
import {
  CalendarCheck,
  ExternalLink,
  FileText,
  Info,
  NotebookPen,
  UserRound,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  formatManilaDateLong,
  formatManilaTime,
  friendlyWords,
  venueLabel,
} from "@/services/coordinator/labels";
import {
  formatCountdown,
  useMeetingTiming,
  type ParentMeetingItem,
} from "./components/use-meeting-timing";
import { useMeetingOutcome } from "./components/use-meeting-outcome";
import { OutcomeDialog } from "./components/outcome-dialog";
export type { ParentMeetingItem } from "./components/use-meeting-timing";

// Plain status labels (never pills) — same palette as the referrals table.
const STATUS_COLOR = {
  blue: "oklch(0.6 0.16 250)",
  green: "oklch(0.62 0.15 150)",
  amber: "oklch(0.769 0.188 70.08)",
  red: "var(--destructive)",
} as const;

function StatusText({
  tone,
  children,
}: {
  tone: keyof typeof STATUS_COLOR;
  children: ReactNode;
}) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[12px] font-semibold leading-snug"
      style={{ color: STATUS_COLOR[tone] }}
    >
      <span
        className="size-1.5 rounded-full"
        style={{ backgroundColor: STATUS_COLOR[tone] }}
        aria-hidden
      />
      {children}
    </span>
  );
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function LogSection({
  icon,
  title,
  hint,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <p className="m-0 flex items-baseline justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden>{icon}</span>
          {title}
        </span>
        {hint ? (
          <span className="shrink-0 font-medium normal-case tracking-normal">
            {hint}
          </span>
        ) : null}
      </p>
      {children}
    </div>
  );
}

/** The attendance log, rendered in the parent-meeting card itself. */
function MeetingLogDetails({ meeting: m }: { meeting: ParentMeetingItem }) {
  const attendees = m.attendees ?? [];
  const attachments = m.attachments ?? [];
  const hasDetails =
    attendees.length > 0 ||
    attachments.length > 0 ||
    Boolean(m.minutesOfMeeting) ||
    Boolean(m.attendanceLogbookRef);
  if (!hasDetails) return null;
  return (
    <div className="flex flex-col gap-2.5 rounded-md border border-border bg-muted/20 px-2.5 py-2">
      <dl className="m-0 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border">
        <div className="flex items-start gap-2 bg-card px-2.5 py-1.5">
          <UserRound
            size={13}
            className="mt-0.5 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Booked by
            </dt>
            <dd className="m-0 truncate text-[12px] font-medium text-foreground">
              {m.recordedBy || "—"}
            </dd>
          </div>
        </div>
        <div className="flex items-start gap-2 bg-card px-2.5 py-1.5">
          <NotebookPen
            size={13}
            className="mt-0.5 shrink-0 text-muted-foreground"
            aria-hidden
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Logbook ref
            </dt>
            <dd className="m-0 truncate font-mono text-[12px] font-medium text-foreground">
              {m.attendanceLogbookRef || "—"}
            </dd>
          </div>
        </div>
      </dl>

      {attendees.length > 0 ? (
        <LogSection
          icon={<Users size={12} />}
          title="Attendees"
          hint={`${attendees.length} present`}
        >
          <ul className="m-0 grid list-none gap-1 p-0">
            {attendees.map((a, idx) => (
              <li
                key={`${a.name}-${idx}`}
                className="flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1"
              >
                <span
                  className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground"
                  aria-hidden
                >
                  {initialsOf(a.name)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">
                  {a.name}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                  {friendlyWords(a.role)}
                </span>
              </li>
            ))}
          </ul>
        </LogSection>
      ) : null}

      {attachments.length > 0 ? (
        <LogSection
          icon={<FileText size={12} />}
          title="Documents"
          hint={`${attachments.length} attached`}
        >
          <ul className="m-0 grid list-none gap-1 p-0">
            {attachments.map((d) => (
              <li key={d.id}>
                <a
                  href={d.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={d.fileName}
                  className="group flex items-center gap-2 rounded-md border border-border bg-card px-2 py-1 text-[12px] text-foreground transition-colors hover:border-primary/40 hover:bg-muted/60"
                >
                  <FileText
                    size={13}
                    className="shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 truncate">{d.fileName}</span>
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground group-hover:text-foreground">
                    Open
                  </span>
                  <ExternalLink
                    size={11}
                    className="shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                </a>
              </li>
            ))}
          </ul>
        </LogSection>
      ) : null}

      {m.minutesOfMeeting ? (
        <LogSection icon={<NotebookPen size={12} />} title="Minutes of meeting">
          <div className="rounded-r-md border-l-2 border-amber-500/60 bg-card px-2.5 py-2">
            <p className="m-0 whitespace-pre-line text-[12px] leading-relaxed text-foreground">
              {m.minutesOfMeeting}
            </p>
          </div>
        </LogSection>
      ) : null}
    </div>
  );
}

export function ParentMeetingCard({
  meeting: m,
  now,
  isLatest,
  active,
  onChanged,
  onAttendedConfirmed,
  onMissed,
}: {
  meeting: ParentMeetingItem;
  now: number;
  isLatest: boolean;
  active: boolean;
  onChanged: () => void;
  onAttendedConfirmed: () => void;
  /** Opens the desk's booking overlay for a fresh meeting after a no-show. */
  onMissed?: () => void;
}) {
  const { timing, missed, showCountdown, showOutcomeRecords, needsOutcome } =
    useMeetingTiming(m, now, isLatest);
  const outcome = useMeetingOutcome(m, onChanged, onAttendedConfirmed, onMissed);
  const hasLog =
    (m.attendees ?? []).length > 0 ||
    (m.attachments ?? []).length > 0 ||
    Boolean(m.minutesOfMeeting) ||
    Boolean(m.attendanceLogbookRef);
  // Attendance logs live in the card itself — the coordinator never has to
  // open an overlay just to read what was recorded. Only the outcome form
  // (attend / rebook) still opens as a dialog.
  return (
    <li
      className={cn(
        "flex min-w-0 flex-col gap-2.5 rounded-lg border border-border bg-card p-3",
        !active && "hidden",
      )}
      aria-hidden={active ? undefined : true}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40 text-muted-foreground"
            aria-hidden
          >
            <CalendarCheck size={15} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 text-[13px] font-semibold leading-snug text-foreground">
              {formatManilaDateLong(m.meetingDatetime)}
            </p>
            <p className="m-0 text-[12px] leading-snug text-muted-foreground">
              {formatManilaTime(m.meetingDatetime) || "Time not set"}
              {" · "}
              {venueLabel(m.venue)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          {m.attended ? (
            <StatusText tone="green">Attended</StatusText>
          ) : missed ? (
            <StatusText tone="red">Not attended</StatusText>
          ) : (
            <StatusText tone="blue">Booked</StatusText>
          )}
          {showCountdown && timing.state === "upcoming" ? (
            <StatusText tone="amber">
              Starts in {formatCountdown(timing.msUntil)}
            </StatusText>
          ) : null}
          {timing.state === "live" ? (
            <StatusText tone="green">Live now</StatusText>
          ) : null}
          {showCountdown && timing.state === "overdue" ? (
            <StatusText tone="red">
              Overdue by {formatCountdown(timing.msOverdue)}
            </StatusText>
          ) : null}
        </div>
      </div>

      {m.invitees && m.invitees.length > 0 ? (
        <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2">
          <p className="m-0 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <Users size={12} aria-hidden />
            Invited staff · {m.invitees.length}
          </p>
          <ul className="m-0 mt-1.5 flex list-none flex-wrap gap-1 p-0">
            {m.invitees.map((inv) => (
              <li
                key={inv.id}
                className="inline-flex min-w-0 items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 text-[12px]"
              >
                <span className="truncate font-medium text-foreground">
                  {inv.fullName}
                </span>
                <span className="shrink-0 text-muted-foreground">
                  · {friendlyWords(inv.role)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showOutcomeRecords && hasLog ? <MeetingLogDetails meeting={m} /> : null}

      {m.attended && !hasLog ? (
        <p className="m-0 flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/20 px-2.5 py-1.5 text-[12px] text-muted-foreground">
          <Info size={13} className="shrink-0" aria-hidden />
          Attendance recorded — no attendees, documents or minutes were logged.
        </p>
      ) : null}

      {missed ? (
        <p className="m-0 flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/20 px-2.5 py-1.5 text-[12px] text-muted-foreground">
          <Info size={13} className="shrink-0" aria-hidden />
          Marked as not attended. This stays on the case record — book another
          meeting to keep the case moving.
        </p>
      ) : null}

      {needsOutcome ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
          <p className="m-0 flex items-center gap-1.5 text-[12px] text-muted-foreground">
            <UserRound size={13} aria-hidden />
            Did the parent/guardian attend this meeting?
          </p>
          <div className="flex items-center justify-end gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={outcome.pending}
              onClick={outcome.openAskDialog}
            >
              No, not attended
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              disabled={outcome.pending}
              onClick={outcome.openYesDialog}
            >
              <CalendarCheck size={14} aria-hidden />
              Yes, attended
            </Button>
          </div>
        </div>
      ) : null}

      <OutcomeDialog meeting={m} timing={timing} outcome={outcome} />
    </li>
  );
}
