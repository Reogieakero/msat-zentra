# Zentra — ERD Data Dictionary

> **Source of truth:** `backend/prisma/schema.prisma` (PostgreSQL). Every table, column, constraint, and enum below is extracted directly from the schema definition — nothing is inferred or guessed.
> **Extracted:** 56 models, 36 enums. Database provider: `postgresql` via Prisma ORM.

## Conventions

| Term | Meaning |
|---|---|
| PK | Primary key (`@id` / `@id @default(...)`) |
| FK | Foreign key (`@relation(fields: [...], references: [...])`) |
| UK | Unique column (`@unique`) or composite unique (`@@unique`) |
| Not null / Nullable | Prisma `?` marks a nullable column |
| DB type | Default Prisma PostgreSQL mapping of the Prisma scalar (`String`→`text`, `Int`→`integer`, `Float`→`double precision`, `Boolean`→`boolean`, `DateTime`→`timestamp(3)`, `Json`→`jsonb`; enum columns use the enum name; `[]` → array of that type) |
| Default | Raw `@default(...)` expression from the schema |

Notes on the schema:

- The schema header comment still says "30 tables"; the actual schema contains **56 models**.
- `StudentGrade`, `FinalGrade`, `AttendanceRecord`, `AnecdotalRecord`, `Referral`, `Intervention`, `RiskSnapshot`, `AdvisoryModuleSubmission` use the **dual-identity pattern**: an optional `studentId` and an optional `rosterId` (exactly one set, enforced by database CHECK constraints added in migrations, not expressible in the Prisma schema). `AdviserArchivedStudent` stores either `studentId` or `rosterId` as plain columns with no `@relation`.
- `Sf10Record` stores `lrn` as a plain string business key (no FK to `StudentProfile`/`StudentRoster`); open-record uniqueness is a partial SQL index on `(lrn, desk) WHERE "archivedAt" IS NULL`.
- Some tables carry SQL-only constraints / partial indexes introduced in `backend/prisma/migrations/*` that Prisma does not model — see the appendix generated from the migration files.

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

## Models

### `User`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `email` | `String` | `text` | No | UK | — | — |
| `passwordHash` | `String` | `text` | No | — | — | — |
| `role` | `Role` | `Role` | No | — | — | — |
| `fullName` | `String` | `text` | No | — | — | — |
| `contactNumber` | `String` | `text` | Yes | — | — | — |
| `lrn` | `String` | `text` | Yes | — | — | claimed LRN at sign-up; verified against StudentRoster at approval |
| `status` | `UserStatus` | `UserStatus` | No | — | `pending` | — |
| `approvedBy` | `String` | `text` | Yes | — | — | — |
| `approvedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `lastActiveAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `lastIp` | `String` | `text` | Yes | — | — | — |
| `lastCity` | `String` | `text` | Yes | — | — | — |
| `lastCountry` | `String` | `text` | Yes | — | — | — |
| `lastLat` | `Float` | `double precision` | Yes | — | — | — |
| `lastLng` | `Float` | `double precision` | Yes | — | — | — |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([role, status])` | 320 |
| `@@index([lastActiveAt])` | 322 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `LoginEvent` | `userId` | `user` | — |
| `StudentProfile` | `userId` | `user` | — |
| `ParentProfile` | `userId` | `user` | — |
| `StaffProfile` | `userId` | `user` | — |
| `Section` | `adviserId` | `adviser` | `AdviserSection` |
| `TermRosterConfirmation` | `userId` | `user` | — |
| `TeacherSubjectAssignment` | `teacherId` | `teacher` | — |
| `SectionTimetableEntry` | `submittedBy` | `submitter` | `TimetableSubmitted` |
| `SectionTimetableEntry` | `reviewedBy` | `reviewer` | `TimetableReviewed` |
| `TeacherName` | `userId` | `user` | — |
| `TeacherTermGrant` | `userId` | `user` | — |
| `AdviserArchivedStudent` | `teacherId` | `teacher` | — |
| `GradeFlag` | `raisedBy` | `raisedByUser` | `FlagRaisedBy` |
| `GradeFlag` | `ownerId` | `owner` | `FlagOwner` |
| `GradeFlag` | `resolvedBy` | `resolvedByUser` | `FlagResolvedBy` |
| `AnecdotalRecord` | `observerId` | `observer` | `ObserverAnecdotals` |
| `AnecdotalFolder` | `ownerId` | `owner` | `FolderOwner` |
| `AnecdotalRecordFollowup` | `followupBy` | `followupUser` | — |
| `Referral` | `referredBy` | `referredByUser` | `ReferredBy` |
| `CounselingSession` | `createdBy` | `creator` | `SessionCreator` |
| `ClinicSessionAttachment` | `uploadedBy` | `uploader` | `SessionAttachmentUploader` |
| `Intervention` | `assignedTo` | `assignee` | `InterventionAssignee` |
| `HealthRecord` | `recordedBy` | `recorder` | — |
| `HomeVisitationRecord` | `certificationBy` | `certifier` | — |
| `AdmLearnerProfile` | `preparedBy` | `preparedByUser` | `AdmPreparedBy` |
| `AdmLearnerProfile` | `approvedBy` | `approvedByUser` | `AdmApprovedBy` |
| `AdmParentMeeting` | `recordedBy` | `recorder` | — |
| `AdmMeetingInvitee` | `userId` | `user` | — |
| `AdmMeetingAttachment` | `uploadedBy` | `uploader` | — |
| `AdmModule` | `recordedBy` | `recorder` | — |
| `AdmDevice` | `issuedBy` | `issuer` | `DeviceIssuedBy` |
| `AdmForm` | `uploadedBy` | `uploader` | — |
| `AdvisoryModule` | `createdBy` | `creator` | `AdvisoryModuleCreator` |
| `AdvisoryModuleSubmission` | `recordedBy` | `recorder` | `AdvisoryModuleRecorder` |
| `Sf10Record` | `verifiedBy` | `verifiedByUser` | `Sf10VerifiedBy` |
| `Sf10Record` | `validatedBy` | `validatedByUser` | `Sf10ValidatedBy` |
| `Sf10RecordVersion` | `changedBy` | `changer` | — |
| `Sf10Submission` | `adviserId` | `adviser` | `Sf10SubmissionAdviser` |
| `Sf10Submission` | `reviewedBy` | `reviewer` | `Sf10SubmissionReviewer` |
| `AuditLog` | `userId` | `user` | — |
| `AdviserSf10AccessRequest` | `adviserId` | `adviser` | `Sf10AccessAdviser` |
| `AdviserSf10AccessRequest` | `decidedBy` | `decidedByUser` | `Sf10AccessDecidedBy` |
| `Notification` | `userId` | `user` | — |
| `DeviceToken` | `userId` | `user` | — |
| `RefreshToken` | `userId` | `user` | — |

---

### `LoginEvent`

A sign-in or sign-out event, used by the administrator overview's login-activity chart.

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `ip` | `String` | `text` | Yes | — | — | — |
| `kind` | `LoginEventKind` | `LoginEventKind` | No | — | `login` | — |
| `occurredAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([occurredAt])` | 341 |
| `@@index([userId, occurredAt])` | 342 |
| `@@index([kind, occurredAt])` | 343 |

---

### `EmailVerification`

Short-lived email codes. Teacher sign-up proves ownership of the email before the account row exists, so the code lives here rather than on `User` (which starts its life as "pending admin approval", a different state). Codes are stored as argon2 hashes, expire after 10 minutes, and are single-use.

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `email` | `String` | `text` | No | — | — | — |
| `purpose` | `String` | `text` | No | — | — | "teacher_signup" today; kept as text so other flows can reuse the table. |
| `codeHash` | `String` | `text` | No | — | — | — |
| `attempts` | `Int` | `integer` | No | — | `0` | — |
| `expiresAt` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `consumedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([email, purpose, createdAt])` | 361 |
| `@@index([expiresAt])` | 362 |

---

### `StudentProfile`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `userId` | `String` | `text` | No | PK; FK → User.id | — | — |
| `lrn` | `String` | `text` | No | UK | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | No | — | — | — |
| `sectionId` | `String` | `text` | Yes | FK → Section.id | — | — |
| `birthdate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `gender` | `String` | `text` | Yes | — | — | — |
| `address` | `String` | `text` | Yes | — | — | — |
| `photoUrl` | `String` | `text` | Yes | — | — | — |
| `mascot` | `String` | `text` | Yes | — | — | — |
| `riskCount` | `Int` | `integer` | No | — | `0` | — |
| `riskLevel` | `RiskLevel` | `RiskLevel` | No | — | `Low` | — |
| `academicFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `attendanceFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `behavioralFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |
| `sectionId` | `Section` . `id` | `section` | — | not specified (Prisma default) |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `ParentStudentLink` | `studentId` | `student` | `PSL_student` |
| `StudentGrade` | `studentId` | `student` | — |
| `FinalGrade` | `studentId` | `student` | — |
| `GradeFlag` | `studentId` | `student` | — |
| `AttendanceRecord` | `studentId` | `student` | — |
| `AnecdotalRecord` | `studentId` | `student` | — |
| `Referral` | `studentId` | `student` | `StudentReferrals` |
| `Intervention` | `studentId` | `student` | — |
| `HealthRecord` | `studentId` | `student` | — |
| `HomeVisitationRecord` | `studentId` | `student` | — |
| `AdmLearnerProfile` | `studentId` | `student` | — |
| `AdvisoryModuleSubmission` | `studentId` | `student` | — |
| `SelfReflection` | `studentId` | `student` | — |
| `RiskSnapshot` | `studentId` | `student` | — |

---

### `ParentProfile`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `userId` | `String` | `text` | No | PK; FK → User.id | — | — |
| `address` | `String` | `text` | Yes | — | — | — |
| `occupation` | `String` | `text` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `ParentStudentLink` | `parentId` | `parent` | `PSL_parent` |

---

### `ParentStudentLink`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `parentId` | `String` | `text` | No | FK → ParentProfile.userId | — | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `relationship` | `String` | `text` | No | — | — | — |
| `approvedBy` | `String` | `text` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `parentId` | `ParentProfile` . `userId` | `parent` | `PSL_parent` | Cascade |
| `studentId` | `StudentProfile` . `userId` | `student` | `PSL_student` | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([parentId, studentId])` | 417 |

