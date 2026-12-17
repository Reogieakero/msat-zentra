-- Optional subject a module belongs to. Kept idempotent because some
-- databases are bootstrapped with `prisma db push` before migrations are
-- applied by hand.
ALTER TABLE "AdvisoryModule"
  ADD COLUMN IF NOT EXISTS "subjectId" TEXT;

CREATE INDEX IF NOT EXISTS "AdvisoryModule_subjectId_idx"
  ON "AdvisoryModule"("subjectId");

ALTER TABLE "AdvisoryModule"
  DROP CONSTRAINT IF EXISTS "AdvisoryModule_subjectId_fkey";
ALTER TABLE "AdvisoryModule"
  ADD CONSTRAINT "AdvisoryModule_subjectId_fkey"
  FOREIGN KEY ("subjectId") REFERENCES "Subject"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
