# Zentra Data Dictionary

This data dictionary lists the database tables, their columns, and the enum values used by the system.
It is taken directly from `backend/prisma/schema.prisma`.

Key: PK = Primary Key, FK = Foreign Key, UK = Unique.

## Tables

### User

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `email` | text | No | UK | - | - |
| `passwordHash` | text | No | - | - | - |
| `role` | Role | No | - | - | - |
| `fullName` | text | No | - | - | - |
| `contactNumber` | text | Yes | - | - | - |
| `lrn` | text | Yes | - | - | claimed LRN at sign-up; verified against StudentRoster at approval |
| `status` | UserStatus | No | - | `pending` | - |
| `approvedBy` | text | Yes | - | - | - |
| `approvedAt` | timestamp | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `lastActiveAt` | timestamp | Yes | - | - | - |
| `lastIp` | text | Yes | - | - | - |
| `lastCity` | text | Yes | - | - | - |
| `lastCountry` | text | Yes | - | - | - |
| `lastLat` | double precision | Yes | - | - | - |
| `lastLng` | double precision | Yes | - | - | - |

### LoginEvent

A sign-in or sign-out event, used by the administrator overview's login-activity chart.

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `ip` | text | Yes | - | - | - |
| `kind` | LoginEventKind | No | - | `login` | - |
| `occurredAt` | timestamp | No | - | `now()` | - |

### EmailVerification

Short-lived email codes. Teacher sign-up proves ownership of the email before the account row exists, so the code lives here rather than on `User` (which starts its life as "pending admin approval", a different state). Codes are stored as argon2 hashes, expire after 10 minutes, and are single-use.

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `email` | text | No | - | - | - |
| `purpose` | text | No | - | - | "teacher_signup" today; kept as text so other flows can reuse the table. |
| `codeHash` | text | No | - | - | - |
| `attempts` | integer | No | - | `0` | - |
| `expiresAt` | timestamp | No | - | - | - |
| `consumedAt` | timestamp | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### StudentProfile

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `userId` | text | No | PK; FK -> User.id | - | - |
| `lrn` | text | No | UK | - | - |
| `gradeLevel` | GradeLevel | No | - | - | - |
| `sectionId` | text | Yes | FK -> Section.id | - | - |
| `birthdate` | timestamp | Yes | - | - | - |
| `gender` | text | Yes | - | - | - |
| `address` | text | Yes | - | - | - |
| `photoUrl` | text | Yes | - | - | - |
| `mascot` | text | Yes | - | - | - |
| `riskCount` | integer | No | - | `0` | - |
| `riskLevel` | RiskLevel | No | - | `Low` | - |
| `academicFlag` | boolean | No | - | `false` | - |
| `attendanceFlag` | boolean | No | - | `false` | - |
| `behavioralFlag` | boolean | No | - | `false` | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### ParentProfile

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `userId` | text | No | PK; FK -> User.id | - | - |
| `address` | text | Yes | - | - | - |
| `occupation` | text | Yes | - | - | - |

### ParentStudentLink

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `parentId` | text | No | FK -> ParentProfile.userId | - | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `relationship` | text | No | - | - | - |
| `approvedBy` | text | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### StaffProfile

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `userId` | text | No | PK; FK -> User.id | - | - |
| `employeeId` | text | No | UK | - | - |
| `department` | text | Yes | - | - | - |
| `isAdviser` | boolean | No | - | `false` | - |
| `handledGradeLevels` | GradeLevel[] | Array | - | - | - |
| `signatureImageUrl` | text | Yes | - | - | - |
| `photoUrl` | text | Yes | - | - | - |
| `mascot` | text | Yes | - | - | - |
| `primaryColor` | text | Yes | - | - | - |
| `secondaryColor` | text | Yes | - | - | - |
| `shareStudentData` | boolean | No | - | `false` | - |
| `shareUpdatedAt` | timestamp | Yes | - | - | - |

### SchoolYear

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `name` | text | No | - | - | - |
| `startDate` | timestamp | No | - | - | - |
| `endDate` | timestamp | No | - | - | - |
| `isActive` | boolean | No | - | `false` | - |
| `createdBy` | text | No | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `scheduleSharedAcrossTerms` | boolean | No | - | `false` | - |