---

### `StaffProfile`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `userId` | `String` | `text` | No | PK; FK → User.id | — | — |
| `employeeId` | `String` | `text` | No | UK | — | — |
| `department` | `String` | `text` | Yes | — | — | — |
| `isAdviser` | `Boolean` | `boolean` | No | — | `false` | — |
| `handledGradeLevels` | `GradeLevel[]` | `GradeLevel[]` | Array | — | — | — |
| `signatureImageUrl` | `String` | `text` | Yes | — | — | — |
| `photoUrl` | `String` | `text` | Yes | — | — | — |
| `mascot` | `String` | `text` | Yes | — | — | — |
| `primaryColor` | `String` | `text` | Yes | — | — | — |
| `secondaryColor` | `String` | `text` | Yes | — | — | — |
| `shareStudentData` | `Boolean` | `boolean` | No | — | `false` | — |
| `shareUpdatedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

---

### `SchoolYear`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `name` | `String` | `text` | No | — | — | — |
| `startDate` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `endDate` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `isActive` | `Boolean` | `boolean` | No | — | `false` | — |
| `createdBy` | `String` | `text` | No | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `scheduleSharedAcrossTerms` | `Boolean` | `boolean` | No | — | `false` | — |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([isActive])` | 467 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `Term` | `schoolYearId` | `schoolYear` | — |
| `Section` | `schoolYearId` | `schoolYear` | — |
| `StudentRoster` | `schoolYearId` | `schoolYear` | — |
| `ScheduleConfig` | `schoolYearId` | `schoolYear` | — |
| `NoClassDay` | `schoolYearId` | `schoolYear` | — |

---

### `Term`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `schoolYearId` | `String` | `text` | No | FK → SchoolYear.id | — | — |
| `termNumber` | `Int` | `integer` | No | — | — | 1,2,3 |
| `startDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `endDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `schoolYearId` | `SchoolYear` . `id` | `schoolYear` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([schoolYearId, termNumber])` | 496 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `StudentRoster` | `enlistedTermId` | `enlistedTerm` | `RosterEnlistTerm` |
| `TermRosterConfirmation` | `termId` | `term` | — |
| `TeacherSubjectAssignment` | `termId` | `term` | — |
| `SectionTimetableEntry` | `termId` | `term` | — |
| `TeacherTermGrant` | `termId` | `term` | — |
| `GradeComponent` | `termId` | `term` | — |
| `FinalGrade` | `termId` | `term` | — |
| `GradeFlag` | `termId` | `term` | — |
| `AttendanceRecord` | `termId` | `term` | — |
| `AnecdotalRecord` | `termId` | `term` | — |
| `Referral` | `termId` | `term` | — |
| `Intervention` | `termId` | `term` | — |
| `HealthRecord` | `termId` | `term` | — |
| `HomeVisitationRecord` | `termId` | `term` | — |
| `AdmLearnerProfile` | `termId` | `term` | — |
| `AdvisoryModule` | `termId` | `term` | — |
| `SelfReflection` | `termId` | `term` | — |
| `RiskSnapshot` | `termId` | `term` | — |
| `ReportSnapshot` | `termId` | `term` | — |

---

### `Section`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `name` | `String` | `text` | No | — | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | No | — | — | — |
| `schoolYearId` | `String` | `text` | No | FK → SchoolYear.id | — | — |
| `adviserId` | `String` | `text` | Yes | FK → User.id | — | — |
| `adviserLabel` | `String` | `text` | Yes | — | — | — |
| `adviserCode` | `String` | `text` | Yes | UK | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `schoolYearId` | `SchoolYear` . `id` | `schoolYear` | — | Cascade |
| `adviserId` | `User` . `id` | `adviser` | `AdviserSection` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([schoolYearId])` | 526 |
| `@@index([gradeLevel])` | 527 |
| `@@index([adviserId])` | 528 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `StudentProfile` | `sectionId` | `section` | — |
| `StudentRoster` | `sectionId` | `section` | — |
| `TeacherSubjectAssignment` | `sectionId` | `section` | — |
| `SectionTimetableEntry` | `sectionId` | `section` | — |
| `Assessment` | `sectionId` | `section` | — |
| `GradeFlag` | `sectionId` | `section` | — |
| `AttendanceRecord` | `sectionId` | `section` | — |
| `AnecdotalRecord` | `sectionId` | `section` | — |
| `AdvisoryModule` | `sectionId` | `section` | — |
| `AdviserSf10AccessRequest` | `sectionId` | `section` | — |

---

