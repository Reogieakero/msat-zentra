-- Adviser SF10 render sent to its banded registry desk for review, and the
-- vault of approved originals.
CREATE TYPE "Sf10SubmissionStatus" AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE "Sf10Submission" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "lrn" TEXT NOT NULL,
    "learnerName" TEXT,
    "gradeLevel" "GradeLevel",
    "desk" "Sf10Desk" NOT NULL,
    "sectionId" TEXT,
    "sectionName" TEXT,
    "termNumber" INTEGER,
    "schoolYearName" TEXT,
    "adviserId" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "extraction" JSONB,
    "status" "Sf10SubmissionStatus" NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Sf10Submission_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Sf10Submission_recordId_versionNumber_key" ON "Sf10Submission"("recordId", "versionNumber");
CREATE INDEX "Sf10Submission_desk_status_idx" ON "Sf10Submission"("desk", "status");
CREATE INDEX "Sf10Submission_adviserId_idx" ON "Sf10Submission"("adviserId");

ALTER TABLE "Sf10Submission" ADD CONSTRAINT "Sf10Submission_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Sf10Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Sf10Submission" ADD CONSTRAINT "Sf10Submission_adviserId_fkey" FOREIGN KEY ("adviserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Sf10Submission" ADD CONSTRAINT "Sf10Submission_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