### Term

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `schoolYearId` | text | No | FK -> SchoolYear.id | - | - |
| `termNumber` | integer | No | - | - | 1,2,3 |
| `startDate` | timestamp | Yes | - | - | - |
| `endDate` | timestamp | Yes | - | - | - |

### Section

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `name` | text | No | - | - | - |
| `gradeLevel` | GradeLevel | No | - | - | - |
| `schoolYearId` | text | No | FK -> SchoolYear.id | - | - |
| `adviserId` | text | Yes | FK -> User.id | - | - |
| `adviserLabel` | text | Yes | - | - | - |
| `adviserCode` | text | Yes | UK | - | - |

### StudentRoster

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `lrn` | text | No | - | - | - |
| `fullName` | text | No | - | - | - |
| `gradeLevel` | GradeLevel | No | - | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `schoolYearId` | text | No | FK -> SchoolYear.id | - | - |
| `mascot` | text | Yes | - | - | - |
| `learnerType` | LearnerType | No | - | `regular` | - |
| `riskCount` | integer | No | - | `0` | - |
| `riskLevel` | RiskLevel | No | - | `Low` | - |
| `academicFlag` | boolean | No | - | `false` | - |
| `attendanceFlag` | boolean | No | - | `false` | - |
| `behavioralFlag` | boolean | No | - | `false` | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `enlistedTermId` | text | Yes | FK -> Term.id | - | - |
| `linkCode` | text | Yes | UK | - | - |
| `linkCodeIssuedAt` | timestamp | Yes | - | - | - |
| `linkCodeRevokedAt` | timestamp | Yes | - | - | - |

### TermRosterConfirmation

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `kind` | text | No | - | - | "roster" \| "classes" |
| `rosterFingerprint` | text | No | - | - | - |
| `sameAsPrevious` | boolean | No | - | `true` | - |
| `acknowledgedAt` | timestamp | No | - | `now()` | - |

### Subject

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `name` | text | No | - | - | - |
| `code` | text | No | - | - | - |
| `gradeLevel` | GradeLevel | No | - | - | - |
| `category` | SubjectCategory | No | - | `CORE` | - |

### TeacherSubjectAssignment

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `teacherId` | text | No | FK -> User.id | - | - |
| `subjectId` | text | No | FK -> Subject.id | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |

### ScheduleConfig

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `schoolYearId` | text | No | FK -> SchoolYear.id | - | - |
| `name` | text | No | - | `Default` | - |
| `isActive` | boolean | No | - | `false` | - |
| `startTime` | text | No | - | `07:30` | - |
| `periodMins` | integer | No | - | `60` | - |
| `lunchAfter` | integer | No | - | `4` | - |
| `lunchMins` | integer | No | - | `90` | - |
| `recessAmOn` | boolean | No | - | `false` | - |
| `recessAmAfter` | integer | No | - | `2` | - |
| `recessAmMins` | integer | No | - | `15` | - |
| `recessPmOn` | boolean | No | - | `false` | - |
| `recessPmAfter` | integer | No | - | `6` | - |
| `recessPmMins` | integer | No | - | `15` | - |

### SectionTimetableEntry

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `subjectId` | text | No | FK -> Subject.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `day` | integer | No | - | - | - |
| `period` | integer | No | - | - | - |
| `teacherNameId` | text | Yes | FK -> TeacherName.id | - | - |
| `status` | TimetableStatus | No | - | `DRAFT` | - |
| `submittedBy` | text | Yes | FK -> User.id | - | - |
| `submittedAt` | timestamp | Yes | - | - | - |
| `reviewedBy` | text | Yes | FK -> User.id | - | - |
| `reviewedAt` | timestamp | Yes | - | - | - |
| `reviewNote` | text | Yes | - | - | - |

### TeacherName

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `name` | text | No | UK | - | - |
| `code` | text | Yes | UK | - | - |
| `userId` | text | Yes | UK; FK -> User.id | - | - |
| `attendanceVerifiedAt` | timestamp | Yes | - | - | - |

### TeacherTermGrant

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `via` | text | No | - | - | - |
| `teacherNameId` | text | Yes | FK -> TeacherName.id | - | - |
| `attendanceVerifiedAt` | timestamp | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### AdviserArchivedStudent

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `teacherId` | text | No | FK -> User.id | - | - |
| `studentId` | text | Yes | - | - | - |
| `rosterId` | text | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### GradeComponent

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `subjectId` | text | No | FK -> Subject.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `componentType` | ComponentType | No | - | - | - |
| `weightPercentage` | integer | No | - | - | - |

