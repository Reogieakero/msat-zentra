"use client";

import * as React from "react";
import type { ReactNode } from "react";
import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  Clock,
  Home,
  ImagePlus,
  MapPin,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InsightCallout } from "@/components/ui/insight-callout";
import { Textarea } from "@/components/ui/textarea";
import { KanbanOverlay } from "@/components/ui/kanban-overlay";
import {
  formatManilaDateLong,
  formatManilaTime,
  venueLabel,
} from "@/services/coordinator/labels";
import {
  ClinicDatePicker,
  ClinicTimePicker,
} from "@/app/nurse/overview/components/ClinicDateTimePicker";
import { AttendeeEditor } from "./attendee-editor";
import type {
  ParentMeetingItem,
  MeetingTiming,
} from "./use-meeting-timing";
import type { MeetingOutcome } from "./use-meeting-outcome";

// Plain status labels (never pills) — same palette as the meeting card.
const STATUS_COLOR = {
  blue: "oklch(0.6 0.16 250)",
  green: "oklch(0.62 0.15 150)",
  amber: "oklch(0.769 0.188 70.08)",
  red: "var(--destructive)",
} as const;

type StatusTone = keyof typeof STATUS_COLOR;

function StatusText({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[12px] font-semibold"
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

function SectionTitle({
  children,
  hint,
}: {
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
      <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {children}
      </p>
      {hint ? (
        <span className="text-[11px] text-muted-foreground">{hint}</span>
      ) : null}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-3 py-2">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="m-0 truncate text-[13px] font-medium text-foreground">
        {value}
      </dd>
    </div>
  );
}

/** When / where / who — the shared schedule summary for every step. */
function MeetingSummary({
  m,
  statusLabel,
  statusTone,
}: {
  m: ParentMeetingItem;
  statusLabel: string;
  statusTone: StatusTone;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="flex flex-wrap items-start justify-between gap-2 bg-muted/30 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground"
            aria-hidden
          >
            <CalendarCheck size={16} />
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <p className="m-0 text-[14px] font-semibold leading-snug text-foreground">
              {formatManilaDateLong(m.meetingDatetime)}
            </p>
            <p className="m-0 text-[12px] leading-snug text-muted-foreground">
              {formatManilaTime(m.meetingDatetime) || "Time not set"}
              {" · "}
              {venueLabel(m.venue)}
            </p>
          </div>
        </div>
        <span className="shrink-0 self-center">
          <StatusText tone={statusTone}>{statusLabel}</StatusText>
        </span>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-px bg-border sm:grid-cols-4">
        <Fact
          label="Venue"
          value={
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} className="text-muted-foreground" aria-hidden />
              {venueLabel(m.venue)}
            </span>
          }
        />
        <Fact
          label="Time"
          value={
            <span className="inline-flex items-center gap-1">
              <Clock size={12} className="text-muted-foreground" aria-hidden />
              {formatManilaTime(m.meetingDatetime) || "—"}
            </span>
          }
        />
        <Fact label="Booked by" value={m.recordedBy || "—"} />
        <Fact
          label="Invited staff"
          value={`${(m.invitees ?? []).length} invited`}
        />
      </dl>
    </div>
  );
}

export function OutcomeDialog({
  meeting,
  timing,
  outcome,
}: {
  meeting: ParentMeetingItem;
  timing: MeetingTiming;
  outcome: MeetingOutcome;
}) {
  const m = meeting;
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const {
    step,
    dialogOpen,
    logbook,
    setLogbook,
    minutes,
    setMinutes,
    attendees,
    checkedInvitees,
    setCheckedInvitees,
    removingDocId,
    rebookDate,
    setRebookDate,
    rebookTime,
    setRebookTime,
    rebookVenue,
    setRebookVenue,
    rebookLogbook,
    setRebookLogbook,
    images,
    pickImages,
    removeImage,
    backToAsk,
    closeDialog,
    openYesDialog,
    removeDoc,
    addAttendee,
    updateAttendee,
    removeAttendee,
    saveOutcome,
    submitRebook,
    pending,
    error,
  } = outcome;

  const missed = !m.attended && Boolean(m.parentConfirmedAt);
  const statusTone: StatusTone = m.attended
    ? "green"
    : missed
      ? "red"
      : timing.state === "live"
        ? "green"
        : timing.state === "overdue"
          ? "red"
          : timing.state === "upcoming"
            ? "amber"
            : "blue";
  const statusLabel = m.attended
    ? "Attended"
    : missed
      ? "Not attended"
      : timing.state === "live"
        ? "Live now"
        : timing.state === "overdue"
          ? "Overdue"
          : timing.state === "upcoming"
            ? "Upcoming"
            : "Booked";

  const footer =
    step === "rebook" ? (
      <div className="flex flex-col gap-2 px-1 pb-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 text-[12px] text-muted-foreground">
          This adds a new booking — the missed meeting stays on record.
        </p>
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={closeDialog}
          >
            Later
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={pending}
            onClick={() => void submitRebook()}
          >
            <CalendarCheck size={14} aria-hidden />
            Book another meeting
          </Button>
        </div>
      </div>
    ) : step === "yes" ? (
      <div className="flex flex-col gap-2 px-1 pb-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 text-[12px] text-muted-foreground">
          Attendance, minutes and images are saved together.
        </p>
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={backToAsk}
          >
            Back
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={pending}
            onClick={() => void saveOutcome(true)}
          >
            <CheckCircle2 size={14} aria-hidden />
            {pending ? "Saving…" : "Save attendance"}
          </Button>
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-2 px-1 pb-1 sm:flex-row sm:items-center sm:justify-between">
        <p className="m-0 text-[12px] text-muted-foreground">
          This saves to the case timeline right away.
        </p>
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void saveOutcome(false)}
          >
            No, not attended
          </Button>
          <Button
            type="button"
            size="sm"
            className="gap-1.5"
            disabled={pending}
            onClick={() => void saveOutcome(true, true)}
          >
            <CheckCircle2 size={14} aria-hidden />
            Yes, attended
          </Button>
        </div>
      </div>
    );

  return (
    <KanbanOverlay
      open={dialogOpen}
      onClose={closeDialog}
      title={
        step === "rebook"
          ? "Book another meeting"
          : step === "yes"
            ? "Log attendance"
            : "Did the parent/guardian attend?"
      }
      icon={
        <span className="text-primary" aria-hidden>
          {step === "rebook" ? (
            <CalendarCheck size={14} />
          ) : step === "yes" ? (
            <CheckCircle2 size={14} />
          ) : (
            <CalendarClock size={14} />
          )}
        </span>
      }
      description={
        step === "rebook"
          ? "Pick a new schedule for this case."
          : step === "yes"
            ? "Log the attendance and minutes for this meeting."
            : "Choose an answer to record the outcome."
      }
      headerActions={<StatusText tone={statusTone}>{statusLabel}</StatusText>}
      width="lg"
      footer={footer}
    >
      <div className="flex flex-col gap-3.5">
        {step === "idle" ? (
          <>
            <MeetingSummary
              m={m}
              statusLabel={statusLabel}
              statusTone={statusTone}
            />
            <div className="flex flex-col gap-1.5">
              <SectionTitle>Before you answer</SectionTitle>
              <ul className="m-0 grid list-none gap-1.5 p-0">
                <li className="flex items-start gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-[12px] leading-snug text-foreground">
                  <UserRound
                    size={13}
                    className="mt-0.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span>
                    <strong>Yes, attended</strong> records it right away and
                    closes this dialog — the shared dock reports the save.
                  </span>
                </li>
                <li className="flex items-start gap-2 rounded-md border border-border bg-card px-2.5 py-2 text-[12px] leading-snug text-foreground">
                  <Home
                    size={13}
                    className="mt-0.5 shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span>
                    <strong>No, not attended</strong> keeps this booking on
                    record and prompts you to book another meeting.
                  </span>
                </li>
              </ul>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="self-start px-0"
                onClick={openYesDialog}
              >
                Log attendance details instead
              </Button>
            </div>
          </>
        ) : null}

        {step === "yes" ? (
          <>
            <MeetingSummary
              m={m}
              statusLabel={statusLabel}
              statusTone={statusTone}
            />

            {/* Logbook reference — generated, so present it as a record code. */}
            <div className="flex flex-col gap-1.5">
              <SectionTitle
                hint={
                  m.attendanceLogbookRef
                    ? "Already recorded"
                    : "Auto-generated"
                }
              >
                Attendance logbook ref
              </SectionTitle>
              <Input
                id={`logbook-${m.id}`}
                value={logbook}
                onChange={(e) => setLogbook(e.target.value)}
                aria-label="Attendance logbook reference"
                placeholder="e.g. Logbook p. 42"
                className="font-mono text-[13px] tracking-tight"
              />
              <p className="m-0 text-[11px] text-muted-foreground">
                Pre-filled automatically — replace it if your logbook uses a
                different reference.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <SectionTitle hint="Mark who was present">
                Attendance
              </SectionTitle>
              <AttendeeEditor
                meetingId={m.id}
                invitees={m.invitees ?? []}
                checkedInvitees={checkedInvitees}
                onToggleInvitee={(id) =>
                  setCheckedInvitees((prev) =>
                    prev.includes(id)
                      ? prev.filter((x) => x !== id)
                      : [...prev, id],
                  )
                }
                attendees={attendees}
                onUpdateAttendee={updateAttendee}
                onRemoveAttendee={removeAttendee}
                onAddAttendee={addAttendee}
                pending={pending}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <SectionTitle hint={`${minutes.length} characters`}>
                Minutes of meeting
              </SectionTitle>
              <Textarea
                id={`minutes-${m.id}`}
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                placeholder="What was discussed and agreed…"
                rows={4}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <SectionTitle hint="Optional">Document images</SectionTitle>
              <label
                htmlFor={`docs-${m.id}`}
                className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-border bg-muted/20 px-3 py-4 text-center transition-colors hover:bg-muted/40"
              >
                <span
                  className="flex size-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground"
                  aria-hidden
                >
                  <ImagePlus size={15} />
                </span>
                <span className="text-[13px] font-medium text-foreground">
                  Choose images
                </span>
                <span className="text-[11px] text-muted-foreground">
                  JPG or PNG · uploaded when you save attendance
                </span>
                <Input
                  ref={fileInputRef}
                  id={`docs-${m.id}`}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => pickImages(e.target.files)}
                />
              </label>

              {(images.length > 0 ||
                (m.attachments ?? []).length > 0) ? (
                <div className="grid grid-cols-3 gap-2">
                  {(m.attachments ?? []).map((d) => (
                    <figure
                      key={d.id}
                      className="relative m-0 overflow-hidden rounded-md border border-border"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={d.fileUrl}
                        alt={d.fileName}
                        className="h-20 w-full object-cover"
                      />
                      <figcaption
                        className="truncate px-1.5 py-1 text-[11px] text-muted-foreground"
                        title={d.fileName}
                      >
                        {d.fileName}
                      </figcaption>
                      <Button
                        size="icon"
                        variant="outline"
                        type="button"
                        aria-label={`Remove ${d.fileName}`}
                        className="absolute right-1 top-1 size-6 bg-card/90"
                        disabled={removingDocId === d.id}
                        aria-busy={removingDocId === d.id || undefined}
                        onClick={() => void removeDoc(d.id)}
                      >
                        {removingDocId === d.id ? "…" : "×"}
                      </Button>
                    </figure>
                  ))}
                  {images.map((img) => (
                    <figure
                      key={img.url}
                      className="relative m-0 overflow-hidden rounded-md border border-border"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img.url}
                        alt={img.name}
                        className="h-20 w-full object-cover"
                      />
                      <figcaption
                        className="truncate px-1.5 py-1 text-[11px] text-muted-foreground"
                        title={img.name}
                      >
                        {img.name}
                      </figcaption>
                      <Button
                        size="icon"
                        variant="outline"
                        type="button"
                        aria-label={`Remove ${img.name}`}
                        className="absolute right-1 top-1 size-6 bg-card/90"
                        onClick={() => removeImage(img.url)}
                      >
                        ×
                      </Button>
                    </figure>
                  ))}
                </div>
              ) : null}
            </div>

            {error ? (
              <p className="m-0 text-[12px] font-medium text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </>
        ) : null}

        {step === "rebook" ? (
          <>
            <MeetingSummary
              m={m}
              statusLabel={statusLabel}
              statusTone={statusTone}
            />
            <InsightCallout>
              The missed meeting stays on record. A <strong>new booking</strong>{" "}
              is added for this case — pick where it will happen.
            </InsightCallout>
            <div className="flex flex-col gap-1.5">
              <SectionTitle>Venue</SectionTitle>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={rebookVenue === "school" ? "default" : "outline"}
                  onClick={() => setRebookVenue("school")}
                >
                  In school
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={rebookVenue === "home" ? "default" : "outline"}
                  onClick={() => setRebookVenue("home")}
                >
                  Home visitation
                </Button>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <ClinicDatePicker
                id={`rebook-${m.id}-date`}
                label="New date"
                value={rebookDate}
                onChange={setRebookDate}
                min={new Date().toISOString().slice(0, 10)}
              />
              <ClinicTimePicker
                id={`rebook-${m.id}-time`}
                label="New time"
                value={rebookTime}
                onChange={setRebookTime}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <SectionTitle hint="Optional">Attendance logbook ref</SectionTitle>
              <Input
                id={`rebook-logbook-${m.id}`}
                value={rebookLogbook}
                onChange={(e) => setRebookLogbook(e.target.value)}
                placeholder="e.g. Logbook p. 42"
              />
            </div>
            {error ? (
              <p className="m-0 text-[12px] font-medium text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </KanbanOverlay>
  );
}
