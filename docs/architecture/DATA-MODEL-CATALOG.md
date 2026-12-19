# Zentra — Data Model Catalog

> **Source of truth:** `backend/prisma/schema.prisma` (PostgreSQL) and `backend/prisma/migrations/*`. High-level catalog of every model in the Zentra database.
> **Related:** see `ERD-DATA-DICTIONARY.md` for the column-level dictionary (types, nullability, keys, defaults, notes) and enum values.

> **Extracted:** 56 models, 36 enums. Database provider: `postgresql` via Prisma ORM.

## Conventions

| Term | Meaning |
|---|---|
| PK | Primary key (`@id` / `@id @default(...)`) |
| FK | Foreign key (`@relation(fields: [...], references: [...])`) |
| UK | Unique column (`@unique`) or composite unique (`@@unique`) |
| Relations | Number of foreign-key relations declared on the model |


## Table Index

| # | Model / Table | Columns | Primary key | Relations | Description |
|---|---|---|---|---|---|
| 1 | `User` | 17 | id | 0 FK | — |
| 2 | `LoginEvent` | 5 | id | 1 FK | A sign-in or sign-out event, used by the administrator overview's login-activity chart. |
| 3 | `EmailVerification` | 8 | id | 0 FK | Short-lived email codes. Teacher sign-up proves ownership of the email before the account row exists, so the code lives here rather than on `User` (which starts its life as "pending admin approval", a different state). Codes are stored as argon2 hashes, expire after 10 minutes, and are single-use. |
| 4 | `StudentProfile` | 15 | userId | 2 FK | — |
| 5 | `ParentProfile` | 3 | userId | 1 FK | — |
| 6 | `ParentStudentLink` | 6 | id | 2 FK | — |
| 7 | `StaffProfile` | 12 | userId | 1 FK | — |
| 8 | `SchoolYear` | 8 | id | 0 FK | — |
| 9 | `Term` | 5 | id | 1 FK | — |
| 10 | `Section` | 7 | id | 2 FK | — |
| 11 | `StudentRoster` | 18 | id | 3 FK | — |
| 12 | `TermRosterConfirmation` | 7 | id | 2 FK | — |
| 13 | `Subject` | 5 | id | 0 FK | — |
| 14 | `TeacherSubjectAssignment` | 5 | id | 4 FK | — |
| 15 | `ScheduleConfig` | 14 | id | 1 FK | — |
| 16 | `SectionTimetableEntry` | 13 | id | 6 FK | — |
| 17 | `TeacherName` | 5 | id | 1 FK | — |
| 18 | `TeacherTermGrant` | 7 | id | 3 FK | — |
| 19 | `AdviserArchivedStudent` | 5 | id | 1 FK | — |
| 20 | `GradeComponent` | 5 | id | 2 FK | — |
| 21 | `Assessment` | 9 | id | 2 FK | — |
| 22 | `StudentGrade` | 6 | id | 3 FK | — |
| 23 | `FinalGrade` | 15 | id | 4 FK | — |
| 24 | `GradeFlag` | 16 | id | 7 FK | — |
| 25 | `AttendanceRecord` | 12 | id | 6 FK | — |
| 26 | `NoClassDay` | 8 | id | 1 FK | — |
| 27 | `AttendanceRecordLegacy` | 10 | id | 0 FK | — |
| 28 | `AnecdotalRecord` | 21 | id | 6 FK | — |
| 29 | `AnecdotalFolder` | 4 | id | 1 FK | — |
| 30 | `AnecdotalRecordFollowup` | 5 | id | 2 FK | — |
| 31 | `Referral` | 21 | id | 5 FK | — |
| 32 | `CounselingSession` | 13 | id | 3 FK | — |
| 33 | `ClinicSessionAttachment` | 8 | id | 2 FK | — |
| 34 | `Intervention` | 13 | id | 4 FK | — |
| 35 | `HealthRecord` | 10 | id | 4 FK | — |
| 36 | `HomeVisitationRecord` | 12 | id | 4 FK | — |
| 37 | `AdmLearnerProfile` | 14 | id | 5 FK | — |
| 38 | `AdmParentMeeting` | 11 | id | 3 FK | — |
| 39 | `AdmMeetingInvitee` | 4 | id | 2 FK | — |
| 40 | `AdmMeetingAttachment` | 8 | id | 2 FK | — |
| 41 | `AdmModule` | 13 | id | 2 FK | — |
| 42 | `AdmDevice` | 8 | id | 2 FK | — |
| 43 | `AdmForm` | 9 | id | 2 FK | — |
| 44 | `AdvisoryModule` | 13 | id | 4 FK | — |
| 45 | `AdvisoryModuleSubmission` | 16 | id | 4 FK | — |
| 46 | `SelfReflection` | 14 | id | 2 FK | — |
| 47 | `Sf10Record` | 18 | id | 2 FK | — |
| 48 | `Sf10RecordVersion` | 7 | id | 2 FK | — |
| 49 | `Sf10Submission` | 20 | id | 3 FK | — |
| 50 | `AuditLog` | 9 | id | 1 FK | — |
| 51 | `RiskSnapshot` | 15 | id | 3 FK | — |
| 52 | `ReportSnapshot` | 7 | id | 1 FK | — |
| 53 | `AdviserSf10AccessRequest` | 19 | id | 3 FK | — |
| 54 | `Notification` | 9 | id | 1 FK | — |
| 55 | `DeviceToken` | 6 | id | 1 FK | FCM registration token for one signed-in device. A user may have several (phone + tablet); `token` is unique so a device that transfers accounts is re-pointed instead of duplicated. Push fanout prunes tokens FCM rejects. |
| 56 | `RefreshToken` | 5 | id | 1 FK | — |

