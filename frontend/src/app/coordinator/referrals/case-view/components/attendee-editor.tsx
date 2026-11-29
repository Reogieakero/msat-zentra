"use client";
import { Check, ChevronDown, Plus, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MEETING_ATTENDEE_ROLE_LABELS,
  meetingInviteeLabel,
} from "@/services/coordinator/labels";
import type {
  AdmMeetingInvitee,
  MeetingAttendee,
  MeetingAttendeeRole,
} from "@/services/coordinator/coordinator.types";

export function AttendeeEditor({
  meetingId,
  invitees,
  checkedInvitees,
  onToggleInvitee,
  attendees,
  onUpdateAttendee,
  onRemoveAttendee,
  onAddAttendee,
  pending,
}: {
  meetingId: string;
  invitees: AdmMeetingInvitee[];
  checkedInvitees: string[];
  onToggleInvitee: (id: string) => void;
  attendees: MeetingAttendee[];
  onUpdateAttendee: (index: number, patch: Partial<MeetingAttendee>) => void;
  onRemoveAttendee: (index: number) => void;
  onAddAttendee: () => void;
  pending: boolean;
}) {
  void meetingId;
  return (
    <div className="flex flex-col gap-2">
      {invitees.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Invited staff
            {checkedInvitees.length > 0
              ? ` · ${checkedInvitees.length} present`
              : ""}
          </p>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {invitees.map((u) => {
              const checked = checkedInvitees.includes(u.id);
              return (
                <li key={u.id}>
                  <label
                    className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 transition-colors ${
                      checked
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-card hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => onToggleInvitee(u.id)}
                      aria-label={`Mark ${u.fullName} attended`}
                    />
                    <span
                      className={`flex size-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-transparent"
                      }`}
                      aria-hidden="true"
                    >
                      <Check size={11} strokeWidth={3} />
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground"
                      title={meetingInviteeLabel(u)}
                    >
                      {meetingInviteeLabel(u)}
                    </span>
                    {checked ? (
                      <span className="shrink-0 text-[11px] font-semibold text-primary">
                        Present
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="m-0 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Attendees{attendees.length > 0 ? ` · ${attendees.length}` : ""}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5"
          aria-label="Add attendee"
          disabled={pending || attendees.length >= 20}
          onClick={onAddAttendee}
        >
          <Plus size={14} aria-hidden="true" />
          Add attendee
        </Button>
      </div>

      {attendees.length === 0 ? (
        <p className="m-0 flex items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/20 px-2.5 py-2 text-[12px] text-muted-foreground">
          <UserRound size={13} aria-hidden />
          No attendees listed yet — add the parent, guardian or witness who
          joined.
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {attendees.map((a, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <Input
                value={a.name}
                onChange={(e) => onUpdateAttendee(i, { name: e.target.value })}
                placeholder="Full name"
                aria-label={`Attendee ${i + 1} name`}
                className="min-w-0 flex-1"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={`Attendee ${i + 1} role`}
                    className="shrink-0 gap-1.5"
                  >
                    {MEETING_ATTENDEE_ROLE_LABELS[a.role]}
                    <ChevronDown size={13} aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(
                    Object.entries(MEETING_ATTENDEE_ROLE_LABELS) as [
                      MeetingAttendeeRole,
                      string,
                    ][]
                  ).map(([value, label]) => (
                    <DropdownMenuCheckboxItem
                      key={value}
                      checked={a.role === value}
                      onCheckedChange={() => onUpdateAttendee(i, { role: value })}
                    >
                      {label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove attendee ${i + 1}`}
                onClick={() => onRemoveAttendee(i)}
              >
                <X size={14} aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
