export type SheetStatus = "present" | "absent" | "late" | "excused";

export interface OfferedSubject {
  assignmentId: string;
  subjectId: string;
  code: string;
  name: string;
  gradeLevel: string;
  teacherId: string;
  teacherName: string;
  canMark: boolean;
  ownerTeacherId?: string;
  ownerTeacherName?: string;
  isMine?: boolean;
  myAssignmentId?: string | null;
  takenByOther?: boolean;
}

export interface SheetStudent {
  studentId: string;
  name: string;
  lrn: string;
  attendanceRate: number;
  /** Persisted mascot character (StudentMascot sprite); null derives one. */
  mascot?: string | null;
  /**
   * Signed ADM case: seat-time attendance is not recorded for this learner —
   * the sheet lists them separately and never submits their marks.
   */
  admExempt?: boolean;
}

export interface SheetContext {
  sectionId: string;
  sectionName: string;
  termId: string;
  students: SheetStudent[];
}

export interface SubjectDayRecord {
  key: string;
  date: string;
  status: SheetStatus;
}

export interface NoClassDayInfo {
  date: string;
  scope: "whole_day" | "am" | "pm";
  reason: string;
}

export interface SubjectDays {
  sectionId: string;
  subjectId: string;
  termId: string;
  termStart: string | null;
  termEnd: string | null;
  noClassDays?: NoClassDayInfo[];
  /** Elapsed meetup dates (timetable minus no-class days, through today). */
  elapsedDates?: string[];
  records: SubjectDayRecord[];
}

export interface SectionRoster {
  sectionId: string;
  sectionName: string;
  termId: string;
  students: SheetStudent[];
}

export interface SubmitSheetPayload {
  sectionId: string;
  termId: string;
  date: string;
  subjectId: string;
  assignmentId?: string;
  slot: number;
  records: { studentId: string; status: SheetStatus }[];
}