### `StudentRoster`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `lrn` | `String` | `text` | No | — | — | — |
| `fullName` | `String` | `text` | No | — | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | No | — | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `schoolYearId` | `String` | `text` | No | FK → SchoolYear.id | — | — |
| `mascot` | `String` | `text` | Yes | — | — | — |
| `learnerType` | `LearnerType` | `LearnerType` | No | — | `regular` | — |
| `riskCount` | `Int` | `integer` | No | — | `0` | — |
| `riskLevel` | `RiskLevel` | `RiskLevel` | No | — | `Low` | — |
| `academicFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `attendanceFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `behavioralFlag` | `Boolean` | `boolean` | No | — | `false` | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `enlistedTermId` | `String` | `text` | Yes | FK → Term.id | — | — |
| `linkCode` | `String` | `text` | Yes | UK | — | — |
| `linkCodeIssuedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `linkCodeRevokedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `sectionId` | `Section` . `id` | `section` | — | Cascade |
| `enlistedTermId` | `Term` . `id` | `enlistedTerm` | `RosterEnlistTerm` | not specified (Prisma default) |
| `schoolYearId` | `SchoolYear` . `id` | `schoolYear` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([lrn, schoolYearId])` | 580 |
| `@@index([gradeLevel])` | 581 |
| `@@index([sectionId])` | 582 |
| `@@index([schoolYearId])` | 583 |
| `@@index([schoolYearId, riskLevel])` | 584 |
| `@@index([enlistedTermId])` | 585 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `StudentGrade` | `rosterId` | `roster` | — |
| `FinalGrade` | `rosterId` | `roster` | — |
| `AttendanceRecord` | `rosterId` | `roster` | — |
| `AnecdotalRecord` | `rosterId` | `roster` | — |
| `Referral` | `rosterId` | `roster` | — |
| `Intervention` | `rosterId` | `roster` | — |
| `AdvisoryModuleSubmission` | `rosterId` | `roster` | — |
| `RiskSnapshot` | `rosterId` | `roster` | — |

---

### `TermRosterConfirmation`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `kind` | `String` | `text` | No | — | — | "roster" \| "classes" |
| `rosterFingerprint` | `String` | `text` | No | — | — | — |
| `sameAsPrevious` | `Boolean` | `boolean` | No | — | `true` | — |
| `acknowledgedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([userId, termId, kind])` | 603 |
| `@@index([termId])` | 604 |

---

### `Subject`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `name` | `String` | `text` | No | — | — | — |
| `code` | `String` | `text` | No | — | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | No | — | — | — |
| `category` | `SubjectCategory` | `SubjectCategory` | No | — | `CORE` | — |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([code, gradeLevel])` | 629 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `TeacherSubjectAssignment` | `subjectId` | `subject` | — |
| `SectionTimetableEntry` | `subjectId` | `subject` | — |
| `GradeComponent` | `subjectId` | `subject` | — |
| `FinalGrade` | `subjectId` | `subject` | — |
| `GradeFlag` | `subjectId` | `subject` | — |
| `AttendanceRecord` | `subjectId` | `subject` | — |
| `AdvisoryModule` | `subjectId` | `subject` | — |

---

### `TeacherSubjectAssignment`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `teacherId` | `String` | `text` | No | FK → User.id | — | — |
| `subjectId` | `String` | `text` | No | FK → Subject.id | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `teacherId` | `User` . `id` | `teacher` | — | not specified (Prisma default) |
| `subjectId` | `Subject` . `id` | `subject` | — | not specified (Prisma default) |
| `sectionId` | `Section` . `id` | `section` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([teacherId, subjectId, sectionId, termId])` | 643 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AttendanceRecord` | `assignmentId` | `assignment` | — |

---

### `ScheduleConfig`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `schoolYearId` | `String` | `text` | No | FK → SchoolYear.id | — | — |
| `name` | `String` | `text` | No | — | `"Default"` | — |
| `isActive` | `Boolean` | `boolean` | No | — | `false` | — |
| `startTime` | `String` | `text` | No | — | `"07:30"` | — |
| `periodMins` | `Int` | `integer` | No | — | `60` | — |
| `lunchAfter` | `Int` | `integer` | No | — | `4` | — |
| `lunchMins` | `Int` | `integer` | No | — | `90` | — |
| `recessAmOn` | `Boolean` | `boolean` | No | — | `false` | — |
| `recessAmAfter` | `Int` | `integer` | No | — | `2` | — |
| `recessAmMins` | `Int` | `integer` | No | — | `15` | — |
| `recessPmOn` | `Boolean` | `boolean` | No | — | `false` | — |
| `recessPmAfter` | `Int` | `integer` | No | — | `6` | — |
| `recessPmMins` | `Int` | `integer` | No | — | `15` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `schoolYearId` | `SchoolYear` . `id` | `schoolYear` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([schoolYearId, name])` | 676 |
| `@@index([schoolYearId])` | 677 |

---

### `SectionTimetableEntry`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `subjectId` | `String` | `text` | No | FK → Subject.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `day` | `Int` | `integer` | No | — | — | — |
| `period` | `Int` | `integer` | No | — | — | — |
| `teacherNameId` | `String` | `text` | Yes | FK → TeacherName.id | — | — |
| `status` | `TimetableStatus` | `TimetableStatus` | No | — | `DRAFT` | — |
| `submittedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `submittedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `reviewedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `reviewedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `reviewNote` | `String` | `text` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `sectionId` | `Section` . `id` | `section` | — | Cascade |
| `subjectId` | `Subject` . `id` | `subject` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |
| `teacherNameId` | `TeacherName` . `id` | `teacherName` | — | Cascade |
| `submittedBy` | `User` . `id` | `submitter` | `TimetableSubmitted` | SetNull |
| `reviewedBy` | `User` . `id` | `reviewer` | `TimetableReviewed` | SetNull |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([sectionId, termId, day, period])` | 705 |
| `@@index([sectionId, termId])` | 706 |

---

### `TeacherName`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `name` | `String` | `text` | No | UK | — | — |
| `code` | `String` | `text` | Yes | UK | — | — |
| `userId` | `String` | `text` | Yes | UK; FK → User.id | — | — |
| `attendanceVerifiedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | SetNull |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `SectionTimetableEntry` | `teacherNameId` | `teacherName` | — |
| `TeacherTermGrant` | `teacherNameId` | `teacherName` | — |

---

### `TeacherTermGrant`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `via` | `String` | `text` | No | — | — | — |
| `teacherNameId` | `String` | `text` | Yes | FK → TeacherName.id | — | — |
| `attendanceVerifiedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |
| `teacherNameId` | `TeacherName` . `id` | `teacherName` | — | SetNull |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([userId, termId])` | 751 |
| `@@index([termId])` | 752 |

---

### `AdviserArchivedStudent`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `teacherId` | `String` | `text` | No | FK → User.id | — | — |
| `studentId` | `String` | `text` | Yes | — | — | — |
| `rosterId` | `String` | `text` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `teacherId` | `User` . `id` | `teacher` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([teacherId, studentId])` | 768 |
| `@@unique([teacherId, rosterId])` | 769 |
| `@@index([teacherId])` | 770 |

---

### `GradeComponent`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `subjectId` | `String` | `text` | No | FK → Subject.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `componentType` | `ComponentType` | `ComponentType` | No | — | — | — |
| `weightPercentage` | `Int` | `integer` | No | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `subjectId` | `Subject` . `id` | `subject` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([subjectId, termId, componentType])` | 785 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `Assessment` | `gradeComponentId` | `gradeComponent` | — |

---

### `Assessment`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `gradeComponentId` | `String` | `text` | No | FK → GradeComponent.id | — | — |
| `sectionId` | `String` | `text` | Yes | FK → Section.id | — | — |
| `title` | `String` | `text` | No | — | — | — |
| `maxScore` | `Float` | `double precision` | No | — | — | — |
| `dateGiven` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `audience` | `AssessmentAudience` | `AssessmentAudience` | No | — | `regular` | — |
| `createdBy` | `String` | `text` | No | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `gradeComponentId` | `GradeComponent` . `id` | `gradeComponent` | — | Cascade |
| `sectionId` | `Section` . `id` | `section` | — | SetNull |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([sectionId])` | 807 |
| `@@index([sectionId, gradeComponentId])` | 808 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `StudentGrade` | `assessmentId` | `assessment` | — |

---

