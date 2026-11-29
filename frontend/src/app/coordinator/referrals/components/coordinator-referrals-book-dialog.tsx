"use client";

import {
  BookSessionDialog,
  type BookSessionFields,
} from "@/components/session-booking/BookSessionDialog";
import type { AdmCaseRow } from "@/services/coordinator/coordinator.types";

export interface CoordinatorBookFields {
  meetingDatetime: string;
  venue: "school" | "home";
  logbook: string;
  inviteeIds: string[];
}

export interface CoordinatorBookInitial {
  id: string;
  datetime: string;
  venue: string;
  logbook?: string | null;

  invitees?: { id: string; fullName?: string; role?: string }[];
}

interface CoordinatorReferralsBookDialogProps {
  open: boolean;
  selected: AdmCaseRow | null;

  rescheduleMeeting?: CoordinatorBookInitial | null;

  venuePreset?: "school" | "home" | null;
  pending: boolean;
  serverError?: string | null;
  onClose: () => void;
  onSubmit: (fields: CoordinatorBookFields) => void;
}

function splitDatetime(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function CoordinatorReferralsBookDialog({
  open,
  selected,
  rescheduleMeeting = null,
  venuePreset = null,
  pending,
  serverError = null,
  onClose,
  onSubmit,
}: CoordinatorReferralsBookDialogProps) {
  if (!open) return null;

  function handleSubmit(f: BookSessionFields) {
    onSubmit({
      meetingDatetime: f.scheduledAt,
      venue: f.sessionType === "home" ? "home" : "school",
      logbook: f.venue,
      // The coordinator booking sheet has no invitee picker; keep any invitees
      // already on the meeting when rescheduling instead of clearing them.
      inviteeIds:
        f.inviteeIds && f.inviteeIds.length > 0
          ? f.inviteeIds
          : (rescheduleMeeting?.invitees ?? []).map((u) => u.id),
    });
  }

  const isReschedule = rescheduleMeeting !== null;
  const initial = rescheduleMeeting ? splitDatetime(rescheduleMeeting.datetime) : null;

  return (
    <BookSessionDialog
      open
      onClose={onClose}
      onSubmit={handleSubmit}
      title={isReschedule ? "Reschedule meeting" : "Book session"}
      description={
        selected
          ? isReschedule
            ? "Pick a new date, time, or venue for the booked parent meeting."
            : "Book a parent meeting — in school or as a home visitation."
          : isReschedule
            ? "Reschedule the booked parent meeting — pick a new date, time, or venue."
            : "Book a parent meeting."
      }
      studentCard={
        selected
          ? {
              name: selected.student,
              sub: [selected.grade, selected.lrn].filter(Boolean).join(" · "),
              lrn: selected.lrn,
              grade: selected.grade,
            }
          : null
      }
      venueLabel="Attendance logbook ref (optional)"
      venuePlaceholder="e.g. Logbook p. 42"
      showSessionType
      sessionTypeLabel="Venue"
      sessionTypeOptions={[
        { value: "school", label: "In school" },
        { value: "home", label: "Home visitation" },
      ]}
      initialDate={initial?.date ?? ""}
      initialTime={initial?.time ?? ""}
      initialVenue={rescheduleMeeting?.logbook ?? ""}
      initialSessionType={
        rescheduleMeeting
          ? rescheduleMeeting.venue === "home"
            ? "home"
            : "school"
          : (venuePreset ?? undefined)
      }
      defaultSessionType={venuePreset ?? "school"}
      busy={pending}
      serverError={serverError}
      submitLabel={isReschedule ? "Reschedule meeting" : "Book meeting"}
      busyLabel={isReschedule ? "Rescheduling…" : "Booking…"}
      idPrefix="coord-book"
      variant="board"
    />
  );
}
