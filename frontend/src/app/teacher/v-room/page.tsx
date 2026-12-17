"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  CalendarIcon,
  ChevronDown,
  Download,
  Maximize2,
  Minimize2,
  Video,
} from "lucide-react";
import { useLiveQuery } from "@/lib/api/live";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { FilterTabs } from "@/components/ui/filter-tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { ShimmerGroup } from "@/components/ui/shimmer-skeleton";
import { TeacherEmptyCard } from "../components/TeacherEmptyCard";
import {
  DEFAULT_MEETUP_DAYS,
  enumerateMeetupDates,
  fetchSessionMarks,
  fetchSheetMarks,
  phTodayKey,
  useOfferedSubjects,
  useSectionRoster,
  useSheetContext,
  useSubjectDays,
} from "@/services/teacher/attendance.service";
import type { OfferedSubject, SheetStatus } from "@/services/teacher/attendance.types";
import { useTeacherProfileSettings } from "@/services/settings/profile-settings";
import {
  ClassroomMap,
  type MapStudent,
} from "./components/ClassroomMap";
import styles from "./v-room.module.css";

// V-Room desk: the adviser picks a date and which attendance to read, then the
// section sits in a classroom — one desk per learner, colored by status.
//
// "Per day" fans out into the last 12 school days ending at the picked date
// (newest first); "Per subject" fans out into one card per offered subject.
// Either way the desk is a 4-up preview grid first and a card extends to a
// fullscreen room when opened.

type AttendanceMode = "day" | "subject";
type SessionPart = "AM" | "PM";

const MODE_OPTIONS = [
  { value: "day", label: "Per day", tone: "blue" },
  { value: "subject", label: "Per subject", tone: "amber" },
] as const;

const SESSION_OPTIONS = [
  { value: "AM", label: "AM", tone: "blue" },
  { value: "PM", label: "PM", tone: "violet" },
] as const;

/** How many school-day rooms the per-day board fans out into. */
const DAY_WINDOW = 12;

const STATUS_LABEL: Record<string, string> = {
  present: "Present",
  late: "Late",
  excused: "Excused",
  absent: "Absent",
  none: "No record",
  adm: "ADM exempt",
};

interface RoomCard {
  key: string;
  title: string;
  meta: string;
  subtitle: string;
  marks: Record<string, SheetStatus>;
  loading: boolean;
}

function studentStatus(
  student: { studentId: string; admExempt?: boolean },
  marks: Record<string, SheetStatus>,
) {
  return student.admExempt ? "adm" : (marks[student.studentId] ?? "none");
}

function countStatuses(students: MapStudent[], marks: Record<string, SheetStatus>) {
  const counts = { present: 0, late: 0, excused: 0, absent: 0, none: 0 };
  for (const student of students) {
    const status = studentStatus(student, marks);
    if (status in counts) counts[status as keyof typeof counts] += 1;
  }
  return counts;
}

function longDate(date: string) {
  return format(new Date(`${date}T00:00:00`), "MMM d, yyyy");
}

