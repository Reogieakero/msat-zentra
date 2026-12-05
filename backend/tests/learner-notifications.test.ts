import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  studentFindMany: vi.fn(),
  linkFindMany: vi.fn(),
  transaction: vi.fn(),
  notificationFindFirst: vi.fn(),
  notificationCreate: vi.fn(),
  push: vi.fn(),
  invalidateTags: vi.fn(),
}));

const tx = {
  $executeRawUnsafe: vi.fn(),
  notification: {
    findFirst: mocks.notificationFindFirst,
    create: mocks.notificationCreate,
  },
};

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    studentProfile: { findMany: mocks.studentFindMany },
    parentStudentLink: { findMany: mocks.linkFindMany },
    $transaction: mocks.transaction,
  },
}));
vi.mock("../src/lib/push.js", () => ({ sendPushToUser: mocks.push }));
vi.mock("../src/lib/cache.js", () => ({ invalidateTags: mocks.invalidateTags }));
vi.mock("../src/lib/pino.js", () => ({
  logger: { error: vi.fn(), debug: vi.fn(), warn: vi.fn() },
}));

import { deriveNotifType, notifyLearnerAudiences } from "../src/lib/notify.js";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.notificationFindFirst.mockResolvedValue(null);
  mocks.notificationCreate.mockResolvedValue({ id: "notification-1" });
  mocks.transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
});

describe("learner audience fanout", () => {
  it("notifies the learner and every approved active guardian", async () => {
    mocks.studentFindMany.mockResolvedValue([
      {
        userId: "student-1",
        user: { fullName: "Maria Santos", status: "active" },
      },
    ]);
    mocks.linkFindMany.mockResolvedValue([
      { studentId: "student-1", parentId: "parent-1" },
      { studentId: "student-1", parentId: "parent-2" },
    ]);

    await notifyLearnerAudiences([
      {
        studentId: "student-1",
        sourceTable: "final_grades",
        action: "learner_lock",
        studentMessage: () => "Your grade was finalized.",
        guardianMessage: (name) => `${name}'s grade was finalized.`,
      },
    ]);

    expect(mocks.studentFindMany).toHaveBeenCalledWith({
      where: { userId: { in: ["student-1"] } },
      select: {
        userId: true,
        user: { select: { fullName: true, status: true } },
      },
    });
    expect(mocks.linkFindMany).toHaveBeenCalledWith({
      where: {
        studentId: { in: ["student-1"] },
        approvedBy: { not: null },
        parent: { user: { status: "active", role: "parent" } },
      },
      select: { studentId: true, parentId: true },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledTimes(3);
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "student-1",
        type: "learner_grade_locked",
        sourceTable: "final_grades",
        sourceId: "student-1",
        message: "Your grade was finalized.",
      }),
      select: { id: true },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "parent-1",
        type: "learner_grade_locked",
        sourceId: "student-1",
        message: "Maria Santos's grade was finalized.",
      }),
      select: { id: true },
    });
    expect(mocks.notificationCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: "parent-2",
        message: "Maria Santos's grade was finalized.",
      }),
      select: { id: true },
    });
    expect(mocks.push).toHaveBeenCalledTimes(3);
  });

  it("skips roster-only learners with no student profile", async () => {
    mocks.studentFindMany.mockResolvedValue([]);
    mocks.linkFindMany.mockResolvedValue([]);

    await notifyLearnerAudiences([
      {
        studentId: "roster-only",
        sourceTable: "interventions",
        action: "learner_open",
        studentMessage: () => "Your follow-up was opened.",
        guardianMessage: (name) => `${name}'s follow-up was opened.`,
      },
    ]);

    expect(mocks.notificationCreate).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("maps every learner-facing action to its portal type", () => {
    expect(deriveNotifType("final_grades", "learner_lock")).toBe("learner_grade_locked");
    expect(deriveNotifType("adm_learner_profiles", "learner_open")).toBe("learner_adm_opened");
    expect(deriveNotifType("adm_learner_profiles", "learner_update")).toBe("learner_adm_update");
    expect(deriveNotifType("adm_parent_meetings", "learner_update")).toBe("learner_adm_meeting");
    expect(deriveNotifType("adm_devices", "learner_update")).toBe("learner_adm_device");
    expect(deriveNotifType("interventions", "learner_open")).toBe("learner_intervention_opened");
    expect(deriveNotifType("interventions", "learner_session")).toBe("learner_intervention_session");
    expect(deriveNotifType("interventions", "learner_outcome")).toBe("learner_intervention_outcome");
  });
});