### Assessment

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `gradeComponentId` | text | No | FK -> GradeComponent.id | - | - |
| `sectionId` | text | Yes | FK -> Section.id | - | - |
| `title` | text | No | - | - | - |
| `maxScore` | double precision | No | - | - | - |
| `dateGiven` | timestamp | No | - | - | - |
| `audience` | AssessmentAudience | No | - | `regular` | - |
| `createdBy` | text | No | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### StudentGrade

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `assessmentId` | text | No | FK -> Assessment.id | - | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `rawScore` | double precision | No | - | - | - |
| `percentageScore` | double precision | No | - | - | computed |

### FinalGrade

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `subjectId` | text | No | FK -> Subject.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `computedAverage` | double precision | Yes | - | - | - |
| `transmutedGrade` | double precision | Yes | - | - | - |
| `remarks` | Remarks | Yes | - | - | - |
| `lockStatus` | LockStatus | No | - | `unlocked` | - |
| `lockedBy` | text | Yes | - | - | - |
| `lockedAt` | timestamp | Yes | - | - | - |
| `adviserApprovedBy` | text | Yes | - | - | - |
| `adviserApprovedAt` | timestamp | Yes | - | - | - |
| `finalizedBy` | text | Yes | - | - | - |
| `finalizedAt` | timestamp | Yes | - | - | - |

### GradeFlag

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `subjectId` | text | No | FK -> Subject.id | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `reason` | GradeFlagReason | No | - | - | - |
| `note` | text | Yes | - | - | - |
| `status` | GradeFlagStatus | No | - | `open` | - |
| `raisedBy` | text | No | FK -> User.id | - | - |
| `ownerId` | text | Yes | FK -> User.id | - | - |
| `resolvedBy` | text | Yes | FK -> User.id | - | - |
| `resolvedAt` | timestamp | Yes | - | - | - |
| `resolutionNote` | text | Yes | - | - | - |
| `escalatedAt` | timestamp | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### AttendanceRecord

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `date` | timestamp | No | - | - | - |
| `session` | Session | No | - | `AM` | - |
| `status` | AttendanceStatus | No | - | - | - |
| `recordedBy` | text | No | - | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `subjectId` | text | Yes | FK -> Subject.id | - | - |
| `assignmentId` | text | Yes | FK -> TeacherSubjectAssignment.id | - | - |
| `slot` | integer | No | - | `1` | - |

### NoClassDay

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `date` | timestamp | No | UK | - | - |
| `scope` | NoClassScope | No | - | `whole_day` | - |
| `reason` | text | No | - | - | - |
| `schoolYearId` | text | No | FK -> SchoolYear.id | - | - |
| `createdBy` | text | No | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### AttendanceRecordLegacy

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | - | - |
| `studentId` | text | Yes | - | - | - |
| `rosterId` | text | Yes | - | - | - |
| `sectionId` | text | No | - | - | - |
| `date` | timestamp | No | - | - | - |
| `session` | Session | No | - | - | - |
| `status` | AttendanceStatus | No | - | - | - |
| `recordedBy` | text | No | - | - | - |
| `termId` | text | No | - | - | - |
| `archivedAt` | timestamp | No | - | `now()` | - |

### AnecdotalRecord

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `observerId` | text | No | FK -> User.id | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `observationDatetime` | timestamp | No | - | - | - |
| `descriptionOfIncident` | text | No | - | - | - |
| `descriptionOfLocation` | text | Yes | - | - | - |
| `notesRecommendationsActions` | text | Yes | - | - | - |
| `classPerformance` | text | Yes | - | - | - |
| `attendanceSummary` | text | Yes | - | - | - |
| `attachmentUrl` | text | Yes | - | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `category` | AnecdotalCategory | No | - | `behavioral` | - |
| `confidentialityLevel` | Confidentiality | No | - | `restricted` | - |
| `folderId` | text | Yes | FK -> AnecdotalFolder.id | - | - |
| `signedBy` | text | Yes | - | - | - |
| `signedAt` | timestamp | Yes | - | - | - |
| `signatureImageUrl` | text | Yes | - | - | - |
| `deletedAt` | timestamp | Yes | - | - | - |
| `deletedBy` | text | Yes | - | - | - |