export default function TeacherVRoomPage() {
  const ctx = useSheetContext();
  const sectionId = ctx.data?.sectionId;
  const termId = ctx.data?.termId;
  const subjects = useOfferedSubjects(sectionId, termId);
  const roster = useSectionRoster(sectionId);
  const profile = useTeacherProfileSettings();

  const [date, setDate] = React.useState(() => phTodayKey());
  const [mode, setMode] = React.useState<AttendanceMode>("day");
  const [session, setSession] = React.useState<SessionPart>("AM");
  const [expandedKey, setExpandedKey] = React.useState<string | null>(null);
  const [closingKey, setClosingKey] = React.useState<string | null>(null);
  const [configOpen, setConfigOpen] = React.useState(false);
  const closeTimer = React.useRef<number | null>(null);

  // Card keys change with mode/session, so an open room would point at a card
  // that no longer exists; close it instead of leaving it detached.
  React.useEffect(() => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- closes the expanded room when mode/session changes
    setExpandedKey(null);
    setClosingKey(null);
  }, [mode, session]);

  React.useEffect(() => {
    return () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, []);

  const subjectIds = React.useMemo(
    () => (subjects.data ?? []).map((s) => s.subjectId),
    [subjects.data],
  );
  const subjectKey = subjectIds.join(",");
  const firstSubjectId = subjectIds[0];

  // Term bounds + administrator no-class days for the school-day window.
  const daysQuery = useSubjectDays(sectionId, firstSubjectId);

  // Last 12 school days ending at the picked date (newest first). Falls back
  // to the picked date itself when the term window isn't known yet.
  const dayDateKeys = React.useMemo(() => {
    const days = daysQuery.data;
    if (!days?.termStart) return [date];
    const cancelled = new Set(
      (days.noClassDays ?? [])
        .filter((n) => n.scope === "whole_day")
        .map((n) => n.date),
    );
    const all = enumerateMeetupDates(
      days.termStart,
      days.termEnd,
      [...DEFAULT_MEETUP_DAYS],
    ).filter((key) => key <= date && !cancelled.has(key));
    const window = all.slice(-DAY_WINDOW).reverse();
    return window.length > 0 ? window : [date];
  }, [daysQuery.data, date]);
  const dayKey = dayDateKeys.join(",");

  const dayMarksQuery = useLiveQuery({
    queryKey: [
      "v-room-day-marks",
      sectionId ?? "none",
      dayKey,
      session,
    ] as const,
    queryFn: async (): Promise<Record<string, Record<string, SheetStatus>>> => {
      const entries = await Promise.all(
        dayDateKeys.map(async (day) => {
          const sheet = await fetchSessionMarks(
            `${day}T00:00:00Z`,
            session,
            sectionId ?? null,
          );
          return [day, sheet.marks] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
    enabled: !!sectionId && mode === "day" && dayDateKeys.length > 0,
    retry: false,
    placeholderData: (prev) => prev,
  });

  // One sheet per subject (first meetup of the day), keyed by subject so the
  // card grid can render each subject's own room.
  const subjectMarksQuery = useLiveQuery({
    queryKey: [
      "v-room-subject-marks",
      sectionId ?? "none",
      date,
      subjectKey,
    ] as const,
    queryFn: async (): Promise<Record<string, Record<string, SheetStatus>>> => {
      const entries = await Promise.all(
        (subjects.data ?? []).map(async (subject) => {
          const sheet = await fetchSheetMarks(
            `${date}T00:00:00Z`,
            subject.subjectId,
            1,
            sectionId ?? null,
          );
          return [subject.subjectId, sheet.marks] as const;
        }),
      );
      return Object.fromEntries(entries);
    },
    enabled: !!sectionId && mode === "subject" && subjectIds.length > 0,
    retry: false,
    placeholderData: (prev) => prev,
  });

  const openRoom = React.useCallback((key: string) => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
    setClosingKey(null);
    setExpandedKey(key);
  }, []);

  const closeRoom = React.useCallback(() => {
    if (!expandedKey) return;
    setClosingKey(expandedKey);
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setExpandedKey(null);
      setClosingKey(null);
      closeTimer.current = null;
    }, 180);
  }, [expandedKey]);

  if (ctx.isPending) {
    return (
      <div className="w-full" aria-busy="true" aria-label="Loading V-Room">
        <ShimmerGroup>
          <div className="mb-3 flex justify-end">
            <Skeleton className="h-8 w-52 rounded-md" />
          </div>
          <VroomGridSkeleton cards={8} />
        </ShimmerGroup>
      </div>
    );
  }

  if (ctx.isError || !ctx.data) {
    return (
      <TeacherEmptyCard
        centered
        icon={Video}
        label="V-Room"
        title="V-Room is available to class advisers"
        hint="Your account is not linked to an advisory section yet."
      />
    );
  }

  const students = roster.data?.students ?? ctx.data.students;
  const todayKey = phTodayKey();
  const sectionName = ctx.data.sectionName;

  const rooms: RoomCard[] =
    mode === "day"
      ? dayDateKeys.map((day) => ({
          key: `day-${day}`,
          title:
            day === todayKey
              ? "Today"
              : format(new Date(`${day}T00:00:00`), "EEE, MMM d"),
          meta: `${longDate(day)} | ${session}`,
          subtitle: `${sectionName} | ${session} session | ${longDate(day)}`,
          marks: dayMarksQuery.data?.[day] ?? {},
          loading: dayMarksQuery.isPending,
        }))
      : (subjects.data ?? []).map((subject: OfferedSubject) => ({
          key: `subject-${subject.subjectId}`,
          title: subject.name,
          meta: `${subject.code}${subject.teacherName ? ` | ${subject.teacherName}` : ""}`,
          subtitle: `${subject.code} | ${sectionName} | ${longDate(date)}`,
          marks: subjectMarksQuery.data?.[subject.subjectId] ?? {},
          loading: subjectMarksQuery.isPending,
        }));

  const expandedRoom = rooms.find((room) => room.key === expandedKey) ?? null;

  // Exact skeleton copy of the card board while the first sheet set loads.
  const boardLoading =
    mode === "day"
      ? dayMarksQuery.isPending || daysQuery.isPending
      : subjects.isPending || subjectMarksQuery.isPending;

  const selectedDate = Number.isNaN(new Date(`${date}T00:00:00`).getTime())
    ? undefined
    : new Date(`${date}T00:00:00`);
  const todayDate = (() => {
    const value = new Date();
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  })();

  const downloadCsv = () => {
    const rows: (string | number)[][] =
      mode === "day"
        ? [["Date", "Session", "Seat", "Student", "Student ID", "Status"]]
        : [["Subject", "Seat", "Student", "Student ID", "Status"]];

    if (mode === "day") {
      for (const day of dayDateKeys) {
        const dayMarks = dayMarksQuery.data?.[day] ?? {};
        students.forEach((student, index) => {
          rows.push([
            day,
            session,
            index + 1,
            student.name,
            student.studentId,
            STATUS_LABEL[studentStatus(student, dayMarks)] ?? "No record",
          ]);
        });
      }
    } else {
      for (const room of rooms) {
        students.forEach((student, index) => {
          rows.push([
            room.title,
            index + 1,
            student.name,
            student.studentId,
            STATUS_LABEL[studentStatus(student, room.marks)] ?? "No record",
          ]);
        });
      }
    }

    const csv = rows
      .map((row) =>
        row
          .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `v-room-${sectionName}-${date}-${mode === "day" ? session : "subjects"}.csv`.replace(
      /\s+/g,
      "-",
    );
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full">
      {expandedRoom ? (
        <RoomStage
          key={expandedRoom.key}
          className={closingKey ? styles.stageExit : styles.stageEnter}
          title={expandedRoom.title}
          subtitle={expandedRoom.subtitle}
          students={students.map((student) => ({
            studentId: student.studentId,
            name: student.name,
            mascot: student.mascot ?? null,
            admExempt: student.admExempt,
          }))}
          marks={expandedRoom.marks}
          sectionName={sectionName}
          teacherName={profile.data?.fullName}
          teacherMascot={profile.data?.mascot ?? null}
          loading={expandedRoom.loading}
          onClose={closeRoom}
        />
      ) : (
        <>
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setConfigOpen(true)}
          aria-label={`Attendance settings | ${longDate(date)}`}
        >
          <CalendarIcon aria-hidden />
          {longDate(date)}
          <ChevronDown aria-hidden />
        </Button>
      </div>

      <div className={styles.gridEnter}>
        {mode === "subject" && !subjects.isPending && rooms.length === 0 ? (
          <p className="rounded-md border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
            No subjects offered in this section for the selected term.
          </p>
        ) : boardLoading ? (
          <ShimmerGroup>
            <VroomGridSkeleton
              cards={
                mode === "day"
                  ? Math.max(dayDateKeys.length, 4)
                  : Math.max(rooms.length, 4)
              }
            />
          </ShimmerGroup>
        ) : (
          <ShimmerGroup>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {rooms.map((room) => {
              const counts = countStatuses(students, room.marks);
              if (room.loading) {
                return <VroomCardSkeleton key={room.key} />;
              }
              return (
                <article
                  key={room.key}
                  className="flex min-h-[360px] flex-col overflow-hidden rounded-md border border-border bg-card shadow-sm transition-shadow hover:shadow-md"
                >
                  <header className="flex items-start gap-2 px-3 pt-2.5">
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-sm font-semibold leading-tight"
                        title={room.title}
                      >
                        {room.title}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {room.meta}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => openRoom(room.key)}
                      aria-label={`Open ${room.title} classroom fullscreen`}
                    >
                      <Maximize2 aria-hidden />
                    </Button>
                  </header>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 text-[11px] text-muted-foreground">
                    <span
                      className="flex items-center gap-1 tabular-nums"
                      title="Present"
                    >
                      <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden />
                      {counts.present}
                    </span>
                    <span
                      className="flex items-center gap-1 tabular-nums"
                      title="Late"
                    >
                      <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
                      {counts.late}
                    </span>
                    <span
                      className="flex items-center gap-1 tabular-nums"
                      title="Excused"
                    >
                      <span className="size-1.5 rounded-full bg-sky-500" aria-hidden />
                      {counts.excused}
                    </span>
                    <span
                      className="flex items-center gap-1 tabular-nums"
                      title="Absent"
                    >
                      <span className="size-1.5 rounded-full bg-red-500" aria-hidden />
                      {counts.absent}
                    </span>
                    {counts.none > 0 ? (
                      <span
                        className="flex items-center gap-1 tabular-nums"
                        title="No record"
                      >
                        <span className="size-1.5 rounded-full bg-slate-400" aria-hidden />
                        {counts.none} unmarked
                      </span>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => openRoom(room.key)}
                    className="flex w-full flex-1 flex-col px-2 pb-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
                    aria-label={`Open ${room.title} classroom fullscreen`}
                  >
                    <ClassroomMap
                      compact
                      students={students.map((student) => ({
                        studentId: student.studentId,
                        name: student.name,
                        mascot: student.mascot ?? null,
                        admExempt: student.admExempt,
                      }))}
                      marks={room.marks}
                      sectionName={sectionName}
                      loading={room.loading}
                    />
                  </button>
                </article>
              );
            })}
          </div>
          </ShimmerGroup>
        )}
      </div>

      <p className="mt-3 text-[11px] text-muted-foreground">
        {mode === "day"
          ? `Last ${dayDateKeys.length} school ${dayDateKeys.length === 1 ? "day" : "days"} up to ${longDate(date)} | whole-day ${session} attendance. Open a card for the full room.`
          : `${subjectIds.length} ${subjectIds.length === 1 ? "subject" : "subjects"} | first meetup sheet each, ${longDate(date)}. Open a card for the full room.`}
      </p>

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent className="w-full max-w-[calc(100%-2rem)] gap-0 overflow-hidden rounded-md border-border p-0 sm:max-w-sm">
          <div className="border-b border-border px-4 py-3 pr-10">
            <DialogTitle className="text-sm font-semibold leading-tight">
              Attendance
            </DialogTitle>
            <DialogDescription className="mt-1 text-[12px]">
              {longDate(date)} |{" "}
              {mode === "day" ? `Per day | ${session}` : "Per subject"}
            </DialogDescription>
          </div>

          <div className="flex flex-col gap-4 p-4">
            <div className="flex flex-col items-center gap-1.5">
              <span className="self-start text-xs font-medium text-muted-foreground">
                Attendance date
              </span>
              <Calendar
                mode="single"
                selected={selectedDate}
                defaultMonth={selectedDate ?? todayDate}
                disabled={{ after: todayDate }}
                onSelect={(day) => {
                  if (day) setDate(format(day, "yyyy-MM-dd"));
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">
                Show attendance
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <FilterTabs
                  label="Show attendance"
                  options={MODE_OPTIONS}
                  value={mode}
                  onChange={(next) => setMode(next)}
                  variant="tags"
                />
                {mode === "day" ? (
                  <FilterTabs
                    label="Attendance session"
                    options={SESSION_OPTIONS}
                    value={session}
                    onChange={(next) => setSession(next)}
                    variant="tags"
                  />
                ) : null}
              </div>
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 flex-col-reverse gap-2 rounded-none border-t border-border bg-transparent p-3 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={downloadCsv}
            >
              <Download aria-hidden />
              CSV
            </Button>
            <Button
              type="button"
              onClick={() => setConfigOpen(false)}
            >
              Show attendance
            </Button>
          </DialogFooter>
          </DialogContent>
        </Dialog>
        </>
      )}
    </div>
  );
}

function RoomStage({
  title,
  subtitle,
  students,
  marks,
  sectionName,
  teacherName,
  teacherMascot,
  loading,
  onClose,
  className,
}: {
  title: string;
  subtitle: string;
  students: MapStudent[];
  marks: Record<string, SheetStatus>;
  sectionName: string;
  teacherName?: string;
  teacherMascot?: string | null;
  loading?: boolean;
  onClose: () => void;
  className?: string;
}) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const counts = countStatuses(students, marks);

  return (
    <section
      aria-label={`${title} classroom`}
      className={cn(
        // In-page full stage: the room itself fills the desk's content area,
        // with the title and exit control floating over the floor.
        "relative min-h-[calc(100dvh-6rem)] w-full overflow-hidden rounded-lg border border-border bg-card shadow-sm",
        className,
      )}
    >
      <div className="absolute inset-0">
        <ClassroomMap
          large
          students={students}
          marks={marks}
          sectionName={sectionName}
          teacherName={teacherName}
          teacherMascot={teacherMascot}
          loading={loading}
          selectedId={selectedId}
          onSelectStudent={setSelectedId}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start gap-2 p-3">
        <div className="pointer-events-auto rounded-md border border-border bg-card/85 px-3 py-1.5 shadow-sm backdrop-blur">
          <h2 className="truncate text-sm font-semibold leading-tight">{title}</h2>
          <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
        </div>
        <p className="pointer-events-auto ml-auto hidden rounded-full border border-border bg-card/85 px-3 py-1.5 text-[11px] tabular-nums text-muted-foreground shadow-sm backdrop-blur sm:block">
          {counts.present} present | {counts.late} late | {counts.absent} absent
        </p>
        <Button
          ref={closeRef}
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          className="pointer-events-auto bg-card/85 backdrop-blur"
        >
          <Minimize2 aria-hidden />
          Exit fullscreen
        </Button>
      </div>
    </section>
  );
}

/* --- Loading skeletons: exact copies of the board they front --------------- */

function VroomCardSkeleton() {
  return (
    <article
      aria-hidden
      className="flex min-h-[360px] flex-col overflow-hidden rounded-md border border-border bg-card shadow-sm"
    >
      <header className="flex items-start gap-2 px-3 pt-2.5">
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-3.5 w-32 max-w-[70%]" />
          <Skeleton className="h-2.5 w-44 max-w-[85%]" />
        </div>
        <Skeleton className="size-7 rounded-md" />
      </header>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-2">
        {Array.from({ length: 5 }).map((_, index) => (
          <Skeleton key={index} className="h-2.5 w-7" />
        ))}
      </div>

      <div className="flex flex-1 flex-col px-2 pb-2">
        <div className="flex flex-1 flex-col rounded-lg border border-[#d8c9b0] bg-muted/40 p-2 dark:border-border">
          <div className="grid flex-1 content-center grid-cols-5 gap-x-2 gap-y-4 p-1 sm:grid-cols-6">
            {Array.from({ length: 12 }).map((_, index) => (
              <div key={index} className="flex flex-col items-center gap-1">
                <Skeleton className="size-14 rounded-full" />
                <Skeleton className="h-2 w-9" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

function VroomGridSkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: cards }).map((_, index) => (
        <VroomCardSkeleton key={index} />
      ))}
    </div>
  );
}