### `StudentGrade`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `assessmentId` | `String` | `text` | No | FK → Assessment.id | — | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `rawScore` | `Float` | `double precision` | No | — | — | — |
| `percentageScore` | `Float` | `double precision` | No | — | — | computed |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `assessmentId` | `Assessment` . `id` | `assessment` | — | Cascade |
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([assessmentId, studentId])` | 823 |
| `@@unique([assessmentId, rosterId])` | 824 |
| `@@index([rosterId])` | 825 |

---

### `FinalGrade`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `subjectId` | `String` | `text` | No | FK → Subject.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `computedAverage` | `Float` | `double precision` | Yes | — | — | — |
| `transmutedGrade` | `Float` | `double precision` | Yes | — | — | — |
| `remarks` | `Remarks` | `Remarks` | Yes | — | — | — |
| `lockStatus` | `LockStatus` | `LockStatus` | No | — | `unlocked` | — |
| `lockedBy` | `String` | `text` | Yes | — | — | — |
| `lockedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `adviserApprovedBy` | `String` | `text` | Yes | — | — | — |
| `adviserApprovedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `finalizedBy` | `String` | `text` | Yes | — | — | — |
| `finalizedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `subjectId` | `Subject` . `id` | `subject` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([studentId, subjectId, termId])` | 850 |
| `@@unique([rosterId, subjectId, termId])` | 851 |
| `@@index([rosterId])` | 852 |
| `@@index([studentId, termId])` | 853 |
| `@@index([termId])` | 854 |

---

### `GradeFlag`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `subjectId` | `String` | `text` | No | FK → Subject.id | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `reason` | `GradeFlagReason` | `GradeFlagReason` | No | — | — | — |
| `note` | `String` | `text` | Yes | — | — | — |
| `status` | `GradeFlagStatus` | `GradeFlagStatus` | No | — | `open` | — |
| `raisedBy` | `String` | `text` | No | FK → User.id | — | — |
| `ownerId` | `String` | `text` | Yes | FK → User.id | — | — |
| `resolvedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `resolvedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `resolutionNote` | `String` | `text` | Yes | — | — | — |
| `escalatedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `subjectId` | `Subject` . `id` | `subject` | — | Cascade |
| `sectionId` | `Section` . `id` | `section` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |
| `raisedBy` | `User` . `id` | `raisedByUser` | `FlagRaisedBy` | Cascade |
| `ownerId` | `User` . `id` | `owner` | `FlagOwner` | not specified (Prisma default) |
| `resolvedBy` | `User` . `id` | `resolvedByUser` | `FlagResolvedBy` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([status, ownerId])` | 885 |
| `@@index([raisedBy])` | 886 |
| `@@index([studentId])` | 887 |
| `@@index([status])` | 888 |
| `@@index([termId, status, ownerId])` | 890 |

---

### `AttendanceRecord`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `date` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `session` | `Session` | `Session` | No | — | `AM` | — |
| `status` | `AttendanceStatus` | `AttendanceStatus` | No | — | — | — |
| `recordedBy` | `String` | `text` | No | — | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `subjectId` | `String` | `text` | Yes | FK → Subject.id | — | — |
| `assignmentId` | `String` | `text` | Yes | FK → TeacherSubjectAssignment.id | — | — |
| `slot` | `Int` | `integer` | No | — | `1` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `sectionId` | `Section` . `id` | `section` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |
| `subjectId` | `Subject` . `id` | `subject` | — | Restrict |
| `assignmentId` | `TeacherSubjectAssignment` . `id` | `assignment` | — | SetNull |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([studentId, subjectId, date, slot])` | 931 |
| `@@unique([rosterId, subjectId, date, slot])` | 932 |
| `@@index([rosterId])` | 933 |
| `@@index([studentId, termId])` | 934 |
| `@@index([sectionId, termId])` | 935 |
| `@@index([subjectId, termId])` | 936 |
| `@@index([sectionId, subjectId, termId])` | 937 |
| `@@index([assignmentId])` | 938 |

---

### `NoClassDay`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `date` | `DateTime` | `timestamp(3)` | No | UK | — | — |
| `scope` | `NoClassScope` | `NoClassScope` | No | — | `whole_day` | — |
| `reason` | `String` | `text` | No | — | — | — |
| `schoolYearId` | `String` | `text` | No | FK → SchoolYear.id | — | — |
| `createdBy` | `String` | `text` | No | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `schoolYearId` | `SchoolYear` . `id` | `schoolYear` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([schoolYearId, date])` | 962 |

---

### `AttendanceRecordLegacy`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | — | — |
| `studentId` | `String` | `text` | Yes | — | — | — |
| `rosterId` | `String` | `text` | Yes | — | — | — |
| `sectionId` | `String` | `text` | No | — | — | — |
| `date` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `session` | `Session` | `Session` | No | — | — | — |
| `status` | `AttendanceStatus` | `AttendanceStatus` | No | — | — | — |
| `recordedBy` | `String` | `text` | No | — | — | — |
| `termId` | `String` | `text` | No | — | — | — |
| `archivedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([sectionId, termId])` | 979 |
| `@@index([studentId, termId])` | 980 |
| `@@index([rosterId])` | 981 |

---

### `AnecdotalRecord`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `observerId` | `String` | `text` | No | FK → User.id | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `observationDatetime` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `descriptionOfIncident` | `String` | `text` | No | — | — | — |
| `descriptionOfLocation` | `String` | `text` | Yes | — | — | — |
| `notesRecommendationsActions` | `String` | `text` | Yes | — | — | — |
| `classPerformance` | `String` | `text` | Yes | — | — | — |
| `attendanceSummary` | `String` | `text` | Yes | — | — | — |
| `attachmentUrl` | `String` | `text` | Yes | — | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `category` | `AnecdotalCategory` | `AnecdotalCategory` | No | — | `behavioral` | — |
| `confidentialityLevel` | `Confidentiality` | `Confidentiality` | No | — | `restricted` | — |
| `folderId` | `String` | `text` | Yes | FK → AnecdotalFolder.id | — | — |
| `signedBy` | `String` | `text` | Yes | — | — | — |
| `signedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `signatureImageUrl` | `String` | `text` | Yes | — | — | — |
| `deletedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `deletedBy` | `String` | `text` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `observerId` | `User` . `id` | `observer` | `ObserverAnecdotals` | not specified (Prisma default) |
| `sectionId` | `Section` . `id` | `section` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |
| `folderId` | `AnecdotalFolder` . `id` | `folder` | — | SetNull |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([folderId])` | 1024 |
| `@@index([observationDatetime])` | 1025 |
| `@@index([studentId, termId])` | 1026 |
| `@@index([rosterId, termId])` | 1027 |
| `@@index([sectionId, termId])` | 1028 |
| `@@index([termId, sectionId, observationDatetime])` | 1030 |
| `@@index([observerId, termId])` | 1031 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AnecdotalRecordFollowup` | `anecdotalRecordId` | `anecdotalRecord` | — |
| `Referral` | `anecdotalRecordId` | `anecdotalRecord` | `AnecdotalReferral` |

---

### `AnecdotalFolder`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `ownerId` | `String` | `text` | No | FK → User.id | — | — |
| `name` | `String` | `text` | No | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `ownerId` | `User` . `id` | `owner` | `FolderOwner` | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([ownerId])` | 1044 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AnecdotalRecord` | `folderId` | `folder` | — |

---

### `AnecdotalRecordFollowup`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `anecdotalRecordId` | `String` | `text` | No | FK → AnecdotalRecord.id | — | — |
| `followupBy` | `String` | `text` | No | FK → User.id | — | — |
| `followupDate` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `notes` | `String` | `text` | No | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `anecdotalRecordId` | `AnecdotalRecord` . `id` | `anecdotalRecord` | — | Cascade |
| `followupBy` | `User` . `id` | `followupUser` | — | not specified (Prisma default) |

---

### `Referral`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `anecdotalRecordId` | `String` | `text` | No | FK → AnecdotalRecord.id | — | — |
| `referredToRole` | `ReferralTarget` | `ReferralTarget` | No | — | — | — |
| `referredBy` | `String` | `text` | No | FK → User.id | — | — |
| `reason` | `String` | `text` | No | — | — | — |
| `consultReviewer` | `String` | `text` | Yes | — | — | — |
| `consultReviewedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `referralFormReady` | `Boolean` | `boolean` | No | — | `false` | — |
| `status` | `ReferralStatus` | `ReferralStatus` | No | — | `pending` | — |
| `notes` | `String` | `text` | Yes | — | — | — |
| `escalationReason` | `String` | `text` | Yes | — | — | — |
| `followUpDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `escalatedTo` | `String` | `text` | Yes | — | — | — |
| `priority` | `String` | `text` | Yes | — | — | — |
| `intakeNotes` | `String` | `text` | Yes | — | — | — |
| `acceptedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `resolutionSummary` | `String` | `text` | Yes | — | — | — |
| `resolvedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `anecdotalRecordId` | `AnecdotalRecord` . `id` | `anecdotalRecord` | `AnecdotalReferral` | Cascade |
| `referredBy` | `User` . `id` | `referredByUser` | `ReferredBy` | Cascade |
| `studentId` | `StudentProfile` . `userId` | `student` | `StudentReferrals` | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([referredToRole, status])` | 1102 |
| `@@index([referredToRole, consultReviewer])` | 1103 |
| `@@index([status])` | 1104 |
| `@@index([studentId])` | 1105 |
| `@@index([rosterId])` | 1106 |
| `@@index([termId])` | 1107 |
| `@@index([termId, referredToRole, status])` | 1109 |
| `@@index([termId, status])` | 1110 |
| `@@index([termId, referredToRole, consultReviewedAt])` | 1111 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `CounselingSession` | `referralId` | `referral` | — |
| `HealthRecord` | `referralId` | `referral` | — |
| `HomeVisitationRecord` | `referralId` | `referral` | — |
| `AdmLearnerProfile` | `referralId` | `referral` | — |
| `AdmParentMeeting` | `referralId` | `referral` | — |

