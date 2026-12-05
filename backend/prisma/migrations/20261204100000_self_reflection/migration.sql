-- Learner self-reflection entries. Reflections are learner-authored (not
-- released by the adviser), so a learner may add several per term. The
-- submission kind reuses the advisory-submission enum: link, uploaded file, or
-- physical hand-in. Rows are account-backed; roster-only learners never submit.
-- Kept idempotent because some databases are bootstrapped with `prisma db push`
-- before migrations are applied by hand.
CREATE TABLE IF NOT EXISTS "SelfReflection" (
  "id"             TEXT NOT NULL,
  "studentId"      TEXT NOT NULL,
  "termId"         TEXT NOT NULL,
  "sectionId"      TEXT,
  "submissionKind" "AdvisorySubmissionKind" NOT NULL DEFAULT 'link',
  "submissionUrl"  TEXT,
  "fileUrl"        TEXT,
  "fileName"       TEXT,
  "fileMimeType"   TEXT,
  "fileSize"       INTEGER,
  "remarks"        TEXT,
  "submittedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SelfReflection_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SelfReflection_studentId_termId_idx"
  ON "SelfReflection"("studentId", "termId");
CREATE INDEX IF NOT EXISTS "SelfReflection_termId_idx"
  ON "SelfReflection"("termId");
CREATE INDEX IF NOT EXISTS "SelfReflection_sectionId_idx"
  ON "SelfReflection"("sectionId");

ALTER TABLE "SelfReflection"
  DROP CONSTRAINT IF EXISTS "SelfReflection_studentId_fkey";
ALTER TABLE "SelfReflection"
  ADD CONSTRAINT "SelfReflection_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "StudentProfile"("userId")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SelfReflection"
  DROP CONSTRAINT IF EXISTS "SelfReflection_termId_fkey";
ALTER TABLE "SelfReflection"
  ADD CONSTRAINT "SelfReflection_termId_fkey"
  FOREIGN KEY ("termId") REFERENCES "Term"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
