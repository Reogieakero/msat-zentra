"use client";

import { Fragment, useEffect, type RefObject } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  BookOpen,
  CalendarDays,
  Check,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Loader2,
  ShieldCheck,
  Tags,
  Users,
} from "lucide-react";
import { StudentMascot } from "@/components/student-mascot/StudentMascot";
import { Button } from "@/components/ui/button";
import { TeacherSearchField, searchEmptyMessage } from "@/app/teacher/components/TeacherSearchField";
import { Calendar } from "@/components/ui/calendar";
import { FolderCard } from "@/components/ui/FolderCard";
import { Pill } from "@/components/ui/pill";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { BamaChatType, BamaConversation } from "./bama-conversations";
import { CATEGORY_COLORS } from "../../anecdotal/components/AnecdotalSideRail";
import { CATEGORIES, CATEGORY_TONES, TIERS } from "./bama-flow";
import type { AnecdotalFlow } from "./useAnecdotalFlow";
import type { Sf10AccessFlow } from "./useSf10AccessFlow";
import type { Sf10AutofillFlow } from "./useSf10AutofillFlow";
import { TimePickers } from "./TimePickers";
import styles from "./bama-thread.module.css";
import dialogStyles from "./bama-flow-dialogs.module.css";

interface BamaThreadProps {
  active: BamaConversation | null;
  sending: boolean;
  flow: AnecdotalFlow;
  sf10Flow: Sf10AccessFlow;
  autofillFlow: Sf10AutofillFlow;
  typeLabel: string;
  threadRef: RefObject<HTMLDivElement | null>;
  onStartChat: (type: BamaChatType) => void;
  onViewRecord: (recordId: string) => void;
}

const STARTERS: {
  key: BamaChatType;
  title: string;
  description: string;
  path: string;
  icon: typeof FileText;
  accent: string;
}[] = [
  {
    key: "anecdotal",
    title: "Anecdotal Record",
    description: "Write an incident report",
    path: "chat/anecdotal",
    icon: FileText,
    accent: "text-amber-500",
  },
  {
    key: "sf10-access",
    title: "SF10 Access",
    description: "Request SF10 read access",
    path: "chat/sf10-access",
    icon: FolderOpen,
    accent: "text-blue-500",
  },
  {
    key: "sf10-autofill",
    title: "SF10 Auto-fill",
    description: "Fill SF10 from approved grades",
    path: "chat/sf10-autofill",
    icon: FileSpreadsheet,
    accent: "text-emerald-500",
  },
];