### AnecdotalFolder

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `ownerId` | text | No | FK -> User.id | - | - |
| `name` | text | No | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### AnecdotalRecordFollowup

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `anecdotalRecordId` | text | No | FK -> AnecdotalRecord.id | - | - |
| `followupBy` | text | No | FK -> User.id | - | - |
| `followupDate` | timestamp | No | - | - | - |
| `notes` | text | No | - | - | - |

### Referral

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `anecdotalRecordId` | text | No | FK -> AnecdotalRecord.id | - | - |
| `referredToRole` | ReferralTarget | No | - | - | - |
| `referredBy` | text | No | FK -> User.id | - | - |
| `reason` | text | No | - | - | - |
| `consultReviewer` | text | Yes | - | - | - |
| `consultReviewedAt` | timestamp | Yes | - | - | - |
| `referralFormReady` | boolean | No | - | `false` | - |
| `status` | ReferralStatus | No | - | `pending` | - |
| `notes` | text | Yes | - | - | - |
| `escalationReason` | text | Yes | - | - | - |
| `followUpDate` | timestamp | Yes | - | - | - |
| `escalatedTo` | text | Yes | - | - | - |
| `priority` | text | Yes | - | - | - |
| `intakeNotes` | text | Yes | - | - | - |
| `acceptedAt` | timestamp | Yes | - | - | - |
| `resolutionSummary` | text | Yes | - | - | - |
| `resolvedAt` | timestamp | Yes | - | - | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |

### CounselingSession

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `referralId` | text | Yes | FK -> Referral.id | - | - |
| `interventionId` | text | Yes | FK -> Intervention.id | - | - |
| `sessionType` | text | No | - | - | - |
| `scheduledAt` | timestamp | No | - | - | - |
| `venue` | text | Yes | - | - | - |
| `status` | text | No | - | `scheduled` | - |
| `sessionNotes` | text | Yes | - | - | - |
| `outcome` | text | Yes | - | - | - |
| `cancelReason` | text | Yes | - | - | - |
| `createdBy` | text | No | FK -> User.id | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `completedAt` | timestamp | Yes | - | - | - |

### ClinicSessionAttachment

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `sessionId` | text | No | FK -> CounselingSession.id | - | - |
| `fileUrl` | text | No | - | - | - |
| `fileName` | text | No | - | - | - |
| `mimeType` | text | No | - | - | - |
| `fileSize` | integer | No | - | - | - |
| `uploadedBy` | text | No | FK -> User.id | - | - |
| `uploadedAt` | timestamp | No | - | `now()` | - |

### Intervention

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `riskLevelAtFlag` | RiskLevel | No | - | - | - |
| `recommendedAction` | text | No | - | - | - |
| `assignedTo` | text | Yes | FK -> User.id | - | - |
| `assignedAt` | timestamp | Yes | - | - | - |
| `approvalStatus` | ApprovalStatus | No | - | `pending` | - |
| `outcomeStatus` | OutcomeStatus | No | - | `ongoing` | - |
| `outcomeNotes` | text | Yes | - | - | - |
| `priority` | text | Yes | - | - | - |
| `intakeNotes` | text | Yes | - | - | - |
| `termId` | text | No | FK -> Term.id | - | - |

### HealthRecord

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `referralId` | text | Yes | FK -> Referral.id | - | - |
| `visitDatetime` | timestamp | No | - | - | - |
| `complaint` | text | No | - | - | - |
| `diagnosis` | text | No | - | - | - |
| `treatmentGiven` | text | No | - | - | - |
| `recordedBy` | text | No | FK -> User.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `confidentialityLevel` | Confidentiality | No | - | `restricted` | - |

### HomeVisitationRecord

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `referralId` | text | Yes | FK -> Referral.id | - | - |
| `personVisited` | text | No | - | - | - |
| `homeCondition` | text | No | - | - | - |
| `familyCondition` | text | No | - | - | - |
| `agreements` | text | No | - | - | - |
| `parentSignature` | text | Yes | - | - | - |
| `studentSignature` | text | Yes | - | - | - |
| `certificationBy` | text | No | FK -> User.id | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `confidentialityLevel` | Confidentiality | No | - | `restricted` | - |

