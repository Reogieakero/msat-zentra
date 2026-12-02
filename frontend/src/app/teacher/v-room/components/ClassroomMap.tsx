"use client";

import * as React from "react";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { cn } from "@/lib/utils";
import {
  STUDENT_CHATTER,
  TEACHER_CHATTER,
  chatterAt,
  pickChatter,
} from "../chatter";
import styles from "./classroom-map.module.css";

// Maplewood-style top-down classroom: a desk grid with the section's learners
// seated at their desks, name tags, status dots and the odd speech bubble.
// Attendance comes from the selected date/mode; this is purely the map.
//
// Three sizes share the same status logic: `compact` is the V-Room card-grid
// preview (mascots only, no whiteboard/teacher/names), the default is the
// single day room, and `large` is the fullscreen room (bigger seats, wider
// desk grid).

export interface MapStudent {
  studentId: string;
  name: string;
  mascot?: string | null;
  admExempt?: boolean;
}

export interface ClassroomMapProps {
  students: MapStudent[];
  marks: Record<string, string>;
  sectionName: string;
  teacherName?: string;
  teacherMascot?: string | null;
  loading?: boolean;
  selectedId?: string | null;
  onSelectStudent?: (studentId: string | null) => void;
  /** Card-grid preview: no whiteboard, teacher, names, live bar or seat clicks. */
  compact?: boolean;
  /** Fullscreen room: bigger seats and a wider desk grid. */
  large?: boolean;
}

export const SEAT_COUNT = 30;

// Free-roam floor spots for the fullscreen room: a loose 6×5 scatter so the
// class looks like it is moving around the room, not sitting at a desk grid.
const STAGE_SPOTS = Array.from({ length: SEAT_COUNT }, (_, i) => {
  const col = i % 6;
  const row = Math.floor(i / 6);
  return {
    left: 5 + col * 15.2 + (row % 2 ? 4.5 : 0),
    top: 24 + row * 11.7 + (col % 2 ? 3 : 0),
  };
});

const STATUS_META: Record<
  string,
  { label: string; dot: string; text: string }
> = {
  present: {
    label: "In class",
    dot: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-400",
  },
  late: {
    label: "Late",
    dot: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-400",
  },
  excused: {
    label: "Excused",
    dot: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-400",
  },
  absent: {
    label: "Absent",
    dot: "bg-red-500",
    text: "text-red-700 dark:text-red-400",
  },
  none: {
    label: "Idle",
    dot: "bg-slate-400",
    text: "text-muted-foreground",
  },
  adm: {
    label: "ADM",
    dot: "bg-violet-500",
    text: "text-violet-700 dark:text-violet-400",
  },
};

const DESK_BOOK_COLORS = [
  ["#93c5fd", "#fbbf24"],
  ["#f9a8d4", "#a5b4fc"],
  ["#86efac", "#fca5a5"],
  ["#fcd34d", "#93c5fd"],
  ["#c4b5fd", "#86efac"],
];

const BUBBLES = STUDENT_CHATTER;

function statusOf(student: MapStudent, marks: Record<string, string>) {
  if (student.admExempt) return "adm";
  return marks[student.studentId] ?? "none";
}

/**
 * The mascot sits inside a round bubble so it reads as one avatar chip instead
 * of a floating sprite. One material for the card preview, the day room and the
 * fullscreen stage — only the size differs.
 */
function MascotBubble({
  name,
  character,
  size,
  className,
}: {
  name: string;
  character?: string;
  size: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex items-center justify-center rounded-full border border-[#E3DACA] bg-[radial-gradient(circle_at_32%_26%,#FFFFFF_0%,#FFF9EE_62%,#F6EBD8_100%)] shadow-[0_2px_6px_-2px_rgba(60,45,25,0.3)] dark:border-slate-700 dark:bg-slate-800",
        className,
      )}
      style={{ width: size + 16, height: size + 16 }}
    >
      <StudentMascot name={name} character={character} size={size} />
    </span>
  );
}

