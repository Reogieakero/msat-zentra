-- School-issued learner link codes on the per-year roster row.
-- Additive only: existing rows keep NULL until minted or backfilled.
-- Written idempotently (IF NOT EXISTS) because it is applied by hand in the
-- Supabase SQL editor, where a partial earlier run must be re-runnable.
ALTER TABLE "StudentRoster" ADD COLUMN IF NOT EXISTS "linkCode" TEXT;
ALTER TABLE "StudentRoster" ADD COLUMN IF NOT EXISTS "linkCodeIssuedAt" TIMESTAMP(3);
ALTER TABLE "StudentRoster" ADD COLUMN IF NOT EXISTS "linkCodeRevokedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "StudentRoster_linkCode_key" ON "StudentRoster"("linkCode");