### AdmLearnerProfile

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `referralId` | text | No | FK -> Referral.id | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `eligibilityStatus` | AdmEligibility | No | - | `pending` | - |
| `stage` | AdmStage | No | - | `anecdotal` | - |
| `preparedBy` | text | No | FK -> User.id | - | - |
| `approvedBy` | text | Yes | FK -> User.id | - | - |
| `approvedAt` | timestamp | Yes | - | - | - |
| `returnedAt` | timestamp | Yes | - | - | - |
| `returnReason` | text | Yes | - | - | - |
| `certificationDetails` | jsonb | Yes | - | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `confidentialityLevel` | Confidentiality | No | - | `restricted` | - |

### AdmParentMeeting

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `admLearnerProfileId` | text | Yes | FK -> AdmLearnerProfile.id | - | - |
| `referralId` | text | Yes | FK -> Referral.id | - | - |
| `recordedBy` | text | No | FK -> User.id | - | - |
| `meetingDatetime` | timestamp | No | - | - | - |
| `venue` | text | No | - | `school` | - |
| `attended` | boolean | No | - | - | - |
| `parentConfirmedAt` | timestamp | Yes | - | - | - |
| `minutesOfMeeting` | text | Yes | - | - | - |
| `attendanceLogbookRef` | text | Yes | - | - | - |
| `attendees` | jsonb | No | - | `[]` | - |

### AdmMeetingInvitee

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `meetingId` | text | No | FK -> AdmParentMeeting.id | - | - |
| `userId` | text | No | FK -> User.id | - | - |
| `invitedAt` | timestamp | No | - | `now()` | - |

### AdmMeetingAttachment

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `meetingId` | text | No | FK -> AdmParentMeeting.id | - | - |
| `fileUrl` | text | No | - | - | - |
| `fileName` | text | No | - | - | - |
| `mimeType` | text | No | - | - | - |
| `fileSize` | integer | No | - | - | - |
| `uploadedBy` | text | No | FK -> User.id | - | - |
| `uploadedAt` | timestamp | No | - | `now()` | - |

### AdmModule

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `admLearnerProfileId` | text | No | FK -> AdmLearnerProfile.id | - | - |
| `moduleName` | text | No | - | - | - |
| `releaseDate` | timestamp | Yes | - | - | - |
| `dueDate` | timestamp | Yes | - | - | - |
| `submitted` | boolean | No | - | `false` | - |
| `submissionDate` | timestamp | Yes | - | - | - |
| `submissionUrl` | text | Yes | - | - | - |
| `studentSubmissionUrl` | text | Yes | - | - | - |
| `remarks` | text | Yes | - | - | - |
| `recordedBy` | text | No | FK -> User.id | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### AdmDevice

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `admLearnerProfileId` | text | No | FK -> AdmLearnerProfile.id | - | - |
| `deviceType` | text | No | - | - | - |
| `deviceSerial` | text | No | - | - | - |
| `issuedBy` | text | No | FK -> User.id | - | - |
| `issuedDate` | timestamp | No | - | - | - |
| `returnedDate` | timestamp | Yes | - | - | - |
| `conditionNotes` | text | Yes | - | - | - |

### AdmForm

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `admLearnerProfileId` | text | No | FK -> AdmLearnerProfile.id | - | - |
| `formType` | AdmFormType | No | - | - | - |
| `title` | text | No | - | - | - |
| `fileUrl` | text | Yes | - | - | - |
| `status` | AdmFormStatus | No | - | `submitted` | - |
| `uploadedBy` | text | No | FK -> User.id | - | - |
| `uploadedAt` | timestamp | Yes | - | `now()` | - |
| `notes` | text | Yes | - | - | - |

