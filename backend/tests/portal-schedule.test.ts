import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  attendance: vi.fn(),
  profile: vi.fn(),
  roster: vi.fn(),
  term: vi.fn(),
  noClassDays: vi.fn(),
  scheduleConfig: vi.fn(),
  entries: vi.fn(),
  section: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    attendanceRecord: { findFirst: mocks.attendance },
    studentProfile: { findUnique: mocks.profile },
    studentRoster: { findFirst: mocks.roster },
    term: { findUnique: mocks.term },
    noClassDay: { findMany: mocks.noClassDays },
    scheduleConfig: { findFirst: mocks.scheduleConfig },
    sectionTimetableEntry: { findMany: mocks.entries },
    section: { findUnique: mocks.section },
  },
}));

import { getLearnerSchedule } from "../src/services/portal/learnerData.service.js";
import type { PortalTerm } from "../src/lib/portalAccess.js";

const term: PortalTerm = {
  id: "term-1",
  schoolYearId: "year-1",
  schoolYearName: "2026–2027",
  termNumber: 2,
  startDate: "2026-11-03T00:00:00.000Z",
  endDate: "2027-02-10T00:00:00.000Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.attendance.mockResolvedValue(null);
  mocks.profile.mockResolvedValue({
    lrn: "136130990001",
    sectionId: "section-1",
    section: { schoolYearId: "year-1" },
  });
  mocks.term.mockResolvedValue({
    startDate: new Date("2026-11-03T00:00:00Z"),
    endDate: new Date("2027-02-10T00:00:00Z"),
    schoolYearId: "year-1",
  });
  mocks.scheduleConfig.mockResolvedValue(null);
  mocks.noClassDays.mockResolvedValue([
    {
      date: new Date("2026-12-01T00:00:00Z"),
      scope: "whole_day",
      reason: "Typhoon signal no. 2",
    },
    {
      date: new Date("2026-12-03T00:00:00Z"),
      scope: "am",
      reason: "Inset",
    },
  ]);
  mocks.entries.mockResolvedValue([
    {
      id: "slot-1",
      day: 2,
      period: 0,
      status: "APPROVED",
      subjectId: "math",
      subject: { name: "Mathematics", code: "MATH7" },
      teacherName: { name: "Ms. Cruz" },
    },
  ]);
  mocks.section.mockResolvedValue({
    id: "section-1",
    name: "G7-A",
    gradeLevel: "G7",
  });
});

describe("learner schedule", () => {
  it("carries the term's no-class declarations and the active day shape", async () => {
    const schedule = await getLearnerSchedule("student-1", term);

    expect(schedule.sectionId).toBe("section-1");
    expect(schedule.sectionName).toBe("G7-A");
    expect(schedule.slots).toHaveLength(1);
    expect(schedule.slots[0]).toMatchObject({
      id: "slot-1",
      subjectName: "Mathematics",
      teacherName: "Ms. Cruz",
    });
    expect(schedule.config).toMatchObject({ startTime: "07:30", periodMins: 60 });
    // Sorted by date, whole-day and half-day scope preserved so the learner
    // schedule can render "No class" with the administrator's reason.
    expect(schedule.noClassDays).toEqual([
      { date: "2026-12-01", scope: "whole_day", reason: "Typhoon signal no. 2" },
      { date: "2026-12-03", scope: "am", reason: "Inset" },
    ]);
  });

  it("returns no declarations for a learner without a section", async () => {
    mocks.profile.mockResolvedValue(null);

    const schedule = await getLearnerSchedule("student-2", term);

    expect(schedule.sectionId).toBeNull();
    expect(schedule.noClassDays).toEqual([]);
  });
});
