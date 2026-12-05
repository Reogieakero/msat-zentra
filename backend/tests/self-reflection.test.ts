import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  studentFindUnique: vi.fn(),
  reflectionFindMany: vi.fn(),
  reflectionCreate: vi.fn(),
  sectionFindUnique: vi.fn(),
  learnerSectionForTerm: vi.fn(),
  adviserSections: vi.fn(),
  sectionLearners: vi.fn(),
  audit: vi.fn(),
  notify: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("../src/lib/prisma.js", () => ({
  prisma: {
    studentProfile: { findUnique: mocks.studentFindUnique },
    selfReflection: {
      findMany: mocks.reflectionFindMany,
      create: mocks.reflectionCreate,
    },
    section: { findUnique: mocks.sectionFindUnique },
  },
}));
vi.mock("../src/lib/audit.js", () => ({ writeAudit: mocks.audit }));
vi.mock("../src/lib/notify.js", () => ({ fanoutNotification: mocks.notify }));
vi.mock("../src/lib/portalAccess.js", () => ({
  learnerSectionForTerm: mocks.learnerSectionForTerm,
}));
vi.mock("../src/lib/storage.js", () => ({
  uploadFile: mocks.upload,
  selfReflectionObjectPath: (studentId: string, name: string) =>
    `reflections/${studentId}/${name}`,
}));
vi.mock("../src/modules/teacher/advisory.repository.js", () => ({
  adviserSectionsOr404: mocks.adviserSections,
}));
vi.mock("../src/services/advisory/modules.service.js", () => ({
  sectionLearners: mocks.sectionLearners,
}));

import {
  listStudentSelfReflections,
  submitStudentSelfReflectionLink,
  submitStudentSelfReflectionPhysical,
  uploadStudentSelfReflection,
  type SelfReflectionCtx,
} from "../src/services/student/selfReflections.service.js";
import { listAdviserSelfReflections } from "../src/services/advisory/selfReflections.service.js";

const STUDENT = {
  userId: "student-1",
  lrn: "123456789012",
  user: { fullName: "Juan Dela Cruz" },
};

const ctx: SelfReflectionCtx = {
  userId: "student-1",
  termId: "term-1",
  schoolYearId: "sy-1",
  activeTermId: "term-1",
};

const learner = {
  key: "student-1",
  studentId: "student-1",
  rosterId: null,
  name: "Maria Santos",
  lrn: "111111111111",
  mascot: null,
};

const rosterOnly = {
  key: "roster:1",
  studentId: null,
  rosterId: "roster-1",
  name: "Pedro Reyes",
  lrn: "222222222222",
  mascot: null,
};

const reflection = {
  id: "reflection-1",
  studentId: "student-1",
  termId: "term-1",
  sectionId: "sec-1",
  submissionKind: "link" as const,
  submissionUrl: "https://docs.example/reflection",
  fileUrl: null,
  fileName: null,
  fileMimeType: null,
  fileSize: null,
  remarks: "Week 1",
  submittedAt: new Date("2026-12-01T02:00:00Z"),
  createdAt: new Date("2026-12-01T02:00:00Z"),
  updatedAt: new Date("2026-12-01T02:00:00Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.studentFindUnique.mockResolvedValue(STUDENT);
  mocks.reflectionFindMany.mockResolvedValue([]);
  mocks.learnerSectionForTerm.mockResolvedValue("sec-1");
  mocks.sectionFindUnique.mockResolvedValue({
    name: "G7-A",
    adviserId: "adviser-1",
  });
  mocks.reflectionCreate.mockImplementation(async ({ data }) => ({
    id: "reflection-1",
    ...data,
  }));
  mocks.upload.mockResolvedValue("https://cdn.example/reflection.pdf");
});