### AdvisoryModule

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `termId` | text | Yes | FK -> Term.id | - | - |
| `kind` | AdvisoryModuleKind | No | - | `general` | - |
| `moduleName` | text | No | - | - | - |
| `subjectId` | text | Yes | FK -> Subject.id | - | - |
| `moduleUrl` | text | Yes | - | - | - |
| `description` | text | Yes | - | - | - |
| `releaseDate` | timestamp | Yes | - | - | - |
| `dueDate` | timestamp | Yes | - | - | - |
| `createdBy` | text | No | FK -> User.id | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### AdvisoryModuleSubmission

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `moduleId` | text | No | FK -> AdvisoryModule.id | - | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `submissionUrl` | text | Yes | - | - | - |
| `submissionKind` | AdvisorySubmissionKind | No | - | `link` | - |
| `fileUrl` | text | Yes | - | - | - |
| `fileName` | text | Yes | - | - | - |
| `fileMimeType` | text | Yes | - | - | - |
| `fileSize` | integer | Yes | - | - | - |
| `submitted` | boolean | No | - | `false` | - |
| `submittedAt` | timestamp | Yes | - | - | - |
| `remarks` | text | Yes | - | - | - |
| `recordedBy` | text | No | FK -> User.id | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### SelfReflection

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | No | FK -> StudentProfile.userId | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `sectionId` | text | Yes | - | - | - |
| `submissionKind` | AdvisorySubmissionKind | No | - | `link` | - |
| `submissionUrl` | text | Yes | - | - | - |
| `fileUrl` | text | Yes | - | - | - |
| `fileName` | text | Yes | - | - | - |
| `fileMimeType` | text | Yes | - | - | - |
| `fileSize` | integer | Yes | - | - | - |
| `remarks` | text | Yes | - | - | - |
| `submittedAt` | timestamp | No | - | `now()` | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### Sf10Record

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `lrn` | text | No | - | - | - |
| `learnerName` | text | Yes | - | - | - |
| `gradeLevel` | GradeLevel | Yes | - | - | - |
| `desk` | Sf10Desk | No | - | - | - |
| `source` | Sf10Source | No | - | - | - |
| `status` | Sf10Status | No | - | `attach` | - |
| `uploadedFileUrl` | text | Yes | - | - | - |
| `ocrExtractedData` | jsonb | Yes | - | - | - |
| `verifiedBy` | text | Yes | FK -> User.id | - | - |
| `verifiedAt` | timestamp | Yes | - | - | - |
| `validatedBy` | text | Yes | FK -> User.id | - | - |
| `validatedAt` | timestamp | Yes | - | - | - |
| `releasedAt` | timestamp | Yes | - | - | - |
| `archivedAt` | timestamp | Yes | - | - | - |
| `uploadedAt` | timestamp | Yes | - | - | - |
| `updatedAt` | timestamp | No | - | - | - |
| `currentVersion` | integer | No | - | `1` | - |

### Sf10RecordVersion

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `sf10RecordId` | text | No | FK -> Sf10Record.id | - | - |
| `versionNumber` | integer | No | - | - | - |
| `dataSnapshot` | jsonb | No | - | - | - |
| `changedBy` | text | No | FK -> User.id | - | - |
| `changeReason` | text | No | - | - | - |
| `changedAt` | timestamp | No | - | `now()` | - |

### Sf10Submission

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `recordId` | text | No | FK -> Sf10Record.id | - | - |
| `versionNumber` | integer | No | - | - | - |
| `lrn` | text | No | - | - | - |
| `learnerName` | text | Yes | - | - | - |
| `gradeLevel` | GradeLevel | Yes | - | - | - |
| `desk` | Sf10Desk | No | - | - | - |
| `sectionId` | text | Yes | - | - | - |
| `sectionName` | text | Yes | - | - | - |
| `termNumber` | integer | Yes | - | - | - |
| `schoolYearName` | text | Yes | - | - | - |
| `adviserId` | text | No | FK -> User.id | - | - |
| `fileUrl` | text | No | - | - | The auto-fill render this version produced (PDF/XLSX public URL). |
| `extraction` | jsonb | Yes | - | - | Subjects read off the render, shown as the extraction on the review desk. |
| `status` | Sf10SubmissionStatus | No | - | `pending` | - |
| `note` | text | Yes | - | - | - |
| `reviewedBy` | text | Yes | FK -> User.id | - | - |
| `reviewedAt` | timestamp | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |
| `updatedAt` | timestamp | No | - | - | - |