export function ClassroomMap({
  students,
  marks,
  sectionName,
  teacherName,
  teacherMascot,
  loading = false,
  selectedId,
  onSelectStudent,
  compact = false,
  large = false,
}: ClassroomMapProps) {
  const [bubbles, setBubbles] = React.useState<Record<string, string>>({});
  const [teacherBubble, setTeacherBubble] = React.useState<string | null>(null);

  // Ambient life: present learners say something every few seconds. The first
  // bubble waits for a tick so the server/first-client render stay identical.
  // Preview cards stay quiet (several rooms side by side must not chatter).
  React.useEffect(() => {
    if (compact) return;
    const talkers = students.filter((s) => statusOf(s, marks) === "present");
    if (talkers.length === 0) return;
    const speak = () => {
      const next: Record<string, string> = {};
      const count = Math.min(large ? 4 : 2, talkers.length);
      for (let i = 0; i < count; i += 1) {
        const pick = talkers[Math.floor(Math.random() * talkers.length)]!;
        next[pick.studentId] = pickChatter(BUBBLES);
      }
      setBubbles(next);
    };
    const first = window.setTimeout(speak, 700);
    const id = window.setInterval(speak, large ? 3200 : 5200);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [students, marks, compact, large]);

  // The teacher gets a line of their own on a slower beat.
  React.useEffect(() => {
    if (compact || !teacherName) return;
    const speak = () => setTeacherBubble(pickChatter(TEACHER_CHATTER));
    const first = window.setTimeout(speak, 1800);
    const id = window.setInterval(speak, large ? 7000 : 10000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [compact, large, teacherName]);

  const counts = students.reduce(
    (acc, s) => {
      const status = statusOf(s, marks);
      if (status === "present") acc.present += 1;
      else if (status === "late") acc.late += 1;
      else if (status === "absent") acc.absent += 1;
      return acc;
    },
    { present: 0, late: 0, absent: 0 },
  );

  // Card-grid preview: just the seats, so a 4-up row stays readable. Capped
  // so a desk with many subjects doesn't mount dozens of full rooms at once —
  // the fullscreen room always shows the whole class.
  if (compact) {
    const previewLimit = 30;
    const preview = students.slice(0, previewLimit);
    const hidden = Math.max(0, students.length - preview.length);
    return (
      <div className="flex h-full flex-1 flex-col rounded-lg border border-[#d8c9b0] bg-[#e9dfcd] p-2 shadow-inner dark:border-border dark:bg-muted/40">
        <div
          className={cn(
            styles.room,
            "flex min-h-[240px] flex-1 flex-col rounded-md border border-[#cfd9ea] p-3 dark:border-border",
          )}
        >
          <ul className="grid flex-1 content-center grid-cols-5 gap-x-2 gap-y-3 sm:grid-cols-6">
            {preview.map((student, index) => {
              const status = statusOf(student, marks);
              const meta = STATUS_META[status] ?? STATUS_META.none!;
              const dim = status === "absent" || status === "none";
              const books = DESK_BOOK_COLORS[index % DESK_BOOK_COLORS.length]!;
              return (
                <li
                  key={student.studentId}
                  className="relative flex min-w-0 flex-col items-center"
                  title={`${student.name} | ${meta.label}`}
                >
                  <span
                    aria-hidden
                    className={cn(
                      styles.chatter,
                      "absolute -top-5 z-10 max-w-[120px] truncate whitespace-nowrap rounded-md border border-border bg-card px-1.5 py-0.5 text-[9px] font-medium shadow-sm",
                    )}
                    style={
                      {
                        "--chatter-cycle": `${11 + (index % 5) * 2}s`,
                        "--chatter-delay": `${(index * 1.7) % 9}s`,
                      } as React.CSSProperties
                    }
                  >
                    {chatterAt(index)}
                  </span>

                  <span
                    className={cn("relative inline-flex", dim && "opacity-50")}
                  >
                    <span
                      className={styles.wander}
                      style={
                        {
                          "--wander-duration": `${6 + (index % 4) * 1.4}s`,
                          "--wander-delay": `${(index % 7) * 0.4}s`,
                        } as React.CSSProperties
                      }
                    >
                      <MascotBubble
                        name={student.name}
                        character={student.mascot ?? undefined}
                        size={52}
                      />
                    </span>
                    {/* School stuff: a book tucked under the arm. */}
                    <span
                      className="absolute -left-1.5 bottom-0.5 h-3.5 w-1.5 rounded-sm shadow-sm"
                      style={{ backgroundColor: books[0] }}
                      aria-hidden
                    />
                    <span
                      className="absolute -left-2.5 bottom-1 h-2.5 w-1 rounded-sm shadow-sm"
                      style={{ backgroundColor: books[1] }}
                      aria-hidden
                    />
                    <span
                      className={cn(
                        "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-white dark:ring-slate-800",
                        meta.dot,
                      )}
                      aria-hidden
                    />
                  </span>
                  <span className="mt-0.5 w-full truncate text-center text-[10px] leading-none text-muted-foreground">
                    {student.name.split(" ")[0]}
                  </span>
                </li>
              );
            })}
          </ul>
          {hidden > 0 ? (
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">
              +{hidden} more in the full room
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  // Fullscreen: a free-roam room. Learners are absolutely placed on the floor
  // and drift around it, Maplewood-style, instead of sitting in a desk grid.
  if (large) {
    return (
      <div
        className={cn(
          styles.stageFloor,
          "relative h-full min-h-0 w-full overflow-hidden rounded-lg border border-[#e6d8bf] dark:border-border",
        )}
      >
        {/* Wall */}
        <div
          aria-hidden
          className="absolute inset-x-0 top-0 z-0 h-[7%] border-b border-[#E3DACA] bg-gradient-to-b from-[#FCF9F3] to-[#F4EEE3] dark:border-slate-800 dark:from-slate-900 dark:to-slate-950"
        >
          <Window className="absolute left-[7%] top-1/2 h-[62%] -translate-y-1/2" />
          <Window className="absolute left-[20%] top-1/2 h-[62%] -translate-y-1/2" />
          <WallClock className="absolute right-[4%] top-1/2 size-6 -translate-y-1/2" />
        </div>

        {/* Classroom */}
        <section
          aria-hidden
          className="pointer-events-none absolute left-[3%] top-[10%] h-[40%] w-[55%]"
        >
          <div className={cn(styles.zone, "absolute inset-0")} />
          <p className={cn(styles.zoneLabel, "absolute left-4 top-3")}>Classroom</p>
          <Whiteboard className="absolute left-1/2 top-[13%] w-[38%] -translate-x-1/2" />
          <Desk className="absolute bottom-[9%] left-[4%] w-[17%]" />
          <Desk className="absolute bottom-[8%] left-[28%] w-[17%]" />
          <Desk className="absolute bottom-[9%] left-[52%] w-[17%]" />
          <Desk className="absolute bottom-[8%] left-[76%] w-[17%]" />
        </section>

        {/* Teacher */}
        {teacherName ? (
          <div className="absolute left-[34%] top-[10.5%] z-10 flex flex-col items-center gap-1">
            {teacherBubble ? (
              <span
                key={teacherBubble}
                className={cn(
                  styles.bubble,
                  "absolute -top-9 z-20 max-w-[200px] whitespace-normal rounded-[6px] border border-[#E3DACA] bg-white/95 px-2 py-1 text-center text-[10px] font-medium leading-snug text-[#5B5245] shadow-[0_4px_12px_-6px_rgba(60,45,25,0.35)] dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200",
                )}
              >
                {teacherBubble}
              </span>
            ) : null}
            <MascotBubble
              name={teacherName}
              character={teacherMascot ?? undefined}
              size={62}
            />
            <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#E3DACA] bg-white/92 px-2 py-0.5 text-[10px] font-medium text-[#5B5245] shadow-[0_1px_2px_rgba(60,45,25,0.08)] dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
              {teacherName.split(" ")[0]} | Teacher
            </span>
          </div>
        ) : null}

        {/* Reading nook */}
        <section
          aria-hidden
          className="pointer-events-none absolute right-[3%] top-[10%] h-[33%] w-[36%]"
        >
          <div className={cn(styles.zone, "absolute inset-0")} />
          <p className={cn(styles.zoneLabel, "absolute left-4 top-3")}>Reading nook</p>
          <Bookshelf className="absolute bottom-[10%] left-[7%] w-[17%]" />
          <Bookshelf className="absolute bottom-[10%] left-[27%] w-[17%]" />
          <Lounge className="absolute bottom-[13%] right-[7%] w-[38%]" />
          <Rug className="absolute bottom-[7%] left-[48%] w-[24%]" />
        </section>

        {/* Commons */}
        <section
          aria-hidden
          className="pointer-events-none absolute bottom-[8%] left-[3%] h-[30%] w-[36%]"
        >
          <div className={cn(styles.zone, "absolute inset-0")} />
          <p className={cn(styles.zoneLabel, "absolute left-4 top-3")}>Commons</p>
          <RoundTable className="absolute bottom-[14%] left-[10%] w-[42%]" />
          <Plant className="absolute bottom-[16%] right-[9%] w-[8%]" />
          <Rug className="absolute bottom-[8%] left-[56%] w-[24%]" />
        </section>

        {/* Assembly */}
        <section
          aria-hidden
          className="pointer-events-none absolute bottom-[8%] right-[3%] h-[28%] w-[42%]"
        >
          <div className={cn(styles.zone, "absolute inset-0")} />
          <p className={cn(styles.zoneLabel, "absolute left-4 top-3")}>Assembly</p>
          <Stage className="absolute bottom-[14%] left-1/2 w-[54%] -translate-x-1/2" />
          <Plant className="absolute bottom-[16%] left-[8%] w-[7%]" />
        </section>

        {/* Free-roaming learners */}
        {students.slice(0, SEAT_COUNT).map((student, index) => {
          const status = statusOf(student, marks);
          const meta = STATUS_META[status] ?? STATUS_META.none!;
          const selected = student.studentId === selectedId;
          const bubble = bubbles[student.studentId];
          const books = DESK_BOOK_COLORS[index % DESK_BOOK_COLORS.length]!;
          const dim = status === "absent" || status === "none";
          const spot = STAGE_SPOTS[index]!;
          const rx = (index % 2 === 0 ? 1 : -1) * (44 + (index % 5) * 16);
          const ry = (index % 3 === 0 ? 1 : -1) * (18 + (index % 4) * 10);

          return (
            <div
              key={student.studentId}
              className="absolute z-10"
              style={{ left: `${spot.left}%`, top: `${spot.top}%` }}
            >
              <span
                className={styles.roam}
                style={
                  {
                    "--roam-duration": `${13 + (index % 6) * 2}s`,
                    "--roam-delay": `${(index % 5) * 0.8}s`,
                    "--rx": `${rx}px`,
                    "--ry": `${ry}px`,
                  } as React.CSSProperties
                }
              >
                <button
                  type="button"
                  onClick={() => onSelectStudent?.(student.studentId)}
                  className={cn(
                    "relative flex flex-col items-center gap-1 rounded-md p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60",
                    selected && "ring-2 ring-amber-500/60",
                  )}
                  aria-label={`${student.name} | ${meta.label}`}
                >
                  {bubble ? (
                    <span
                      key={bubble}
                      className={cn(
                        styles.bubble,
                        "absolute -top-9 z-20 max-w-[160px] whitespace-normal rounded-[6px] border border-[#E3DACA] bg-white/95 px-2 py-1 text-center text-[10px] font-medium leading-snug text-[#5B5245] shadow-[0_4px_12px_-6px_rgba(60,45,25,0.35)] dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200",
                      )}
                    >
                      {bubble}
                    </span>
                  ) : null}

                  <span className={cn("relative inline-flex", dim && "opacity-50")}>
                    <MascotBubble
                      name={student.name}
                      character={student.mascot ?? undefined}
                      size={62}
                    />
                    <span
                      className="absolute -left-1.5 bottom-0.5 h-4 w-1.5 rounded-sm shadow-sm"
                      style={{ backgroundColor: books[0] }}
                      aria-hidden
                    />
                    <span
                      className="absolute -left-2.5 bottom-1 h-3 w-1 rounded-sm shadow-sm"
                      style={{ backgroundColor: books[1] }}
                      aria-hidden
                    />
                  </span>

                  <span className="flex max-w-[150px] items-center gap-1 rounded-[6px] border border-[#E3DACA] bg-white/92 px-2 py-1 text-[10px] leading-none shadow-[0_1px_2px_rgba(60,45,25,0.08)] dark:border-slate-700 dark:bg-slate-800/92">
                    <span className={cn("size-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
                    <span className="truncate font-medium text-foreground">{student.name}</span>
                    <span className={cn("shrink-0", meta.text)}>| {meta.label}</span>
                  </span>
                </button>
              </span>
            </div>
          );
        })}

        {/* Floating live status bar */}
        <div className="absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-3">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full bg-slate-900/95 px-4 py-1.5 text-[10px] text-slate-200 shadow-lg">
            <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wide">
              <span className={cn(styles.liveDot, "size-1.5 rounded-full bg-red-500")} aria-hidden />
              Live
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
              {counts.present} in class
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
              {counts.late} late
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-red-400" aria-hidden />
              {counts.absent} absent
            </span>
            {loading ? <span className="text-slate-400">reading attendance…</span> : null}
          </div>
        </div>
      </div>
    );
  }

  const seatSize = large ? 56 : 44;

  return (
    <div
      className={cn(
        large
          ? "flex h-full min-h-0 flex-col"
          : "rounded-xl border border-[#d8c9b0] bg-[#e9dfcd] shadow-inner dark:border-border dark:bg-muted/40 p-2.5 sm:p-3",
      )}
    >
      <div
        className={cn(
          styles.room,
          "rounded-lg border border-[#cfd9ea] dark:border-border",
          large ? "flex min-h-0 flex-1 flex-col overflow-auto p-4 sm:p-6" : "p-3 sm:p-4",
        )}
      >
        <header className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-700/70 dark:text-sky-400/70">
            Classroom
          </p>
          <p className="truncate text-[11px] font-medium text-slate-600 dark:text-muted-foreground">
            {sectionName}
          </p>
        </header>

        {/* Whiteboard */}
        <div
          className={cn(
            "mx-auto mt-2 w-full",
            large ? "max-w-[360px]" : "max-w-[240px]",
          )}
        >
          <div className="rounded-md border border-slate-300 bg-white p-2 shadow-sm dark:border-border dark:bg-slate-800">
            <div className="flex items-end gap-1.5">
              <span className="h-4 w-2 rounded-sm bg-sky-300" />
              <span className="h-7 w-2 rounded-sm bg-indigo-400" />
              <span className="h-5 w-2 rounded-sm bg-sky-500" />
              <span className="ml-auto text-[10px] text-slate-400">⅓ + ¼ = ¾</span>
            </div>
          </div>
          <div className="mx-auto h-1.5 w-24 rounded-b bg-slate-300/70" />
        </div>

        {/* Teacher */}
        {teacherName ? (
          <div className="mt-3 flex flex-col items-center gap-1">
            <div className="relative">
              {teacherBubble ? (
                <span
                  key={teacherBubble}
                  className={cn(
                    styles.bubble,
                    "absolute -top-9 left-1/2 z-20 w-max max-w-[220px] -translate-x-1/2 whitespace-normal rounded-[6px] border border-[#E3DACA] bg-white/95 px-2 py-1 text-center text-[10px] font-medium leading-snug text-[#5B5245] shadow-[0_4px_12px_-6px_rgba(60,45,25,0.35)] dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200",
                  )}
                >
                  {teacherBubble}
                </span>
              ) : null}
              <MascotBubble
                name={teacherName}
                character={teacherMascot ?? undefined}
                size={large ? 56 : 44}
              />
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card/90 px-2 py-0.5 text-[10px] font-medium shadow-sm">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
              {teacherName.split(" ")[0]} | Teacher
            </span>
          </div>
        ) : null}

        {/* Desk grid */}
        <ul
          className={cn(
            "grid gap-x-2 gap-y-3",
            "mt-3 grid-cols-3 sm:grid-cols-5",
            large && "grid-cols-4 sm:grid-cols-6 xl:grid-cols-8",
          )}
        >
          {students.slice(0, SEAT_COUNT).map((student, index) => {
            const status = statusOf(student, marks);
            const meta = STATUS_META[status] ?? STATUS_META.none!;
            const selected = student.studentId === selectedId;
            const bubble = bubbles[student.studentId];
            const books = DESK_BOOK_COLORS[index % DESK_BOOK_COLORS.length]!;
            const dim = status === "absent" || status === "none";
            return (
              <li key={student.studentId} className="relative flex min-w-0 flex-col items-center">
                {bubble ? (
                  <span
                    key={bubble}
                    className={cn(
                      styles.bubble,
                      "absolute -top-5 z-10 whitespace-nowrap rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-medium shadow-sm",
                    )}
                  >
                    {bubble}
                  </span>
                ) : null}

                <button
                  type="button"
                  onClick={() => onSelectStudent?.(student.studentId)}
                  className={cn(
                    "flex w-full flex-col items-center gap-1 rounded-md p-0.5 outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-amber-500/60",
                    selected && "ring-2 ring-amber-500/60",
                  )}
                  aria-label={`${student.name} | ${meta.label}`}
                >
                  <span className={cn(styles.float, dim && "opacity-50")} style={{ animationDelay: `${(index % 6) * 0.35}s` }}>
                    <span
                      className={styles.wander}
                      style={
                        {
                          "--wander-duration": `${5 + (index % 5) * 1.2}s`,
                          "--wander-delay": `${(index % 8) * 0.3}s`,
                        } as React.CSSProperties
                      }
                    >
                      <MascotBubble
                        name={student.name}
                        character={student.mascot ?? undefined}
                        size={seatSize}
                      />
                    </span>
                  </span>

                  <span
                    className={cn(
                      "relative flex h-8 w-full items-center justify-center rounded-[3px] border border-slate-300 bg-white shadow-sm dark:border-border dark:bg-slate-800",
                      large ? "h-10 max-w-[104px]" : "max-w-[72px]",
                    )}
                  >
                    <span
                      className="absolute bottom-1 left-1.5 h-4 w-1 rounded-sm"
                      style={{ backgroundColor: books[0] }}
                    />
                    <span
                      className="absolute bottom-1 left-3 h-3 w-1 rounded-sm"
                      style={{ backgroundColor: books[1] }}
                    />
                    <span className="absolute bottom-1 right-2 h-2.5 w-3 rounded-[2px] border border-slate-300 bg-slate-50 dark:border-border dark:bg-slate-700" />
                  </span>
                </button>

                <span
                  className={cn(
                    "mt-0.5 flex max-w-full items-center gap-1 rounded-full border border-border bg-card/85 px-1.5 py-0.5 leading-none shadow-sm",
                    large ? "text-[11px]" : "text-[9px]",
                  )}
                >
                  <span className={cn("size-1.5 shrink-0 rounded-full", meta.dot)} aria-hidden />
                  <span className="truncate font-medium text-foreground">{student.name}</span>
                  <span className={cn("shrink-0", meta.text)}>| {meta.label}</span>
                </span>
              </li>
            );
          })}

          {Array.from({ length: Math.max(0, SEAT_COUNT - students.length) }).map((_, i) => (
            <li
              key={`empty-${i}`}
              className="flex flex-col items-center gap-1 opacity-40"
              aria-hidden
            >
              <span className="size-[44px] rounded-full border border-dashed border-slate-400/60" />
              <span className="h-8 w-full max-w-[72px] rounded-[3px] border border-dashed border-slate-300" />
            </li>
          ))}
        </ul>
      </div>

      {/* Live status bar */}
      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full bg-slate-900 px-3 py-1.5 text-[10px] text-slate-200">
        <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wide">
          <span className={cn(styles.liveDot, "size-1.5 rounded-full bg-red-500")} aria-hidden />
          Live
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
          {counts.present} in class
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
          {counts.late} late
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-red-400" aria-hidden />
          {counts.absent} absent
        </span>
        {loading ? <span className="text-slate-400">reading attendance…</span> : null}
      </div>
    </div>
  );
}

/* --- Room furniture (fullscreen only, purely decorative) ------------------ */

const WOOD_LINE = "#C9AC7E";
const WOOD_FILL = "#EFE2CB";
const WOOD_TOP = "#F6EAD3";
const INK_SOFT = "#CFC5B3";

function Window({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 44" className={className} aria-hidden>
      <rect x="1" y="1" width="62" height="42" rx="5" fill="#EAF2F8" stroke="#CBBFA9" />
      <path d="M32 1v42M1 22h62" stroke="#CBBFA9" strokeWidth="1.2" />
      <path d="M5 6h22M5 10h14" stroke="#DCE9F2" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function WallClock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <circle cx="12" cy="12" r="10" fill="#FFFDF8" stroke="#CBBFA9" strokeWidth="1.2" />
      <path d="M12 6.5V12l3.2 2" stroke="#6B6155" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <circle cx="12" cy="12" r="1" fill="#6B6155" />
    </svg>
  );
}

function Whiteboard({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 88" className={className} fill="none" aria-hidden>
      <rect x="1" y="1" width="218" height="72" rx="8" fill="#FFFFFF" stroke="#D6CCBC" />
      <rect x="14" y="14" width="80" height="46" rx="5" fill="#F7F9FB" stroke="#E6EAEF" />
      <rect x="24" y="38" width="9" height="14" rx="2" fill="#9FB6C8" />
      <rect x="39" y="30" width="9" height="22" rx="2" fill="#7E99AE" />
      <rect x="54" y="34" width="9" height="18" rx="2" fill="#B7C8D6" />
      <path d="M120 30h74M120 42h54M120 54h62" stroke="#E4DAC9" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="40" y="78" width="140" height="6" rx="3" fill="#D9CFBE" />
    </svg>
  );
}

function Desk({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 86" className={className} fill="none" aria-hidden>
      <rect x="40" y="3" width="40" height="17" rx="7" fill="#E9E3D8" stroke="#CFC6B6" />
      <rect x="45" y="8" width="30" height="7" rx="3.5" fill="#F6F2EA" />
      <rect x="6" y="30" width="108" height="42" rx="8" fill="#EBD8B8" stroke={WOOD_LINE} />
      <rect x="12" y="36" width="96" height="30" rx="5" fill={WOOD_TOP} />
      <rect x="24" y="42" width="30" height="17" rx="2.5" fill="#3F4E5E" />
      <rect x="27" y="44" width="24" height="11" rx="1.5" fill="#9DB8CC" />
      <rect x="20" y="57" width="38" height="4" rx="2" fill="#C2CCD6" />
      <rect x="64" y="43" width="24" height="15" rx="2" fill="#FCF9F3" stroke="#DCD3C3" />
      <path d="M68 48h16M68 53h11" stroke={INK_SOFT} strokeWidth="1.6" strokeLinecap="round" />
      <rect x="92" y="42" width="6" height="16" rx="2" fill="#B9A17C" />
    </svg>
  );
}

function Bookshelf({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 110 130" className={className} fill="none" aria-hidden>
      <rect x="2" y="2" width="106" height="126" rx="6" fill={WOOD_FILL} stroke={WOOD_LINE} />
      <rect x="8" y="36" width="94" height="3" rx="1.5" fill="#DCC9A6" />
      <rect x="8" y="72" width="94" height="3" rx="1.5" fill="#DCC9A6" />
      <rect x="8" y="108" width="94" height="3" rx="1.5" fill="#DCC9A6" />

      <rect x="12" y="12" width="9" height="24" rx="1.5" fill="#8FA3B8" />
      <rect x="23" y="16" width="9" height="20" rx="1.5" fill="#B9A17C" />
      <rect x="34" y="10" width="9" height="26" rx="1.5" fill="#8FA58F" />
      <rect x="45" y="18" width="9" height="18" rx="1.5" fill="#B08E86" />
      <rect x="56" y="13" width="9" height="23" rx="1.5" fill="#A9B4C4" />

      <rect x="12" y="48" width="9" height="24" rx="1.5" fill="#B9A17C" />
      <rect x="23" y="52" width="9" height="20" rx="1.5" fill="#A9B4C4" />
      <rect x="34" y="46" width="9" height="26" rx="1.5" fill="#B08E86" />
      <rect x="45" y="54" width="9" height="18" rx="1.5" fill="#8FA3B8" />

      <rect x="12" y="96" width="34" height="8" rx="2" fill="#8FA3B8" />
      <rect x="16" y="88" width="28" height="8" rx="2" fill="#B08E86" />
      <rect x="20" y="80" width="22" height="8" rx="2" fill="#8FA58F" />
      <rect x="60" y="84" width="9" height="24" rx="1.5" fill="#B9A17C" />
      <rect x="71" y="90" width="9" height="18" rx="1.5" fill="#A9B4C4" />
    </svg>
  );
}

function Lounge({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 92" className={className} fill="none" aria-hidden>
      <rect x="10" y="34" width="120" height="40" rx="14" fill="#CDD8E1" stroke="#A9B8C6" />
      <rect x="18" y="18" width="104" height="28" rx="12" fill="#DFE7EE" stroke="#A9B8C6" />
      <rect x="22" y="62" width="12" height="16" rx="3" fill="#B9A17C" />
      <rect x="106" y="62" width="12" height="16" rx="3" fill="#B9A17C" />
      <path d="M40 48h60" stroke="#B9C6D2" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Rug({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 80" className={className} fill="none" aria-hidden>
      <ellipse cx="80" cy="40" rx="78" ry="38" fill="#EFE4D2" stroke="#DCCBB0" />
      <ellipse cx="80" cy="40" rx="58" ry="25" fill="#F6EEDD" stroke="#E6D8BF" strokeDasharray="4 5" />
    </svg>
  );
}

function RoundTable({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 112" className={className} fill="none" aria-hidden>
      <ellipse cx="24" cy="40" rx="14" ry="10" fill="#DCD0BC" stroke={WOOD_LINE} />
      <ellipse cx="136" cy="40" rx="14" ry="10" fill="#DCD0BC" stroke={WOOD_LINE} />
      <ellipse cx="80" cy="98" rx="14" ry="10" fill="#DCD0BC" stroke={WOOD_LINE} />
      <ellipse cx="80" cy="48" rx="46" ry="27" fill={WOOD_FILL} stroke={WOOD_LINE} />
      <ellipse cx="80" cy="44" rx="37" ry="21" fill="#F7EDD9" stroke="#E0CEAD" />
      <path d="M62 44h36" stroke="#DCC9A6" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Stage({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 108" className={className} fill="none" aria-hidden>
      <rect x="10" y="52" width="220" height="34" rx="10" fill="#E7DCC8" stroke={WOOD_LINE} />
      <rect x="10" y="52" width="220" height="10" rx="5" fill="#F1E7D4" />
      <rect x="98" y="28" width="44" height="26" rx="5" fill="#FFFDF8" stroke={WOOD_LINE} />
      <path d="M108 36h24M108 43h16" stroke="#DCC9A6" strokeWidth="2" strokeLinecap="round" />
      <rect x="90" y="86" width="60" height="8" rx="4" fill="#DCC9A6" />
    </svg>
  );
}

function Plant({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 64" className={className} fill="none" aria-hidden>
      <path
        d="M14 44h20l-3 17a3 3 0 0 1-3 3H20a3 3 0 0 1-3-3z"
        fill="#C98B5E"
        stroke="#A96F45"
      />
      <path d="M24 44c-10-6-14-16-12-26 10 2 16 10 12 26Z" fill="#8FA58F" stroke="#75886F" />
      <path d="M24 44c10-6 14-16 12-26-10 2-16 10-12 26Z" fill="#A9BCA4" stroke="#75886F" />
      <path d="M24 44V20" stroke="#75886F" strokeWidth="1.6" />
    </svg>
  );
}