function StarterColumnHead({
  icon,
  title,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="-mx-2.5 flex items-center justify-between gap-2 border-b border-border px-3.5 pb-2"
      aria-label={title}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
        {icon} <span className="truncate">{title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">{action}</span>
    </div>
  );
}

/* Kanban column shell shared by every inline chat picker (student, class,
   category, tier, date, SF10 section/students) — matches the history rail
   and starter board: muted column, bordered head, white cards. */
const PICK_COLUMN =
  "flex min-w-0 w-full max-w-[30rem] self-center flex-col gap-2 rounded-xl border border-border bg-muted/60 p-2.5 text-left [font-family:var(--font-inter)] dark:bg-muted/20";

const PICK_CARD =
  "flex min-w-0 cursor-pointer flex-col gap-0.5 rounded-lg border bg-white p-3 text-left shadow-sm transition-colors [font-family:var(--font-inter)] hover:border-primary/60 hover:shadow dark:bg-card";

function PickColumnHead({
  icon,
  title,
  count,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  count?: number;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="-mx-2.5 flex items-center justify-between gap-2 border-b border-border px-3.5 pb-2"
      aria-label={count !== undefined ? `${title}, ${count}` : title}
    >
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-semibold">
        {icon} <span className="truncate">{title}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {action ??
          (count !== undefined ? (
            <span className="shrink-0 text-xs font-semibold text-muted-foreground">{count}</span>
          ) : null)}
      </span>
    </div>
  );
}

export function BamaThread({
  active,
  sending,
  flow,
  sf10Flow,
  autofillFlow,
  typeLabel,
  threadRef,
  onStartChat,
  onViewRecord,
}: BamaThreadProps) {
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [active?.messages.length, active?.id, sending, threadRef]);

  const anecOpen = !!active && active.type === "anecdotal" && !active.filed;
  const showStudentPicker = anecOpen && flow.studentId === "" && !flow.editingRecordId;
  const showClassPicker =
    anecOpen &&
    !flow.editingRecordId &&
    flow.studentId !== "" &&
    flow.selectedClass === null &&
    flow.classes.length > 0;
  const showCategoryPicker =
    anecOpen && flow.selectedClass !== null && flow.category === null;
  const showTierPicker =
    anecOpen && flow.category !== null && flow.tier === null;
  const showDatetimePicker =
    anecOpen && flow.tier !== null && flow.observationDate === null;
  const sf10Open = !!active && active.type === "sf10-access" && !active.filed;
  const showSf10SectionPicker = sf10Open && sf10Flow.phase === "section";
  const showSf10StudentPicker = sf10Open && sf10Flow.phase === "students";
  const autofillOpen = !!active && active.type === "sf10-autofill" && !active.filed;
  const showAutofillSectionPicker = autofillOpen && autofillFlow.phase === "section";
  const showAutofillStudentPicker = autofillOpen && autofillFlow.phase === "students";
  const showAutofillPreview = autofillOpen && autofillFlow.phase === "preview";

  const classNeedle = flow.classQ.trim().toLowerCase();
  const classMatches = classNeedle
    ? flow.classes.filter(
        (c) =>
          c.subjectName.toLowerCase().includes(classNeedle) ||
          c.sectionName.toLowerCase().includes(classNeedle),
      )
    : [];

  if (!active) {
    return (
      <div className={styles.welcome}>
        <span className={styles.welcomeAvatar} aria-hidden>
          <StudentMascot name="Bama" character="crt" size={96} />
        </span>
        <h1 className={styles.welcomeTitle}>Chat with Bama</h1>
        <p className={styles.welcomeBody}>
          Pick what you need help with — your chats are grouped by type on the left.
        </p>
        <div className={styles.typeGrid} role="group" aria-label="Chat starter actions">
          {STARTERS.map((s) => {
            const StarterIcon = s.icon;
            return (
              <div
                key={s.key}
                className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-muted/60 p-2.5 text-left [font-family:var(--font-inter)] dark:bg-muted/20"
                aria-label={s.title}
              >
                <StarterColumnHead
                  icon={<StarterIcon size={14} aria-hidden className={s.accent} />}
                  title={s.title}
                  action={
                    <Button
                      type="button"
                      variant="outline"
                      className="h-6 px-2 text-[12px]"
                      onClick={() => onStartChat(s.key)}
                    >
                      Start
                    </Button>
                  }
                />
                <button
                  type="button"
                  onClick={() => onStartChat(s.key)}
                  aria-label={`Start ${s.title}`}
                  className="flex min-w-0 cursor-pointer flex-col gap-1.5 rounded-lg border bg-white p-3 text-left shadow-sm transition-colors [font-family:var(--font-inter)] hover:border-primary/60 hover:shadow dark:bg-card"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className="truncate font-mono text-[12px] font-medium text-muted-foreground"
                      title={s.path}
                    >
                      {s.path}
                    </span>
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
                      aria-hidden
                    >
                      <StarterIcon size={13} />
                    </span>
                  </span>
                  <span className="truncate text-sm font-semibold leading-snug" title={s.title}>
                    {s.title}
                  </span>
                  <span className="text-xs leading-snug text-muted-foreground">{s.description}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={styles.threadHead}>
        <p className={styles.threadTitle}>{active.title}</p>
        <Pill tone="amber" label="Chat type">
          {typeLabel}
        </Pill>
      </div>
      <div ref={threadRef} className={styles.thread} aria-live="polite" aria-label="Messages">
        {active.messages.map((m) =>
          m.from === "assistant" ? (
            <div key={m.id} className={styles.rowAssistant}>
              <span className={styles.avatar} aria-hidden>
                <StudentMascot name="Bama" character="crt" size={40} />
              </span>
              <div className={styles.assistantCol}>
                <p className={styles.bubbleAssistant}>{m.text}</p>
                {m.preview ? (
                  <section className={styles.reviewPanel} aria-label="Review before filing">
                    <header className={styles.reviewHeader}>
                      <span className={styles.reviewIcon} aria-hidden>
                        <ClipboardCheck size={16} />
                      </span>
                      <span className={styles.reviewHeading}>
                        <h3 className={styles.reviewTitle}>
                          {m.preview.editing ? "Review changes before saving" : "Review before filing"}
                        </h3>
                        <p className={styles.reviewSub}>
                          {m.preview.editing
                            ? "Confirm the corrections — the filed record is replaced on save."
                            : "Check the details before this is filed to the anecdotal log."}
                        </p>
                      </span>
                    </header>

                    <div className={styles.reviewStudent}>
                      <span className={styles.reviewAvatar}>
                        <StudentMascot
                          name={m.preview.studentName}
                          seed={m.preview.lrn}
                          character={m.preview.mascot ?? undefined}
                          size={32}
                        />
                      </span>
                      <span className={styles.reviewIdentity}>
                        <span className={styles.reviewStudentName}>{m.preview.studentName}</span>
                        <span className="text-[12px] tabular-nums text-muted-foreground">
                          {m.preview.lrn}
                        </span>
                      </span>
                    </div>

                    <dl className={styles.reviewGrid}>
                      <div>
                        <dt>Category</dt>
                        <dd>{m.preview.category}</dd>
                      </div>
                      <div>
                        <dt>Confidentiality</dt>
                        <dd>{m.preview.tier}</dd>
                      </div>
                      <div>
                        <dt>Observed</dt>
                        <dd>{m.preview.observationDateTime}</dd>
                      </div>
                      <div>
                        <dt>Location</dt>
                        <dd>{m.preview.location}</dd>
                      </div>
                    </dl>

                    <div className={styles.reviewBlock}>
                      <p className={styles.reviewLabel}>Incident</p>
                      <p className={styles.reviewBody}>{m.preview.incident}</p>
                    </div>
                    {m.preview.notes ? (
                      <div className={styles.reviewBlock}>
                        <p className={styles.reviewLabel}>Notes</p>
                        <p className={styles.reviewBody}>{m.preview.notes}</p>
                      </div>
                    ) : null}

                    <footer className={styles.reviewActions}>
                      <span className={styles.reviewHint}>
                        {m.preview.editing
                          ? "Saving overwrites the original record."
                          : "Files as a GCForm-01 anecdotal record."}
                      </span>
                      <Button
                        type="button"
                        className="h-6 shrink-0 px-3 text-[12px]"
                        disabled={flow.filing || !flow.canFile}
                        onClick={() => void flow.fileRecord()}
                      >
                        {flow.filing ? (
                          <Loader2 size={16} className="animate-spin" aria-hidden />
                        ) : null}
                        {flow.filing
                          ? m.preview.editing
                            ? "Saving…"
                            : "Filing…"
                          : m.preview.editing
                            ? "Save changes"
                            : "File record"}
                      </Button>
                    </footer>
                  </section>
                ) : null}
                        {m.detail ? (
                          <div className={styles.filedCard}>
                            <button
                              type="button"
                              className={`${styles.folderDrop} ${styles.folderButton}`}
                              onClick={() => onViewRecord(m.detail!.recordId)}
                              aria-label={`Open ${m.detail.studentName}'s anecdotal record`}
                            >
                              <FolderCard
                                label={m.detail.studentName}
                                sublabel={`${m.detail.category} · ${m.detail.observationDateTime}`}
                                folderColor={CATEGORY_COLORS[m.detail.category.toLowerCase()]}
                                files={[
                                  {
                                    name: "GCForm-01",
                                    tag: m.detail.category,
                                    tone: CATEGORY_TONES[m.detail.category.toLowerCase()] ?? 1,
                                    icon: "doc",
                                  },
                                ]}
                              />
                            </button>
                            <p className={styles.filedHead}>
                              <Check aria-hidden /> Filed · {m.detail.category} · {m.detail.observationDateTime}
                            </p>
                            <p className={styles.filedText}>{m.detail.incident}</p>
                          </div>
                        ) : null}
                        {m.sf10Preview ? (
                          <div
                            className={PICK_COLUMN.replace(" self-center", " self-start")}
                            aria-label="Review before submitting"
                          >
                            <PickColumnHead
                              icon={<ClipboardCheck size={14} aria-hidden className="text-amber-500" />}
                              title="Review before submitting"
                              action={
                                <Pill tone="amber" label="Section">
                                  {m.sf10Preview.section} · {m.sf10Preview.gradeLevel}
                                </Pill>
                              }
                            />
                            <div className={`${PICK_CARD} cursor-default`}>
                              <span className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Students
                              </span>
                              <span className="text-sm font-medium text-foreground">
                                {m.sf10Preview.studentCount} selected
                              </span>
                            </div>
                            <div className={`${PICK_CARD} cursor-default`}>
                              <span className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Names
                              </span>
                              <span className="flex flex-wrap gap-1.5">
                                {m.sf10Preview.studentNames.slice(0, 8).map((n, i) => (
                                  <span
                                    key={`${n}-${i}`}
                                    className="min-w-0 max-w-full truncate text-[13px] font-semibold text-foreground"
                                    title={n}
                                  >
                                    {n}
                                  </span>
                                ))}
                                {m.sf10Preview.studentNames.length > 8 ? (
                                  <Pill label="More students">
                                    +{m.sf10Preview.studentNames.length - 8} more
                                  </Pill>
                                ) : null}
                              </span>
                            </div>
                            <div className={`${PICK_CARD} cursor-default`}>
                              <span className="text-[12px] font-semibold tracking-wide text-muted-foreground uppercase">
                                Reason
                              </span>
                              <span className="text-sm text-foreground">{m.sf10Preview.reason}</span>
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="h-6 px-3 text-[12px]"
                                disabled={sf10Flow.submitting || !!active.filed}
                                onClick={() => sf10Flow.editReason()}
                              >
                                Edit reason
                              </Button>
                              <Button
                                type="button"
                                className="h-6 px-3 text-[12px]"
                                disabled={sf10Flow.submitting || !sf10Flow.canSubmit || !!active.filed}
                                onClick={() => sf10Flow.submitRequest()}
                              >
                                {sf10Flow.submitting ? (
                                  <Loader2 size={16} className="animate-spin" aria-hidden />
                                ) : null}
                                {sf10Flow.submitting ? "Submitting…" : "Submit request"}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                        {m.sf10Detail ? (
                          <div className={styles.filedCard}>
                            <p className={styles.filedHead}>
                              <Check aria-hidden /> Request submitted · {m.sf10Detail.section}
                            </p>
                            <p className={styles.filedText}>
                              {m.sf10Detail.studentCount} student{m.sf10Detail.studentCount === 1 ? "" : "s"} · pending verification by the records desk.
                            </p>
                            <Button type="button" variant="outline" size="sm" asChild>
                              <Link href="/teacher/advisory/sf10-access">
                                Track in SF10 Access
                              </Link>
                            </Button>
                          </div>
                        ) : null}
                        {m.sf10AutofillDetail ? (
                          <div className={styles.filedCard}>
                            <p className={styles.filedHead}>
                              <Check aria-hidden /> SF10 auto-fill · {m.sf10AutofillDetail.section}
                            </p>
                            <p className={styles.filedText}>
                              {m.sf10AutofillDetail.schoolYear} · {m.sf10AutofillDetail.updated} updated ·{" "}
                              {m.sf10AutofillDetail.skipped} skipped
                              {m.sf10AutofillDetail.failed > 0
                                ? ` · ${m.sf10AutofillDetail.failed} failed`
                                : ""}
                            </p>
                            <ul className="m-0 flex list-none flex-col gap-1 p-0">
                              {m.sf10AutofillDetail.results.slice(0, 12).map((r, i) => (
                                <li
                                  key={`${r.name}-${i}`}
                                  className="flex min-w-0 items-center gap-2 text-xs"
                                >
                                  <span
                                    aria-hidden
                                    className={
                                      r.status === "updated"
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : r.status === "failed"
                                          ? "text-rose-600 dark:text-rose-400"
                                          : "text-muted-foreground"
                                    }
                                  >
                                    {r.status === "updated" ? "✓" : r.status === "failed" ? "✕" : "–"}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-foreground" title={r.name}>
                                    {r.name}
                                  </span>
                                  <span className="min-w-0 max-w-[14rem] truncate text-muted-foreground" title={r.message}>
                                    {r.message}
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <Button type="button" variant="outline" size="sm" asChild>
                              <Link href="/teacher/advisory/sf10-access">
                                Open SF10 Access
                              </Link>
                            </Button>
                          </div>
                        ) : null}
              </div>
            </div>
          ) : (
            <div key={m.id} className={styles.rowUser}>
              <p className={styles.bubbleUser}>{m.text}</p>
            </div>
          )
        )}
        {sending ? (
          <div className={styles.rowAssistant} aria-label="Bama is typing">
            <span className={styles.avatar} aria-hidden>
              <StudentMascot name="Bama" character="crt" size={40} />
            </span>
            <p className={styles.bubbleAssistant}>
              <span className={styles.typing} aria-hidden>
                <span />
                <span />
                <span />
              </span>
            </p>
          </div>
        ) : null}
        {showStudentPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick a student">
            <PickColumnHead
              icon={<Users size={14} aria-hidden className="text-amber-500" />}
              title="Pick a student"
              count={flow.optionsPending ? undefined : flow.studentMatches.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Who is this anecdotal report for? Type a name and matches appear as
              you go.
            </p>
            <TeacherSearchField
              className="w-full"
              value={flow.studentQ}
              onChange={flow.setStudentQ}
              placeholder="Search name, LRN, or section…"
              aria-label="Search students"
              loading={flow.optionsPending}
            />
            {flow.optionsPending ? (
              <div aria-busy="true" aria-label="Loading students" className="flex flex-col gap-2">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-white p-3 shadow-sm dark:bg-card"
                    aria-hidden="true"
                  >
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/3" />
                  </div>
                ))}
              </div>
            ) : flow.studentQ.trim() === "" ? (
              <p className={dialogStyles.pickerEmpty}>
                Start typing a name, LRN, or section to see matching students.
              </p>
            ) : flow.studentRows.length === 0 ? (
              <p className={dialogStyles.pickerEmpty}>
                {searchEmptyMessage(flow.studentQ, "students")}
              </p>
            ) : (
              <div
                className={dialogStyles.kanbanList}
                role="listbox"
                aria-label="Students"
              >
                {flow.studentRows.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={PICK_CARD}
                    onClick={() => flow.handleStudentPick(s.id)}
                  >
                    <span className={dialogStyles.pickerName}>{s.name}</span>
                    <span className={dialogStyles.pickerMeta}>{s.lrn}</span>
                  </button>
                ))}
              </div>
            )}
            {flow.studentMatches.length > flow.studentRows.length ? (
              <p className={dialogStyles.pickerMore}>
                {flow.studentMatches.length - flow.studentRows.length} more — refine your search.
              </p>
            ) : null}
          </div>
        ) : null}
        {showClassPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick a class">
            <PickColumnHead
              icon={<BookOpen size={14} aria-hidden className="text-amber-500" />}
              title="Pick a class"
              count={flow.classes.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Which class is this report for? Type a subject or section and
              matches appear as you go.
            </p>
            <TeacherSearchField
              className="w-full"
              value={flow.classQ}
              onChange={flow.setClassQ}
              placeholder="Search subject or section…"
              aria-label="Search classes"
            />
            {flow.classQ.trim() === "" ? (
              <p className={dialogStyles.pickerEmpty}>
                Start typing a subject or section to see matching classes.
              </p>
            ) : classMatches.length === 0 ? (
              <p className={dialogStyles.pickerEmpty}>
                {searchEmptyMessage(
                  flow.classQ,
                  "classes",
                  "Try a different subject or section.",
                )}
              </p>
            ) : (
              <div
                className={dialogStyles.kanbanOptions}
                role="listbox"
                aria-label="Classes"
              >
                {classMatches.map((c) => {
                  const value = `${c.subjectId}|${c.sectionId}|${c.termId}`;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className={PICK_CARD}
                      onClick={() => flow.handleClassPick(value)}
                    >
                      <span className={dialogStyles.pickerName}>{c.subjectName}</span>
                      <span className={dialogStyles.pickerMeta}>{c.sectionName}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
        {showCategoryPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick a category">
            <PickColumnHead
              icon={<Tags size={14} aria-hidden className="text-amber-500" />}
              title="Pick a category"
              count={CATEGORIES.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              What is the category for this report?
            </p>
            <div
              className="grid w-full grid-cols-5 items-center gap-1 px-1 pb-0.5"
              role="listbox"
              aria-label="Categories"
            >
              {CATEGORIES.map(([value, label]) => {
                const color = CATEGORY_COLORS[value] ?? "#f59e0b";
                return (
                  <button
                    key={value}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="inline-flex h-7 w-full min-w-0 items-center justify-center gap-1 rounded-full border bg-white px-1 text-[12px] font-semibold shadow-sm transition-colors hover:bg-muted/60 dark:bg-card"
                    style={{
                      borderColor: `color-mix(in srgb, ${color} 55%, var(--border))`,
                      color,
                    }}
                    onClick={() => flow.handleCategoryPick(value)}
                  >
                    <span
                      className="size-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                      aria-hidden
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {showTierPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick a confidentiality tier">
            <PickColumnHead
              icon={<ShieldCheck size={14} aria-hidden className="text-amber-500" />}
              title="Pick a confidentiality tier"
              count={TIERS.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              What is the confidentiality tier?
            </p>
            <div
              className="grid w-full grid-cols-2 items-center gap-1.5 px-1 pb-0.5"
              role="listbox"
              aria-label="Confidentiality tiers"
            >
              {TIERS.map(([value, label]) => {
                const color = value === "confidential" ? "#dc2626" : "#d97706";
                return (
                  <button
                    key={value}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className="inline-flex h-7 w-full min-w-0 items-center justify-center gap-1 rounded-full border bg-white px-1 text-[12px] font-semibold shadow-sm transition-colors hover:bg-muted/60 dark:bg-card"
                    style={{
                      borderColor: `color-mix(in srgb, ${color} 55%, var(--border))`,
                      color,
                    }}
                    onClick={() => flow.handleTierPick(value)}
                  >
                    <ShieldCheck size={12} className="shrink-0" aria-hidden />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {showDatetimePicker ? (
          <div className={PICK_COLUMN} aria-label="Pick the incident date">
            <PickColumnHead
              icon={<CalendarDays size={14} aria-hidden className="text-amber-500" />}
              title="Pick the incident date"
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              When did this happen?
            </p>
            <div className={dialogStyles.datetimeRow}>
              <div className={dialogStyles.datetimeField}>
                <span className={dialogStyles.datetimeLabel}>
                  <CalendarDays aria-hidden /> Date
                </span>
                <Popover open={flow.datePopoverOpen} onOpenChange={flow.setDatePopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full justify-start gap-2 font-normal"
                      aria-haspopup="dialog"
                      aria-expanded={flow.datePopoverOpen}
                    >
                      <CalendarDays
                        size={14}
                        aria-hidden
                        className="shrink-0 text-muted-foreground"
                      />
                      <span
                        className={`truncate ${flow.dateInput ? "" : "text-muted-foreground"}`}
                      >
                        {flow.dateInput
                          ? format(new Date(`${flow.dateInput}T00:00:00`), "PPP")
                          : "Pick a date"}
                      </span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-auto">
                    <Calendar
                      mode="single"
                      selected={flow.dateInput ? new Date(`${flow.dateInput}T00:00:00`) : undefined}
                      defaultMonth={flow.dateInput ? new Date(`${flow.dateInput}T00:00:00`) : new Date()}
                      disabled={{ after: new Date() }}
                      onSelect={(day) => {
                        if (day) {
                          flow.setDateInput(format(day, "yyyy-MM-dd"));
                          flow.setDatePopoverOpen(false);
                        }
                      }}
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className={dialogStyles.datetimeField}>
                <span className={dialogStyles.datetimeLabel}>
                  <Clock aria-hidden /> Time
                </span>
                <TimePickers
                  value={flow.timeInput}
                  onChange={flow.setTimeInput}
                />
              </div>
            </div>
            <Button
              type="button"
              disabled={!flow.dateInput}
              onClick={flow.handleDatetimeConfirm}
            >
              Confirm date
            </Button>
          </div>
        ) : null}
        {showSf10SectionPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick an advisory section">
            <PickColumnHead
              icon={<FolderOpen size={14} aria-hidden className="text-amber-500" />}
              title="Pick a section"
              count={sf10Flow.rosterPending ? undefined : sf10Flow.sections.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Which advisory section is this SF10 request for?
            </p>
            {sf10Flow.rosterPending ? (
              <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading sections">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            ) : sf10Flow.sections.length === 0 ? (
              <p className={dialogStyles.pickerEmpty}>
                No advisory section assigned, or it could not be loaded. Contact the school office.
              </p>
            ) : (
              <div className={dialogStyles.kanbanOptions} role="listbox" aria-label="Advisory sections">
                {sf10Flow.sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={PICK_CARD}
                    onClick={() => sf10Flow.handleSectionPick(s.id)}
                  >
                    <span className={dialogStyles.pickerName}>{s.name}</span>
                    <span className={dialogStyles.pickerMeta}>{s.gradeLevel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {showSf10StudentPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick students for SF10 access">
            <PickColumnHead
              icon={<Users size={14} aria-hidden className="text-amber-500" />}
              title={`Pick students (${sf10Flow.pickedCount} of ${sf10Flow.candidateCount} selected)`}
              count={sf10Flow.rosterPending ? undefined : sf10Flow.candidateCount}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Toggle advisees, then press Done to continue.
            </p>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                className="h-6 px-2 text-[12px]"
                onClick={sf10Flow.selectAll}
              >
                Select all
              </Button>
            </div>
            <TeacherSearchField
              className="w-full"
              value={sf10Flow.studentQ}
              onChange={sf10Flow.setStudentQ}
              placeholder="Search name or LRN…"
              aria-label="Search students"
            />
            <div
              className={dialogStyles.kanbanList}
              role="listbox"
              aria-label="Advisees"
              aria-multiselectable="true"
            >
              {sf10Flow.rosterPending ? (
                <div aria-busy="true" aria-label="Loading students" className="flex flex-col gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-white p-3 shadow-sm dark:bg-card"
                      aria-hidden="true"
                    >
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  ))}
                </div>
              ) : sf10Flow.studentRows.length === 0 ? (
                <p className={dialogStyles.pickerEmpty}>
                  {searchEmptyMessage(sf10Flow.studentQ, "students")}
                </p>
              ) : (
                sf10Flow.studentRows.map((s) => {
                  const picked = sf10Flow.pickedLrns.includes(s.lrn);
                  return (
                    <button
                      key={s.lrn}
                      type="button"
                      role="option"
                      aria-selected={picked}
                      onClick={() => sf10Flow.toggleLrn(s.lrn)}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border bg-white p-3 text-left shadow-sm transition-colors hover:border-primary/60 hover:shadow dark:bg-card"
                    >
                      <span
                        aria-hidden="true"
                        className={`flex size-4 shrink-0 items-center justify-center rounded border ${picked ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}
                      >
                        {picked ? <Check size={12} aria-hidden /> : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={dialogStyles.pickerName}>{s.name}</span>
                        <span className={dialogStyles.pickerMeta}>{s.lrn}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            {sf10Flow.studentMatches.length > sf10Flow.studentRows.length ? (
              <p className={dialogStyles.pickerMore}>
                {sf10Flow.studentMatches.length - sf10Flow.studentRows.length} more — refine your search.
              </p>
            ) : null}
            <Button
              type="button"
              disabled={sf10Flow.pickedCount === 0}
              onClick={sf10Flow.handleStudentsDone}
            >
              Done — {sf10Flow.pickedCount} selected
            </Button>
          </div>
        ) : null}
        {showAutofillSectionPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick an advisory section">
            <PickColumnHead
              icon={<FileSpreadsheet size={14} aria-hidden className="text-emerald-500" />}
              title="Pick a section"
              count={autofillFlow.rosterPending ? undefined : autofillFlow.sections.length}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Which advisory section should I fill SF10 for?
            </p>
            {autofillFlow.rosterPending ? (
              <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading sections">
                {[0, 1].map((i) => (
                  <Skeleton key={i} className="h-9 w-full" />
                ))}
              </div>
            ) : autofillFlow.sections.length === 0 ? (
              <p className={dialogStyles.pickerEmpty}>
                No advisory section assigned, or it could not be loaded. Contact the school office.
              </p>
            ) : (
              <div className={dialogStyles.kanbanOptions} role="listbox" aria-label="Advisory sections">
                {autofillFlow.sections.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    className={PICK_CARD}
                    onClick={() => autofillFlow.handleSectionPick(s.id)}
                  >
                    <span className={dialogStyles.pickerName}>{s.name}</span>
                    <span className={dialogStyles.pickerMeta}>{s.gradeLevel}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : null}
        {showAutofillStudentPicker ? (
          <div className={PICK_COLUMN} aria-label="Pick advisees to fill">
            <PickColumnHead
              icon={<Users size={14} aria-hidden className="text-emerald-500" />}
              title={`Pick students (${autofillFlow.pickedCount} selected)`}
              count={autofillFlow.candidatesPending ? undefined : autofillFlow.candidateCount}
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Grade 7 advisees fill without a registry request — a new SF10 is
              created on the first fill. Grades 8–12 need approved SF10 access.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-6 px-2 text-[12px]"
                onClick={autofillFlow.selectAllReady}
              >
                Select ready
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-6 px-2 text-[12px]"
                onClick={autofillFlow.clearPicks}
              >
                Clear
              </Button>
            </div>
            <TeacherSearchField
              className="w-full"
              value={autofillFlow.studentQ}
              onChange={autofillFlow.setStudentQ}
              placeholder="Search name or LRN…"
              aria-label="Search students"
            />
            <div
              className={dialogStyles.kanbanList}
              role="listbox"
              aria-label="Advisees"
              aria-multiselectable="true"
            >
              {autofillFlow.candidatesPending ? (
                <div aria-busy="true" aria-label="Loading students" className="flex flex-col gap-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-white p-3 shadow-sm dark:bg-card"
                      aria-hidden="true"
                    >
                      <Skeleton className="h-4 w-2/3" />
                      <Skeleton className="h-3 w-1/3" />
                    </div>
                  ))}
                </div>
              ) : autofillFlow.candidatesError ? (
                <p className={dialogStyles.pickerEmpty}>Could not load advisees. Try again.</p>
              ) : autofillFlow.candidateRows.length === 0 ? (
                <p className={dialogStyles.pickerEmpty}>
                  {searchEmptyMessage(autofillFlow.studentQ, "students")}
                </p>
              ) : (
                autofillFlow.candidateRows.map((s) => {
                  const picked = autofillFlow.pickedLrns.includes(s.lrn);
                  return (
                    <button
                      key={s.lrn}
                      type="button"
                      role="option"
                      aria-selected={picked}
                      disabled={!s.ready}
                      onClick={() => autofillFlow.toggleLrn(s.lrn)}
                      className={`flex w-full items-center gap-2.5 rounded-lg border bg-white p-3 text-left shadow-sm transition-colors dark:bg-card ${
                        s.ready
                          ? "cursor-pointer hover:border-primary/60 hover:shadow"
                          : "cursor-not-allowed opacity-60"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex size-4 shrink-0 items-center justify-center rounded border ${picked ? "border-primary bg-primary text-primary-foreground" : "border-input"}`}
                      >
                        {picked ? <Check size={12} aria-hidden /> : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={dialogStyles.pickerName}>{s.name}</span>
                        <span className={dialogStyles.pickerMeta}>
                          {s.ready
                            ? `${s.lrn} · ${s.subjectsReady} subject${s.subjectsReady === 1 ? "" : "s"} ready${s.recordId ? "" : " · new SF10"}${s.carryForward ? " · continues the released form" : ""}`
                            : `${s.lrn} · ${s.reason ?? "Not ready"}`}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <Button
              type="button"
              disabled={autofillFlow.pickedCount === 0}
              onClick={autofillFlow.handleStudentsDone}
            >
              Done — {autofillFlow.pickedCount} selected
            </Button>
          </div>
        ) : null}
        {showAutofillPreview ? (
          <div className={PICK_COLUMN} aria-label="Review SF10 auto-fill">
            <PickColumnHead
              icon={<FileSpreadsheet size={14} aria-hidden className="text-emerald-500" />}
              title="Review before filling"
              count={autofillFlow.preview?.students.length}
              action={
                autofillFlow.preview?.schoolYear.name ? (
                  <Pill tone="green" label="School year">
                    {autofillFlow.preview.schoolYear.name}
                  </Pill>
                ) : null
              }
            />
            <p className="m-0 px-1 text-xs leading-snug text-muted-foreground">
              Q1–Q3 come from terms 1–3; Q4 stays blank. Only subjects approved for every term are written.
            </p>
            {autofillFlow.previewPending ? (
              <div aria-busy="true" aria-label="Loading preview" className="flex flex-col gap-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="flex min-w-0 flex-col gap-1.5 rounded-lg border bg-white p-3 shadow-sm dark:bg-card"
                    aria-hidden="true"
                  >
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                ))}
              </div>
            ) : autofillFlow.previewError ? (
              <p className={dialogStyles.pickerEmpty}>Could not build the preview. Try again.</p>
            ) : autofillFlow.preview ? (
              <div className="overflow-hidden rounded-lg border border-border bg-white dark:bg-card">
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableHead className="h-8 px-2.5 text-[12px]">Student</TableHead>
                      <TableHead className="h-8 px-2 text-[12px]">Subject</TableHead>
                      <TableHead className="h-8 px-2 text-right text-[12px]">Q1</TableHead>
                      <TableHead className="h-8 px-2 text-right text-[12px]">Q2</TableHead>
                      <TableHead className="h-8 px-2 text-right text-[12px]">Q3</TableHead>
                      <TableHead className="h-8 pl-2 pr-2.5 text-right text-[12px]">Rating</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {autofillFlow.preview.students.map((s) =>
                      s.rows.length === 0 ? (
                        <TableRow key={s.lrn}>
                          <TableCell className="px-2.5 py-2">
                            <span className={`${dialogStyles.pickerName} block`}>{s.name}</span>
                          </TableCell>
                          <TableCell colSpan={5} className="px-2 py-2 text-[12px] text-muted-foreground">
                            {s.reason ?? "Not ready"}
                          </TableCell>
                        </TableRow>
                      ) : (
                        <Fragment key={s.lrn}>
                          {s.rows.map((r, i) => (
                            <TableRow key={`${s.lrn}-${r.norm}`}>
                              {i === 0 ? (
                                <TableCell
                                  rowSpan={s.rows.length + (s.skipped.length > 0 ? 1 : 0)}
                                  className="border-r border-border px-2.5 py-2 align-top"
                                >
                                  <span className={`${dialogStyles.pickerName} block`}>{s.name}</span>
                                  <span className="text-[12px] text-muted-foreground">
                                    {s.rows.length} subject{s.rows.length === 1 ? "" : "s"}
                                  </span>
                                </TableCell>
                              ) : null}
                              <TableCell className="px-2 py-2 text-foreground">
                                <span
                                  className="block max-w-[7.5rem] truncate"
                                  title={r.subject}
                                >
                                  {r.subject}
                                </span>
                              </TableCell>
                              {(r.quarters.slice(0, 3) as Array<number | null>).map((q, qi) => (
                                <TableCell
                                  key={qi}
                                  className="px-2 py-2 text-right font-mono text-muted-foreground tabular-nums"
                                >
                                  {q ?? "—"}
                                </TableCell>
                              ))}
                              <TableCell className="py-2 pl-2 pr-2.5 text-right font-semibold tabular-nums">
                                {r.rating}
                              </TableCell>
                            </TableRow>
                          ))}
                          {s.skipped.length > 0 ? (
                            <TableRow key={`${s.lrn}-skipped`}>
                              <TableCell
                                colSpan={5}
                                className="px-2 py-1.5 text-[12px] text-muted-foreground"
                              >
                                Skipped: {s.skipped.map((k) => `${k.subject} (${k.reason})`).join("; ")}
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      ),
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-6 px-3 text-[12px]"
                disabled={autofillFlow.submitting}
                onClick={autofillFlow.backToStudents}
              >
                Back
              </Button>
              <Button
                type="button"
                className="h-6 px-3 text-[12px]"
                disabled={!autofillFlow.canSubmit}
                onClick={() => void autofillFlow.submit()}
              >
                {autofillFlow.submitting ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                ) : null}
                {autofillFlow.submitting ? "Filling…" : "Fill SF10"}
              </Button>
            </div>
          </div>
        ) : null}
        {flow.flowError ? <p className={styles.flowError}>{flow.flowError}</p> : null}
        {sf10Open && sf10Flow.flowError ? <p className={styles.flowError}>{sf10Flow.flowError}</p> : null}
        {autofillOpen && autofillFlow.flowError ? (
          <p className={styles.flowError}>{autofillFlow.flowError}</p>
        ) : null}
      </div>
    </>
  );
}