### AuditLog

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `actionType` | ActionType | No | - | - | - |
| `sourceTable` | text | No | - | - | - |
| `sourceId` | text | No | - | - | - |
| `reason` | text | Yes | - | - | - |
| `oldValue` | jsonb | Yes | - | - | - |
| `newValue` | jsonb | Yes | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### RiskSnapshot

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `studentId` | text | Yes | FK -> StudentProfile.userId | - | - |
| `rosterId` | text | Yes | FK -> StudentRoster.id | - | - |
| `riskLevel` | RiskLevel | No | - | - | - |
| `riskLevelRaw` | RiskLevel | Yes | - | - | - |
| `riskLevelFinal` | RiskLevel | Yes | - | - | - |
| `academicFlag` | boolean | Yes | - | - | - |
| `attendanceFlag` | boolean | Yes | - | - | - |
| `behavioralFlag` | boolean | Yes | - | - | - |
| `academicFlagRaw` | boolean | Yes | - | - | - |
| `attendanceFlagRaw` | boolean | Yes | - | - | - |
| `behavioralFlagRaw` | boolean | Yes | - | - | - |
| `riskCount` | integer | No | - | - | - |
| `snapshotDate` | timestamp | No | - | `now()` | - |
| `termId` | text | No | FK -> Term.id | - | - |

### ReportSnapshot

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `reportType` | text | No | - | - | trends \| intervention_success \| heat_map \| honor_roll |
| `scope` | text | No | - | - | school \| grade \| section |
| `scopeId` | text | Yes | - | - | - |
| `termId` | text | No | FK -> Term.id | - | - |
| `payload` | jsonb | No | - | - | - |
| `generatedAt` | timestamp | No | - | `now()` | - |

### AdviserSf10AccessRequest

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `adviserId` | text | No | FK -> User.id | - | - |
| `sectionId` | text | No | FK -> Section.id | - | - |
| `gradeLevel` | GradeLevel | No | - | - | - |
| `reason` | text | No | - | - | - |
| `requestedLrns` | text[] | Array | - | `[]` | - |
| `checkedAt` | timestamp | Yes | - | - | - |
| `checkedBy` | text | Yes | - | - | - |
| `checkSummary` | jsonb | Yes | - | - | - |
| `reportedMissingLrns` | text[] | Array | - | `[]` | - |
| `reportedLrnAt` | jsonb | Yes | - | - | - |
| `approvedLrns` | text[] | Array | - | `[]` | - |
| `approvedLrnAt` | jsonb | Yes | - | - | - |
| `status` | AccessRequestStatus | No | - | `pending` | - |
| `decidedBy` | text | Yes | FK -> User.id | - | - |
| `decidedAt` | timestamp | Yes | - | - | - |
| `decisionReason` | text | Yes | - | - | - |
| `requestedAt` | timestamp | No | - | `now()` | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### Notification

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `type` | text | No | - | - | generated by service layer (O7) |
| `sourceTable` | text | Yes | - | - | - |
| `sourceId` | text | Yes | - | - | - |
| `channel` | NotifChannel[] | Array | - | - | - |
| `message` | text | No | - | - | - |
| `isRead` | boolean | No | - | `false` | - |
| `createdAt` | timestamp | No | - | `now()` | - |

### DeviceToken

FCM registration token for one signed-in device. A user may have several (phone + tablet); `token` is unique so a device that transfers accounts is re-pointed instead of duplicated. Push fanout prunes tokens FCM rejects.

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `token` | text | No | UK | - | - |
| `platform` | text | No | - | - | android \| ios \| web |
| `createdAt` | timestamp | No | - | `now()` | - |
| `lastSeenAt` | timestamp | No | - | `now()` | - |

### RefreshToken

| Column | Data Type | Nullable | Key | Default | Description |
|---|---|---|---|---|---|
| `id` | text | No | PK | `uuid()` | - |
| `userId` | text | No | FK -> User.id | - | - |
| `tokenHash` | text | No | UK | - | - |
| `expiresAt` | timestamp | No | - | - | - |
| `createdAt` | timestamp | No | - | `now()` | - |

## Enums