---

## Appendix — SQL-only constraints defined in migrations (not expressible in Prisma schema)

### CHECK constraints

| Migration | Table | Constraint | Expression |
|---|---|---|---|
| `backend/prisma/migrations/20260911100000_attendance_roster_support/migration.sql` | `AttendanceRecord` | `AttendanceRecord_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911110000_anecdotal_roster_support/migration.sql` | `AnecdotalRecord` | `AnecdotalRecord_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911120000_referral_roster_support/migration.sql` | `Referral` | `Referral_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911130000_grades_roster_support/migration.sql` | `StudentGrade` | `StudentGrade_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911130000_grades_roster_support/migration.sql` | `FinalGrade` | `FinalGrade_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911140000_risk_roster_support/migration.sql` | `RiskSnapshot` | `RiskSnapshot_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260911140000_risk_roster_support/migration.sql` | `Intervention` | `Intervention_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260912030000_intervention_sessions_intake/migration.sql` | `CounselingSession` | `CounselingSession_referral_or_intervention_check` | `(("referralId" IS NOT NULL)::int + ("interventionId" IS NOT NULL)::int) = 1` |
| `backend/prisma/migrations/20260923020000_referral_meetings_no_account/migration.sql` | `AdmParentMeeting` | `AdmParentMeeting_owner_check` | `("admLearnerProfileId" IS NOT NULL)::int + ("referralId" IS NOT NULL)::int = 1` |
| `backend/prisma/migrations/20260926000000_attendance_subject_support/migration.sql` | `AttendanceRecord` | `AttendanceRecord_slot_check` | `"slot" >= 1` |
| `backend/prisma/migrations/20261029020000_advisory_modules/migration.sql` | `AdvisoryModuleSubmission` | `AdvisoryModuleSubmission_student_or_roster_check` | `(("studentId" IS NOT NULL)::int + ("rosterId" IS NOT NULL)::int) = 1` |

### Partial / conditional indexes

| Migration | Index | Table | Statement |
|---|---|---|---|
| `backend/prisma/migrations/20260927190000_attendance_legacy_partial_unique/migration.sql` | `AttendanceRecord_studentId_date_session_legacy_key` | `AttendanceRecord` | `CREATE UNIQUE INDEX IF NOT EXISTS "AttendanceRecord_studentId_date_session_legacy_key" ON "AttendanceRecord"("studentId", "date", "session") WHERE "subjectId" IS NULL;` |
| `backend/prisma/migrations/20260927190000_attendance_legacy_partial_unique/migration.sql` | `AttendanceRecord_rosterId_date_session_legacy_key` | `AttendanceRecord` | `CREATE UNIQUE INDEX IF NOT EXISTS "AttendanceRecord_rosterId_date_session_legacy_key" ON "AttendanceRecord"("rosterId", "date", "session") WHERE "subjectId" IS NULL;` |
| `backend/prisma/migrations/20261129120000_sf10_open_record_per_desk/migration.sql` | `Sf10Record_open_lrn_desk_key` | `Sf10Record` | `CREATE UNIQUE INDEX IF NOT EXISTS "Sf10Record_open_lrn_desk_key" ON "Sf10Record" ("lrn", "desk") WHERE "archivedAt" IS NULL;` |