---

### `CounselingSession`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `referralId` | `String` | `text` | Yes | FK → Referral.id | — | — |
| `interventionId` | `String` | `text` | Yes | FK → Intervention.id | — | — |
| `sessionType` | `String` | `text` | No | — | — | — |
| `scheduledAt` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `venue` | `String` | `text` | Yes | — | — | — |
| `status` | `String` | `text` | No | — | `"scheduled"` | — |
| `sessionNotes` | `String` | `text` | Yes | — | — | — |
| `outcome` | `String` | `text` | Yes | — | — | — |
| `cancelReason` | `String` | `text` | Yes | — | — | — |
| `createdBy` | `String` | `text` | No | FK → User.id | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `completedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `referralId` | `Referral` . `id` | `referral` | — | Cascade |
| `interventionId` | `Intervention` . `id` | `intervention` | — | Cascade |
| `createdBy` | `User` . `id` | `creator` | `SessionCreator` | Restrict |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([referralId])` | 1142 |
| `@@index([interventionId])` | 1143 |
| `@@index([status])` | 1144 |
| `@@index([status, scheduledAt])` | 1145 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `ClinicSessionAttachment` | `sessionId` | `session` | — |

---

### `ClinicSessionAttachment`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `sessionId` | `String` | `text` | No | FK → CounselingSession.id | — | — |
| `fileUrl` | `String` | `text` | No | — | — | — |
| `fileName` | `String` | `text` | No | — | — | — |
| `mimeType` | `String` | `text` | No | — | — | — |
| `fileSize` | `Int` | `integer` | No | — | — | — |
| `uploadedBy` | `String` | `text` | No | FK → User.id | — | — |
| `uploadedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `sessionId` | `CounselingSession` . `id` | `session` | — | Cascade |
| `uploadedBy` | `User` . `id` | `uploader` | `SessionAttachmentUploader` | Restrict |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([sessionId])` | 1164 |

---

### `Intervention`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `riskLevelAtFlag` | `RiskLevel` | `RiskLevel` | No | — | — | — |
| `recommendedAction` | `String` | `text` | No | — | — | — |
| `assignedTo` | `String` | `text` | Yes | FK → User.id | — | — |
| `assignedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `approvalStatus` | `ApprovalStatus` | `ApprovalStatus` | No | — | `pending` | — |
| `outcomeStatus` | `OutcomeStatus` | `OutcomeStatus` | No | — | `ongoing` | — |
| `outcomeNotes` | `String` | `text` | Yes | — | — | — |
| `priority` | `String` | `text` | Yes | — | — | — |
| `intakeNotes` | `String` | `text` | Yes | — | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `assignedTo` | `User` . `id` | `assignee` | `InterventionAssignee` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([rosterId])` | 1190 |
| `@@index([studentId])` | 1191 |
| `@@index([termId])` | 1192 |
| `@@index([outcomeStatus])` | 1193 |
| `@@index([approvalStatus])` | 1194 |
| `@@index([assignedTo, outcomeStatus])` | 1195 |
| `@@index([termId, approvalStatus, outcomeStatus])` | 1197 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `CounselingSession` | `interventionId` | `intervention` | — |

---

### `HealthRecord`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `referralId` | `String` | `text` | Yes | FK → Referral.id | — | — |
| `visitDatetime` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `complaint` | `String` | `text` | No | — | — | — |
| `diagnosis` | `String` | `text` | No | — | — | — |
| `treatmentGiven` | `String` | `text` | No | — | — | — |
| `recordedBy` | `String` | `text` | No | FK → User.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `confidentialityLevel` | `Confidentiality` | `Confidentiality` | No | — | `restricted` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `referralId` | `Referral` . `id` | `referral` | — | not specified (Prisma default) |
| `recordedBy` | `User` . `id` | `recorder` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

---

### `HomeVisitationRecord`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `referralId` | `String` | `text` | Yes | FK → Referral.id | — | — |
| `personVisited` | `String` | `text` | No | — | — | — |
| `homeCondition` | `String` | `text` | No | — | — | — |
| `familyCondition` | `String` | `text` | No | — | — | — |
| `agreements` | `String` | `text` | No | — | — | — |
| `parentSignature` | `String` | `text` | Yes | — | — | — |
| `studentSignature` | `String` | `text` | Yes | — | — | — |
| `certificationBy` | `String` | `text` | No | FK → User.id | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `confidentialityLevel` | `Confidentiality` | `Confidentiality` | No | — | `restricted` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `referralId` | `Referral` . `id` | `referral` | — | not specified (Prisma default) |
| `certificationBy` | `User` . `id` | `certifier` | — | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

---