| Enum | Values | Description |
|---|---|---|
| `Role` | `student`, `parent`, `subject_teacher`, `adviser`, `nurse`, `adm_coordinator`, `guidance_counselor`, `record_keeper`, `registrar`, `principal`, `admin` | - |
| `UserStatus` | `pending`, `active`, `suspended` | - |
| `GradeLevel` | `G7`, `G8`, `G9`, `G10`, `G11`, `G12` | - |
| `RiskLevel` | `Low`, `Moderate`, `High` | - |
| `Confidentiality` | `restricted`, `confidential` | - |
| `AttendanceStatus` | `present`, `absent`, `late`, `excused` | - |
| `Session` | `AM`, `PM` | - |
| `ComponentType` | `WRITTEN_WORK`, `PERFORMANCE_TASK`, `EXAM` | - |
| `AssessmentAudience` | `regular`, `adm` | Which learners an assessment counts for. ADM learners with a signed case are graded only from `adm` assessments; everyone else from `regular`. |
| `LockStatus` | `unlocked`, `locked`, `adviser_approved` | - |
| `Remarks` | `Passed`, `Failed` | - |
| `ReferralTarget` | `nurse`, `guidance_counselor`, `adm_coordinator`, `principal` | - |
| `AnecdotalCategory` | `behavioral`, `bullying`, `academic`, `attendance`, `health` | - |
| `ReferralStatus` | `pending`, `in_progress`, `resolved`, `escalated`, `info_requested`, `dismissed`, `follow_up` | - |
| `GradeFlagReason` | `wrong_score`, `missing_assessment`, `transmutation_error`, `late_submission`, `other` | - |
| `GradeFlagStatus` | `open`, `resolved`, `escalated` | - |
| `ApprovalStatus` | `pending`, `approved`, `rejected`, `modified` | - |
| `OutcomeStatus` | `ongoing`, `resolved`, `unresolved` | - |
| `AdmEligibility` | `pending`, `eligible`, `ineligible` | - |
| `AdmStage` | `anecdotal`, `consultation`, `meeting_parents`, `home_visitation`, `certification`, `principal_approval`, `enrollment_monitoring`, `completion` | - |
| `AdmFormType` | `REFERRAL_FORM`, `ANECDOTAL_REPORT`, `CERTIFICATION`, `MINUTES_OF_MEETING`, `HV_FORM`, `PRINCIPAL_SIGNAGE` | - |
| `Sf10Source` | `auto_populated`, `ocr_upload`, `manual` | - |
| `Sf10Status` | `attach`, `available`, `released` | - |
| `Sf10Desk` | `registrar`, `record_keeper` | - |
| `ActionType` | `sf10_update`, `grade_lock`, `grade_unlock`, `anecdotal_edit`, `health_record_edit`, `home_visitation_edit`, `adm_edit`, `referral_status_change`, `referral_accepted`, `referral_escalated`, `referral_reassigned`, `referral_note_added`, `referral_follow_up`, `referral_dismissed`, `referral_referred_specialist`, `referral_adm_initiated`, `session_scheduled`, `session_completed`, `session_cancelled`, `session_rescheduled`, `session_document_added`, `intervention_approval`, `intervention_assigned`, `intervention_outcome`, `account_approval`, `role_change`, `adm_principal_approve`, `school_year_create`, `term_create`, `school_year_set_active`, `school_year_edit`, `honor_roll_mark_awarded`, `report_refresh`, `principal_profile_change`, `principal_password_change`, `sf10_access_grant`, `sf10_access_deny`, `grade_flag_raise`, `grade_flag_resolve`, `attendance_submit`, `no_class_day_create`, `no_class_day_update`, `no_class_day_delete`, `create`, `update`, `delete` | - |
| `AccessRequestStatus` | `pending`, `approved`, `denied` | - |
| `NotifChannel` | `web`, `mobile`, `email` | - |
| `LoginEventKind` | `login`, `logout` | Sign-in/out history for the administrator overview's activity chart. |
| `LearnerType` | `regular`, `transferee` | Advisory enlistment tag. A transferee joined mid-term, so their attendance window starts on the day they were enlisted (StudentRoster.createdAt), not on the term start date. Everyone else is rated from the term start. |
| `SubjectCategory` | `CORE`, `APPLIED`, `SPECIALIZED` | DepEd Senior High School subject classification: Core, Applied (applied track subjects), or Specialized (strand-specific). JHS subjects are Core or Specialized. |
| `TimetableStatus` | `DRAFT`, `SUBMITTED`, `APPROVED` | - |
| `NoClassScope` | `whole_day`, `am`, `pm` | - |
| `AdmFormStatus` | `pending`, `submitted`, `verified` | - |
| `AdvisoryModuleKind` | `general`, `adm` | - |
| `AdvisorySubmissionKind` | `link`, `file`, `physical` | - |
| `Sf10SubmissionStatus` | `pending`, `approved`, `rejected` | An adviser's auto-fill render sent to its banded registry desk for review. Approving copies the render onto the record's original file and moves the submission into the desk's vault. |
