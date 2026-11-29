-- One OPEN SF10 record per (LRN, desk): a released record is archived and stays
-- in the vault as that school year's form, so the next school year may open a
-- new record for the same learner (seeded by carryForwardReleasedRecord).
-- Prisma cannot model a partial unique index, hence raw SQL here.

DROP INDEX IF EXISTS "Sf10Record_lrn_desk_key";

-- Released rows are the vault copies; make sure they are marked archived before
-- the partial unique index below is built.
UPDATE "Sf10Record"
   SET "archivedAt" = COALESCE("releasedAt", NOW())
 WHERE "status" = 'released' AND "archivedAt" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "Sf10Record_open_lrn_desk_key"
  ON "Sf10Record" ("lrn", "desk")
  WHERE "archivedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "Sf10Record_lrn_desk_idx"
  ON "Sf10Record" ("lrn", "desk");