### `AdmLearnerProfile`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `referralId` | `String` | `text` | No | FK → Referral.id | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `eligibilityStatus` | `AdmEligibility` | `AdmEligibility` | No | — | `pending` | — |
| `stage` | `AdmStage` | `AdmStage` | No | — | `anecdotal` | — |
| `preparedBy` | `String` | `text` | No | FK → User.id | — | — |
| `approvedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `approvedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `returnedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `returnReason` | `String` | `text` | Yes | — | — | — |
| `certificationDetails` | `Json` | `jsonb` | Yes | — | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `confidentialityLevel` | `Confidentiality` | `Confidentiality` | No | — | `restricted` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `referralId` | `Referral` . `id` | `referral` | — | not specified (Prisma default) |
| `preparedBy` | `User` . `id` | `preparedByUser` | `AdmPreparedBy` | not specified (Prisma default) |
| `approvedBy` | `User` . `id` | `approvedByUser` | `AdmApprovedBy` | not specified (Prisma default) |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([referralId])` | 1265 |
| `@@index([studentId])` | 1266 |
| `@@index([stage])` | 1267 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AdmParentMeeting` | `admLearnerProfileId` | `admLearnerProfile` | — |
| `AdmModule` | `admLearnerProfileId` | `admLearnerProfile` | — |
| `AdmDevice` | `admLearnerProfileId` | `admLearnerProfile` | — |
| `AdmForm` | `admLearnerProfileId` | `admLearnerProfile` | — |

---

### `AdmParentMeeting`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `admLearnerProfileId` | `String` | `text` | Yes | FK → AdmLearnerProfile.id | — | — |
| `referralId` | `String` | `text` | Yes | FK → Referral.id | — | — |
| `recordedBy` | `String` | `text` | No | FK → User.id | — | — |
| `meetingDatetime` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `venue` | `String` | `text` | No | — | `"school"` | — |
| `attended` | `Boolean` | `boolean` | No | — | — | — |
| `parentConfirmedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `minutesOfMeeting` | `String` | `text` | Yes | — | — | — |
| `attendanceLogbookRef` | `String` | `text` | Yes | — | — | — |
| `attendees` | `Json` | `jsonb` | No | — | `"[]"` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `admLearnerProfileId` | `AdmLearnerProfile` . `id` | `admLearnerProfile` | — | Cascade |
| `referralId` | `Referral` . `id` | `referral` | — | Cascade |
| `recordedBy` | `User` . `id` | `recorder` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([referralId])` | 1297 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AdmMeetingInvitee` | `meetingId` | `meeting` | — |
| `AdmMeetingAttachment` | `meetingId` | `meeting` | — |

---

### `AdmMeetingInvitee`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `meetingId` | `String` | `text` | No | FK → AdmParentMeeting.id | — | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `invitedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `meetingId` | `AdmParentMeeting` . `id` | `meeting` | — | Cascade |
| `userId` | `User` . `id` | `user` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([meetingId, userId])` | 1311 |
| `@@index([userId])` | 1312 |

---

### `AdmMeetingAttachment`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `meetingId` | `String` | `text` | No | FK → AdmParentMeeting.id | — | — |
| `fileUrl` | `String` | `text` | No | — | — | — |
| `fileName` | `String` | `text` | No | — | — | — |
| `mimeType` | `String` | `text` | No | — | — | — |
| `fileSize` | `Int` | `integer` | No | — | — | — |
| `uploadedBy` | `String` | `text` | No | FK → User.id | — | — |
| `uploadedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `meetingId` | `AdmParentMeeting` . `id` | `meeting` | — | Cascade |
| `uploadedBy` | `User` . `id` | `uploader` | — | Restrict |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([meetingId])` | 1330 |

---

### `AdmModule`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `admLearnerProfileId` | `String` | `text` | No | FK → AdmLearnerProfile.id | — | — |
| `moduleName` | `String` | `text` | No | — | — | — |
| `releaseDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `dueDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `submitted` | `Boolean` | `boolean` | No | — | `false` | — |
| `submissionDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `submissionUrl` | `String` | `text` | Yes | — | — | — |
| `studentSubmissionUrl` | `String` | `text` | Yes | — | — | — |
| `remarks` | `String` | `text` | Yes | — | — | — |
| `recordedBy` | `String` | `text` | No | FK → User.id | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `admLearnerProfileId` | `AdmLearnerProfile` . `id` | `admLearnerProfile` | — | Cascade |
| `recordedBy` | `User` . `id` | `recorder` | — | not specified (Prisma default) |

---

### `AdmDevice`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `admLearnerProfileId` | `String` | `text` | No | FK → AdmLearnerProfile.id | — | — |
| `deviceType` | `String` | `text` | No | — | — | — |
| `deviceSerial` | `String` | `text` | No | — | — | — |
| `issuedBy` | `String` | `text` | No | FK → User.id | — | — |
| `issuedDate` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `returnedDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `conditionNotes` | `String` | `text` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `admLearnerProfileId` | `AdmLearnerProfile` . `id` | `admLearnerProfile` | — | Cascade |
| `issuedBy` | `User` . `id` | `issuer` | `DeviceIssuedBy` | not specified (Prisma default) |

---

### `AdmForm`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `admLearnerProfileId` | `String` | `text` | No | FK → AdmLearnerProfile.id | — | — |
| `formType` | `AdmFormType` | `AdmFormType` | No | — | — | — |
| `title` | `String` | `text` | No | — | — | — |
| `fileUrl` | `String` | `text` | Yes | — | — | — |
| `status` | `AdmFormStatus` | `AdmFormStatus` | No | — | `submitted` | — |
| `uploadedBy` | `String` | `text` | No | FK → User.id | — | — |
| `uploadedAt` | `DateTime` | `timestamp(3)` | Yes | — | `now()` | — |
| `notes` | `String` | `text` | Yes | — | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `admLearnerProfileId` | `AdmLearnerProfile` . `id` | `admLearnerProfile` | — | Cascade |
| `uploadedBy` | `User` . `id` | `uploader` | — | not specified (Prisma default) |

---

### `AdvisoryModule`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `termId` | `String` | `text` | Yes | FK → Term.id | — | — |
| `kind` | `AdvisoryModuleKind` | `AdvisoryModuleKind` | No | — | `general` | — |
| `moduleName` | `String` | `text` | No | — | — | — |
| `subjectId` | `String` | `text` | Yes | FK → Subject.id | — | — |
| `moduleUrl` | `String` | `text` | Yes | — | — | — |
| `description` | `String` | `text` | Yes | — | — | — |
| `releaseDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `dueDate` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdBy` | `String` | `text` | No | FK → User.id | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `sectionId` | `Section` . `id` | `section` | — | Cascade |
| `subjectId` | `Subject` . `id` | `subject` | — | SetNull |
| `termId` | `Term` . `id` | `term` | — | Cascade |
| `createdBy` | `User` . `id` | `creator` | `AdvisoryModuleCreator` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([sectionId])` | 1428 |
| `@@index([subjectId])` | 1429 |
| `@@index([termId])` | 1430 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `AdvisoryModuleSubmission` | `moduleId` | `module` | — |

---

### `AdvisoryModuleSubmission`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `moduleId` | `String` | `text` | No | FK → AdvisoryModule.id | — | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `submissionUrl` | `String` | `text` | Yes | — | — | — |
| `submissionKind` | `AdvisorySubmissionKind` | `AdvisorySubmissionKind` | No | — | `link` | — |
| `fileUrl` | `String` | `text` | Yes | — | — | — |
| `fileName` | `String` | `text` | Yes | — | — | — |
| `fileMimeType` | `String` | `text` | Yes | — | — | — |
| `fileSize` | `Int` | `integer` | Yes | — | — | — |
| `submitted` | `Boolean` | `boolean` | No | — | `false` | — |
| `submittedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `remarks` | `String` | `text` | Yes | — | — | — |
| `recordedBy` | `String` | `text` | No | FK → User.id | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `moduleId` | `AdvisoryModule` . `id` | `module` | — | Cascade |
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `recordedBy` | `User` . `id` | `recorder` | `AdvisoryModuleRecorder` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([moduleId, studentId])` | 1464 |
| `@@unique([moduleId, rosterId])` | 1465 |
| `@@index([moduleId])` | 1466 |
| `@@index([studentId])` | 1467 |
| `@@index([rosterId])` | 1468 |

---

### `SelfReflection`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | No | FK → StudentProfile.userId | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `sectionId` | `String` | `text` | Yes | — | — | — |
| `submissionKind` | `AdvisorySubmissionKind` | `AdvisorySubmissionKind` | No | — | `link` | — |
| `submissionUrl` | `String` | `text` | Yes | — | — | — |
| `fileUrl` | `String` | `text` | Yes | — | — | — |
| `fileName` | `String` | `text` | Yes | — | — | — |
| `fileMimeType` | `String` | `text` | Yes | — | — | — |
| `fileSize` | `Int` | `integer` | Yes | — | — | — |
| `remarks` | `String` | `text` | Yes | — | — | — |
| `submittedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([studentId, termId])` | 1494 |
| `@@index([termId])` | 1495 |
| `@@index([sectionId])` | 1496 |