describe("student self-reflection", () => {
  it("lists only the learner's entries for the viewed term", async () => {
    mocks.reflectionFindMany.mockResolvedValue([reflection]);

    const res = await listStudentSelfReflections(ctx);

    expect(res.canSubmit).toBe(true);
    expect(res.reflections).toHaveLength(1);
    expect(res.reflections[0]).toMatchObject({
      id: "reflection-1",
      submissionKind: "link",
      submissionUrl: "https://docs.example/reflection",
    });
    expect(mocks.reflectionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { studentId: "student-1", termId: "term-1" },
      }),
    );
  });

  it("marks a historical term read-only", async () => {
    const res = await listStudentSelfReflections({
      ...ctx,
      termId: "term-old",
      activeTermId: "term-1",
    });
    expect(res.canSubmit).toBe(false);
  });

  it("records a link entry, audits it, and notifies the adviser", async () => {
    const id = await submitStudentSelfReflectionLink(ctx, {
      submissionUrl: "https://docs.example/reflection",
      remarks: "Week 1",
    });

    expect(id).toBe("reflection-1");
    const created = mocks.reflectionCreate.mock.calls[0]?.[0].data;
    expect(created).toMatchObject({
      studentId: "student-1",
      termId: "term-1",
      sectionId: "sec-1",
      submissionKind: "link",
      submissionUrl: "https://docs.example/reflection",
      remarks: "Week 1",
    });
    expect(mocks.audit).toHaveBeenCalled();
    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "adviser-1",
        sourceTable: "self_reflections",
        action: "submit",
      }),
    );
  });

  it("records an in-person entry without a link or file", async () => {
    await submitStudentSelfReflectionPhysical(ctx, { remarks: "Handed in" });
    const created = mocks.reflectionCreate.mock.calls[0]?.[0].data;
    expect(created).toMatchObject({
      submissionKind: "physical",
      submissionUrl: null,
      fileUrl: null,
      remarks: "Handed in",
    });
  });

  it("rejects writes for a term that is no longer running", async () => {
    await expect(
      submitStudentSelfReflectionLink(
        { ...ctx, activeTermId: "term-2" },
        { submissionUrl: "https://docs.example/reflection" },
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(mocks.reflectionCreate).not.toHaveBeenCalled();
  });

  it("uploads an accepted file after the term check", async () => {
    const id = await uploadStudentSelfReflection(
      ctx,
      { kind: "file", remarks: null },
      {
        buffer: Buffer.from("reflection"),
        originalname: "reflection.pdf",
        mimetype: "application/pdf",
        size: 10,
      },
    );

    expect(id).toBe("reflection-1");
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.any(Buffer),
      "reflections/student-1/reflection.pdf",
      "application/pdf",
    );
    expect(mocks.reflectionCreate.mock.calls[0]?.[0].data).toMatchObject({
      submissionKind: "file",
      fileUrl: "https://cdn.example/reflection.pdf",
      fileName: "reflection.pdf",
    });
  });

  it("rejects an unsupported attachment before uploading", async () => {
    await expect(
      uploadStudentSelfReflection(
        ctx,
        { kind: "file", remarks: null },
        {
          buffer: Buffer.from("x"),
          originalname: "reflection.exe",
          mimetype: "application/x-msdownload",
          size: 1,
        },
      ),
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.upload).not.toHaveBeenCalled();
  });
});

describe("adviser self-reflection board", () => {
  const adviserCtx = {
    userId: "adviser-1",
    role: "adviser" as const,
    termId: "term-1",
    schoolYearId: "sy-1",
  };

  beforeEach(() => {
    mocks.adviserSections.mockResolvedValue([
      { id: "sec-1", name: "G7-A", gradeLevel: "G7" },
    ]);
    mocks.sectionLearners.mockResolvedValue([learner, rosterOnly]);
    mocks.reflectionFindMany.mockResolvedValue([reflection]);
  });

  it("lists every advisee with submitted and unsubmitted counts", async () => {
    const res = await listAdviserSelfReflections(adviserCtx, {
      page: 1,
      pageSize: 15,
    });

    expect(res.section).toMatchObject({ id: "sec-1", name: "G7-A" });
    expect(res.counts).toEqual({
      learners: 2,
      submitted: 1,
      unsubmitted: 1,
    });
    expect(res.data).toHaveLength(2);
    const maria = res.data.find((row) => row.name === "Maria Santos");
    expect(maria).toMatchObject({
      submitted: true,
      count: 1,
      hasAccount: true,
    });
    expect(maria?.reflections).toHaveLength(1);
    const pedro = res.data.find((row) => row.name === "Pedro Reyes");
    expect(pedro).toMatchObject({
      submitted: false,
      count: 0,
      hasAccount: false,
    });
  });

  it("filters to unsubmitted advisees", async () => {
    const res = await listAdviserSelfReflections(adviserCtx, {
      page: 1,
      pageSize: 15,
      status: "unsubmitted",
    });
    expect(res.data).toHaveLength(1);
    expect(res.data[0]?.name).toBe("Pedro Reyes");
  });

  it("rejects a section outside the adviser's advisory", async () => {
    await expect(
      listAdviserSelfReflections(adviserCtx, {
        page: 1,
        pageSize: 15,
        sectionId: "sec-other",
      }),
    ).rejects.toMatchObject({ status: 404 });
  });
});
