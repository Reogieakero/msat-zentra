import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  entryFindMany: vi.fn(),
  entryCount: vi.fn(),
  termFindUnique: vi.fn(),
  scheduleConfigFindFirst: vi.fn(),
  noClassDayFindMany: vi.fn(),
  teacherNameFindUnique: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    sectionTimetableEntry: {
      findMany: mocks.entryFindMany,
      count: mocks.entryCount,
    },
    term: { findUnique: mocks.termFindUnique },
    scheduleConfig: { findFirst: mocks.scheduleConfigFindFirst },
    noClassDay: { findMany: mocks.noClassDayFindMany },
    teacherName: { findUnique: mocks.teacherNameFindUnique },
  },
}));

import { getTeacherLoad } from "../src/services/teacher/timetable.read.service.js";
import { clearNoClassCache } from "../src/services/noClass.js";

const row = {
  subjectId: "math",
  sectionId: "sec-1",
  subject: { id: "math", name: "Mathematics", code: "MATH7" },
  section: { id: "sec-1", name: "G7-A", gradeLevel: "G7" },
  day: 2,
  period: 0,
  status: "APPROVED",
};

beforeEach(() => {
  vi.resetAllMocks();
  clearNoClassCache();
  mocks.entryCount.mockResolvedValue(1);
  mocks.entryFindMany.mockResolvedValue([row]);
  mocks.termFindUnique.mockResolvedValue({
    schoolYearId: "year-1",
    startDate: new Date("2026-11-03T00:00:00Z"),
    endDate: new Date("2027-02-10T00:00:00Z"),
  });
  mocks.scheduleConfigFindFirst.mockResolvedValue(null);
  mocks.teacherNameFindUnique.mockResolvedValue({ id: "teacher-name-1" });
  mocks.noClassDayFindMany.mockResolvedValue([
    {
      date: new Date("2026-12-03T00:00:00Z"),
      scope: "am",
      reason: "Inset",
    },
    {
      date: new Date("2026-12-01T00:00:00Z"),
      scope: "whole_day",
      reason: "Typhoon signal no. 2",
    },
  ]);
});

describe("teacher published load", () => {
  it("carries the term's no-class declarations as a sorted list", async () => {
    const load = await getTeacherLoad({
      userId: "teacher-1",
      role: "adviser",
      termId: "term-1",
      schoolYearId: "year-1",
    });

    expect(load.classes).toHaveLength(1);
    expect(load.linked).toBe(true);
    expect(load.classes[0]).toMatchObject({
      subjectName: "Mathematics",
      sectionName: "G7-A",
    });
    expect(load.slots).toHaveLength(1);
    expect(load.config).toMatchObject({ startTime: "07:30", periodMins: 60 });
    // The Class desk renders these as the shared "No class" placeholder /
    // half-day notice, so the date, scope and administrator reason survive.
    expect(load.noClassDays).toEqual([
      { date: "2026-12-01", scope: "whole_day", reason: "Typhoon signal no. 2" },
      { date: "2026-12-03", scope: "am", reason: "Inset" },
    ]);
  });

  it("returns an empty load without a selected term", async () => {
    const load = await getTeacherLoad({
      userId: "teacher-1",
      role: "adviser",
      termId: null,
      schoolYearId: null,
    });

    expect(load.classes).toEqual([]);
    expect(load.slots).toEqual([]);
    expect(load.noClassDays).toEqual([]);
    expect(mocks.entryFindMany).not.toHaveBeenCalled();
  });
});