---

### `Sf10Record`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `lrn` | `String` | `text` | No | — | — | — |
| `learnerName` | `String` | `text` | Yes | — | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | Yes | — | — | — |
| `desk` | `Sf10Desk` | `Sf10Desk` | No | — | — | — |
| `source` | `Sf10Source` | `Sf10Source` | No | — | — | — |
| `status` | `Sf10Status` | `Sf10Status` | No | — | `attach` | — |
| `uploadedFileUrl` | `String` | `text` | Yes | — | — | — |
| `ocrExtractedData` | `Json` | `jsonb` | Yes | — | — | — |
| `verifiedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `verifiedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `validatedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `validatedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `releasedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `archivedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `uploadedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |
| `currentVersion` | `Int` | `integer` | No | — | `1` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `verifiedBy` | `User` . `id` | `verifiedByUser` | `Sf10VerifiedBy` | not specified (Prisma default) |
| `validatedBy` | `User` . `id` | `validatedByUser` | `Sf10ValidatedBy` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([lrn])` | 1543 |
| `@@index([lrn, desk])` | 1544 |

**Referenced by**

| Model | FK column(s) | Relation field | Relation name |
|---|---|---|---|
| `Sf10RecordVersion` | `sf10RecordId` | `sf10Record` | — |
| `Sf10Submission` | `recordId` | `record` | — |

---

### `Sf10RecordVersion`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `sf10RecordId` | `String` | `text` | No | FK → Sf10Record.id | — | — |
| `versionNumber` | `Int` | `integer` | No | — | — | — |
| `dataSnapshot` | `Json` | `jsonb` | No | — | — | — |
| `changedBy` | `String` | `text` | No | FK → User.id | — | — |
| `changeReason` | `String` | `text` | No | — | — | — |
| `changedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `sf10RecordId` | `Sf10Record` . `id` | `sf10Record` | — | Cascade |
| `changedBy` | `User` . `id` | `changer` | — | not specified (Prisma default) |

---

### `Sf10Submission`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `recordId` | `String` | `text` | No | FK → Sf10Record.id | — | — |
| `versionNumber` | `Int` | `integer` | No | — | — | — |
| `lrn` | `String` | `text` | No | — | — | — |
| `learnerName` | `String` | `text` | Yes | — | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | Yes | — | — | — |
| `desk` | `Sf10Desk` | `Sf10Desk` | No | — | — | — |
| `sectionId` | `String` | `text` | Yes | — | — | — |
| `sectionName` | `String` | `text` | Yes | — | — | — |
| `termNumber` | `Int` | `integer` | Yes | — | — | — |
| `schoolYearName` | `String` | `text` | Yes | — | — | — |
| `adviserId` | `String` | `text` | No | FK → User.id | — | — |
| `fileUrl` | `String` | `text` | No | — | — | The auto-fill render this version produced (PDF/XLSX public URL). |
| `extraction` | `Json` | `jsonb` | Yes | — | — | Subjects read off the render, shown as the extraction on the review desk. |
| `status` | `Sf10SubmissionStatus` | `Sf10SubmissionStatus` | No | — | `pending` | — |
| `note` | `String` | `text` | Yes | — | — | — |
| `reviewedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `reviewedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `updatedAt` | `DateTime` | `timestamp(3)` | No | @updatedAt | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `recordId` | `Sf10Record` . `id` | `record` | — | Cascade |
| `adviserId` | `User` . `id` | `adviser` | `Sf10SubmissionAdviser` | not specified (Prisma default) |
| `reviewedBy` | `User` . `id` | `reviewer` | `Sf10SubmissionReviewer` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@unique([recordId, versionNumber])` | 1595 |
| `@@index([desk, status])` | 1596 |
| `@@index([adviserId])` | 1597 |

---

### `AuditLog`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `actionType` | `ActionType` | `ActionType` | No | — | — | — |
| `sourceTable` | `String` | `text` | No | — | — | — |
| `sourceId` | `String` | `text` | No | — | — | — |
| `reason` | `String` | `text` | Yes | — | — | — |
| `oldValue` | `Json` | `jsonb` | Yes | — | — | — |
| `newValue` | `Json` | `jsonb` | Yes | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([sourceTable, sourceId, createdAt])` | 1611 |
| `@@index([actionType])` | 1612 |
| `@@index([createdAt])` | 1613 |
| `@@index([userId, createdAt])` | 1614 |

---

### `RiskSnapshot`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `studentId` | `String` | `text` | Yes | FK → StudentProfile.userId | — | — |
| `rosterId` | `String` | `text` | Yes | FK → StudentRoster.id | — | — |
| `riskLevel` | `RiskLevel` | `RiskLevel` | No | — | — | — |
| `riskLevelRaw` | `RiskLevel` | `RiskLevel` | Yes | — | — | — |
| `riskLevelFinal` | `RiskLevel` | `RiskLevel` | Yes | — | — | — |
| `academicFlag` | `Boolean` | `boolean` | Yes | — | — | — |
| `attendanceFlag` | `Boolean` | `boolean` | Yes | — | — | — |
| `behavioralFlag` | `Boolean` | `boolean` | Yes | — | — | — |
| `academicFlagRaw` | `Boolean` | `boolean` | Yes | — | — | — |
| `attendanceFlagRaw` | `Boolean` | `boolean` | Yes | — | — | — |
| `behavioralFlagRaw` | `Boolean` | `boolean` | Yes | — | — | — |
| `riskCount` | `Int` | `integer` | No | — | — | — |
| `snapshotDate` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `studentId` | `StudentProfile` . `userId` | `student` | — | Cascade |
| `rosterId` | `StudentRoster` . `id` | `roster` | — | Cascade |
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([rosterId])` | 1638 |
| `@@index([studentId])` | 1639 |
| `@@index([termId, riskLevel])` | 1640 |
| `@@index([termId, riskLevelRaw])` | 1641 |
| `@@index([termId, riskLevelFinal])` | 1642 |
| `@@index([termId, snapshotDate])` | 1643 |
| `@@index([termId, academicFlag])` | 1644 |
| `@@index([termId, attendanceFlag])` | 1645 |
| `@@index([termId, behavioralFlag])` | 1646 |

---

### `ReportSnapshot`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `reportType` | `String` | `text` | No | — | — | trends \| intervention_success \| heat_map \| honor_roll |
| `scope` | `String` | `text` | No | — | — | school \| grade \| section |
| `scopeId` | `String` | `text` | Yes | — | — | — |
| `termId` | `String` | `text` | No | FK → Term.id | — | — |
| `payload` | `Json` | `jsonb` | No | — | — | — |
| `generatedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `termId` | `Term` . `id` | `term` | — | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([reportType, scope, termId])` | 1659 |
| `@@index([termId])` | 1660 |

---

