-- One timetable for the whole school year.
--
-- When `scheduleSharedAcrossTerms` is true, Term 1 of the school year is the
-- template: every slot write is mirrored into the other terms, so teachers see
-- the same classes in Term 1, 2 and 3. Turning it on copies Term 1 over the
-- other terms; turning it off leaves the grids as they are and each term is
-- editable on its own again.
ALTER TABLE "SchoolYear"
  ADD COLUMN "scheduleSharedAcrossTerms" BOOLEAN NOT NULL DEFAULT false;
