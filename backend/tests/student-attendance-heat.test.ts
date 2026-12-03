import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATABASE_URL ??= "postgresql://u:p@localhost:5432/db";
});

import {
  resolveAttendanceHeatState,
  type AttendanceHeatStateInput,
} from "../src/services/portal/learnerAttendance.service.js";
import { SCHEDULE_CONFIG_DEFAULTS } from "../src/modules/teacher/teacher.labels.js";

const config = SCHEDULE_CONFIG_DEFAULTS;
const todayKey = "2026-11-20";

function state(overrides: Partial<AttendanceHeatStateInput>) {
  return resolveAttendanceHeatState({
    dateKey: "2026-11-17",
    recorded: undefined,
    enrolledKey: null,
    periods: [0],
    cancellation: undefined,
    config,
    todayKey,
    ...overrides,
  });
}

describe("learner attendance heatmap", () => {
  it("lets a whole-day cancellation beat an auto-absent row", () => {
    expect(
      state({ recorded: ["absent"], cancellation: { scope: "whole_day" } }),
    ).toBe("no-class");
  });

  it("keeps the recorded status when no cancellation applies", () => {
    expect(state({ recorded: ["absent"] })).toBe("absent");
    expect(state({ recorded: ["present", "late"] })).toBe("late");
  });

  it("cancels a half-day only when every period that weekday is in that half", () => {
    // Default day shape: 0-based periods before 4 are AM, 4+ are PM.
    expect(state({ periods: [1], cancellation: { scope: "am" } })).toBe(
      "no-class",
    );
    expect(state({ periods: [5], cancellation: { scope: "am" } })).toBe(
      "missing",
    );
    expect(state({ periods: [1, 5], cancellation: { scope: "am" } })).toBe(
      "missing",
    );
    expect(
      state({
        periods: [1, 5],
        recorded: ["absent"],
        cancellation: { scope: "am" },
      }),
    ).toBe("absent");
    expect(state({ periods: [5], cancellation: { scope: "pm" } })).toBe(
      "no-class",
    );
    expect(
      state({
        periods: [5],
        recorded: ["absent"],
        cancellation: { scope: "pm" },
      }),
    ).toBe("no-class");
  });

  it("keeps a weekday the subject does not meet as none", () => {
    expect(state({ periods: [] })).toBe("none");
  });

  it("marks elapsed unmarked days missing and future days upcoming", () => {
    expect(state({ dateKey: "2026-11-19" })).toBe("missing");
    expect(state({ dateKey: "2026-11-21" })).toBe("upcoming");
  });

  it("keeps pre-enrolment days none unless a row already exists", () => {
    expect(state({ enrolledKey: "2026-11-18" })).toBe("none");
    expect(
      state({ enrolledKey: "2026-11-18", recorded: ["present"] }),
    ).toBe("present");
  });
});