### `AdviserSf10AccessRequest`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `adviserId` | `String` | `text` | No | FK → User.id | — | — |
| `sectionId` | `String` | `text` | No | FK → Section.id | — | — |
| `gradeLevel` | `GradeLevel` | `GradeLevel` | No | — | — | — |
| `reason` | `String` | `text` | No | — | — | — |
| `requestedLrns` | `String[]` | `text[]` | Array | — | `[]` | — |
| `checkedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `checkedBy` | `String` | `text` | Yes | — | — | — |
| `checkSummary` | `Json` | `jsonb` | Yes | — | — | — |
| `reportedMissingLrns` | `String[]` | `text[]` | Array | — | `[]` | — |
| `reportedLrnAt` | `Json` | `jsonb` | Yes | — | — | — |
| `approvedLrns` | `String[]` | `text[]` | Array | — | `[]` | — |
| `approvedLrnAt` | `Json` | `jsonb` | Yes | — | — | — |
| `status` | `AccessRequestStatus` | `AccessRequestStatus` | No | — | `pending` | — |
| `decidedBy` | `String` | `text` | Yes | FK → User.id | — | — |
| `decidedAt` | `DateTime` | `timestamp(3)` | Yes | — | — | — |
| `decisionReason` | `String` | `text` | Yes | — | — | — |
| `requestedAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `adviserId` | `User` . `id` | `adviser` | `Sf10AccessAdviser` | Cascade |
| `sectionId` | `Section` . `id` | `section` | — | Cascade |
| `decidedBy` | `User` . `id` | `decidedByUser` | `Sf10AccessDecidedBy` | not specified (Prisma default) |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([status])` | 1702 |
| `@@index([adviserId])` | 1703 |
| `@@index([sectionId])` | 1704 |
| `@@index([sectionId, status])` | 1705 |

---

### `Notification`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `type` | `String` | `text` | No | — | — | generated by service layer (O7) |
| `sourceTable` | `String` | `text` | Yes | — | — | — |
| `sourceId` | `String` | `text` | Yes | — | — | — |
| `channel` | `NotifChannel[]` | `NotifChannel[]` | Array | — | — | — |
| `message` | `String` | `text` | No | — | — | — |
| `isRead` | `Boolean` | `boolean` | No | — | `false` | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([userId, isRead, createdAt])` | 1723 |

---

### `DeviceToken`

FCM registration token for one signed-in device. A user may have several (phone + tablet); `token` is unique so a device that transfers accounts is re-pointed instead of duplicated. Push fanout prunes tokens FCM rejects.

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `token` | `String` | `text` | No | UK | — | — |
| `platform` | `String` | `text` | No | — | — | android \| ios \| web |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |
| `lastSeenAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([userId])` | 1738 |

---

### `RefreshToken`

| Column | Prisma type | DB type | Nullable | Key / Constraint | Default | Notes |
|---|---|---|---|---|---|---|
| `id` | `String` | `text` | No | PK | `uuid()` | — |
| `userId` | `String` | `text` | No | FK → User.id | — | — |
| `tokenHash` | `String` | `text` | No | UK | — | — |
| `expiresAt` | `DateTime` | `timestamp(3)` | No | — | — | — |
| `createdAt` | `DateTime` | `timestamp(3)` | No | — | `now()` | — |

**Foreign keys**

| Column(s) | References | Relation field | Relation name | onDelete |
|---|---|---|---|---|
| `userId` | `User` . `id` | `user` | — | Cascade |

**Table constraints / indexes**

| Attribute | Line |
|---|---|
| `@@index([userId])` | 1750 |
| `@@index([expiresAt])` | 1751 |

---

## Enums

| Enum | Values | Notes |
|---|---|---|
| `Role` | `student`, `parent`, `subject_teacher`, `adviser`, `nurse`, `adm_coordinator`, `guidance_counselor`, `record_keeper`, `registrar`, `principal`, `admin` | — |
| `UserStatus` | `pending`, `active`, `suspended` | — |
| `GradeLevel` | `G7`, `G8`, `G9`, `G10`, `G11`, `G12` | — |
| `RiskLevel` | `Low`, `Moderate`, `High` | — |
| `Confidentiality` | `restricted`, `confidential` | — |
| `AttendanceStatus` | `present`, `absent`, `late`, `excused` | — |
| `Session` | `AM`, `PM` | — |
| `ComponentType` | `WRITTEN_WORK`, `PERFORMANCE_TASK`, `EXAM` | — |
| `AssessmentAudience` | `regular`, `adm` | Which learners an assessment counts for. ADM learners with a signed case are graded only from `adm` assessments; everyone else from `regular`. |
| `LockStatus` | `unlocked`, `locked`, `adviser_approved` | — |
| `Remarks` | `Passed`, `Failed` | — |
| `ReferralTarget` | `nurse`, `guidance_counselor`, `adm_coordinator`, `principal` | — |
| `AnecdotalCategory` | `behavioral`, `bullying`, `academic`, `attendance`, `health` | — |
| `ReferralStatus` | `pending`, `in_progress`, `resolved`, `escalated`, `info_requested`, `dismissed`, `follow_up` | — |
| `GradeFlagReason` | `wrong_score`, `missing_assessment`, `transmutation_error`, `late_submission`, `other` | — |
| `GradeFlagStatus` | `open`, `resolved`, `escalated` | — |
| `ApprovalStatus` | `pending`, `approved`, `rejected`, `modified` | — |
| `OutcomeStatus` | `ongoing`, `resolved`, `unresolved` | — |
| `AdmEligibility` | `pending`, `eligible`, `ineligible` | — |
| `AdmStage` | `anecdotal`, `consultation`, `meeting_parents`, `home_visitation`, `certification`, `principal_approval`, `enrollment_monitoring`, `completion` | — |
| `AdmFormType` | `REFERRAL_FORM`, `ANECDOTAL_REPORT`, `CERTIFICATION`, `MINUTES_OF_MEETING`, `HV_FORM`, `PRINCIPAL_SIGNAGE` | — |
| `Sf10Source` | `auto_populated`, `ocr_upload`, `manual` | — |
| `Sf10Status` | `attach`, `available`, `released` | — |
| `Sf10Desk` | `registrar`, `record_keeper` | — |
| `ActionType` | `sf10_update`, `grade_lock`, `grade_unlock`, `anecdotal_edit`, `health_record_edit`, `home_visitation_edit`, `adm_edit`, `referral_status_change`, `referral_accepted`, `referral_escalated`, `referral_reassigned`, `referral_note_added`, `referral_follow_up`, `referral_dismissed`, `referral_referred_specialist`, `referral_adm_initiated`, `session_scheduled`, `session_completed`, `session_cancelled`, `session_rescheduled`, `session_document_added`, `intervention_approval`, `intervention_assigned`, `intervention_outcome`, `account_approval`, `role_change`, `adm_principal_approve`, `school_year_create`, `term_create`, `school_year_set_active`, `school_year_edit`, `honor_roll_mark_awarded`, `report_refresh`, `principal_profile_change`, `principal_password_change`, `sf10_access_grant`, `sf10_access_deny`, `grade_flag_raise`, `grade_flag_resolve`, `attendance_submit`, `no_class_day_create`, `no_class_day_update`, `no_class_day_delete`, `create`, `update`, `delete` | — |
| `AccessRequestStatus` | `pending`, `approved`, `denied` | — |
| `NotifChannel` | `web`, `mobile`, `email` | — |
| `LoginEventKind` | `login`, `logout` | Sign-in/out history for the administrator overview's activity chart. |
| `LearnerType` | `regular`, `transferee` | Advisory enlistment tag. A transferee joined mid-term, so their attendance window starts on the day they were enlisted (StudentRoster.createdAt), not on the term start date. Everyone else is rated from the term start. |
| `SubjectCategory` | `CORE`, `APPLIED`, `SPECIALIZED` | DepEd Senior High School subject classification: Core, Applied (applied track subjects), or Specialized (strand-specific). JHS subjects are Core or Specialized. |
| `TimetableStatus` | `DRAFT`, `SUBMITTED`, `APPROVED` | — |
| `NoClassScope` | `whole_day`, `am`, `pm` | — |
| `AdmFormStatus` | `pending`, `submitted`, `verified` | — |
| `AdvisoryModuleKind` | `general`, `adm` | — |
| `AdvisorySubmissionKind` | `link`, `file`, `physical` | — |
| `Sf10SubmissionStatus` | `pending`, `approved`, `rejected` | An adviser's auto-fill render sent to its banded registry desk for review. Approving copies the render onto the record's original file and moves the submission into the desk's vault. |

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

