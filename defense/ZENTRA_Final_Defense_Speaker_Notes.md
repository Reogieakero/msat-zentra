# ZENTRA Final Defense — Speaker Notes

## Slide 01 — ZENTRA

Opening (20s): Good morning/afternoon, panelists. We are here to present the final defense of ZENTRA — an integrated multi-platform for school forms, behavioral documentation, and Alternative Delivery Mode with rule-based early intervention detection, built for Mati School of Arts and Trades. Our adviser is A. K. Gadula. Today we will show what we built, how it performs, and what it means for the school.

## Slide 02 — Learner data is everywhere. Support arrives too late.

The problem is not simply that MSAT needs a website. Learner information is split across physical SF10 folders, scanned files, grade sheets, attendance records, anecdotal notes, and ADM trackers. That fragmentation causes three things: staff re-encode the same data, at-risk learners are noticed late — often at the end of the term — and sensitive actions are hard to trace. Zentra was designed to answer all three in one system.

## Slide 03 — One platform. Every role. One source of truth.

Zentra is one platform with two clients. The web app, built with Next.js and React, serves all authorized roles. The mobile app, built with Flutter, brings the most frequently used tasks to teachers, advisers, learners, parents, and ADM coordinators — with offline-first caching and queued writes. Both consume the same Node.js and Express API, so business rules, permissions, and audit behavior are identical. Underneath is one PostgreSQL database on Supabase, with object storage, realtime updates, and caching.

## Slide 04 — What we set out to build

The general objective is a centralized, role-based, multi-platform system for the school's learner records, ADM, and early intervention. Six specific objectives operationalize it: digital SF10 management, secure anecdotal records, ADM tracking, rule-based risk detection, audit logging, and reporting. We will use these same six objectives as the spine of the results section.

## Slide 05 — How we measured software quality

We evaluated quality using a researcher-made questionnaire anchored on ISO/IEC 25010. Each role had its own version with statements about the functions it actually uses. Thirty-nine completed responses were reported: five expert evaluators, fourteen teachers, twelve students, and eight parents or guardians. The scale is five points, where five is Strongly Agree. Results are group-specific because each version assessed different functions.

## Slide 06 — TAC recommendations → What we answered

These are the TAC recommendations from the proposal defense on April 23, 2026, and what we did about them. On technology: we built full-stack — a Next.js and React web app, a Flutter mobile app, and a Node.js and Express API on PostgreSQL. The panel suggested considering a PWA instead of a multiplatform build; we considered it but kept web plus native mobile because the mobile app needs offline queues, camera-based QR scanning, and push notifications. On research: Chapters 1 and 2 now cover SF9 and SF10 policy and MSAT practice, and the SF10 repository is LRN-keyed so it accepts elementary and secondary forms; a direct DepEd interview or validation is a recommended follow-through. On the algorithm: we used an explainable rule-based engine with DepEd-based thresholds — grade below 75, attendance below 80 percent, and at least one anecdotal record. On security: role-based access with row-level security, Argon2id, rotating refresh tokens, encrypted contacts, hashed time-limited codes, audit logging, and privacy-preserving notifications.

## Slide 07 — System Features & Modules

We now move into the system itself. I will walk through the modules in the same order as the objectives, then show how they connect in the risk and intervention workflow and in the mobile app.

## Slide 08 — Eleven role-based desks. One shared learner record.

Zentra has eleven role-based workspaces. Students and parents get read-and-submit portals; teachers and advisers handle grading, attendance, anecdotes, and advisory monitoring; guidance and the nurse own referrals and support; the ADM coordinator runs the case flow; record keepers and the registrar own banded SF10 and finals; the principal gets approvals and school-wide views; and the administrator manages accounts, sections, schedule, and the audit console. Everyone works from one shared learner record and one term scope.

## Slide 09 — SF10 and academic records: digitized, verified, versioned

For SF10, the desk can upload PDF or XLSX files in bulk. OCR reads the learner's LRN and grade blocks; the reviewer verifies the extracted information before saving. Records are keyed by LRN, so a permanent record follows the learner even when sections or school years change. Uploads, edits, and generated forms are append-only versions — verify, validate, and release never overwrite an earlier copy. On the grading side, teachers record Written Work, Performance Task, and Exam scores, and the system applies the official DepEd transmutation. Only locked final grades flow into the SF10, each into its proper quarter block.

## Slide 10 — Anecdotal records that protect confidentiality

Anecdotal records are among the most sensitive documents in a school. Instead of free-form notes, Bama walks the teacher through a structured conversation: who the learner is, which class, the category, the observed date, the narrative, and attachments. The teacher then chooses a confidentiality tier — Restricted or Confidential. Access is role-scoped: the filing teacher, adviser, and authorized guidance or records staff. Signatures, soft delete with restore, OCForm-01 export, and audit logging keep the history traceable while protecting the learner.

## Slide 11 — ADM: no case gets lost between offices

For ADM, a learner is not just a name on a list — the whole case moves through eight stages. It starts with consultation and the parent conference, then home visitation, certification, and principal approval. After approval, modules are released and devices are issued until completion. The coordinator sees an eligibility checklist and case drawer; the teacher and adviser see each ADM case and the learner's module submissions — link, file, or physical. After the principal signs, the learner's ADM-tagged assessments feed the same gradebook and seat-time attendance is exempt.

## Slide 12 — Early intervention, powered by rules you can explain

The risk engine is deliberately simple and explainable. It uses three signals: a term subject average below 75, attendance below 80 percent, and at least one anecdotal record. Those are anchored on DepEd policies. The engine combines the flags into Low, Moderate, or High and recomputes for the selected term, so a learner flagged today appears on the adviser and guidance boards without waiting for the hourly snapshot. The rules also respect real school conditions: valid reasons, no-class days, transferee windows, and the attendance exemption for principal-approved ADM learners. But the engine only flags; staff open the plan, book sessions, and record outcomes.

## Slide 13 — From individual cases to school-wide visibility

The reporting objective is not a separate add-on — it reads the same records. Guidance sees intervention insights: monthly trends, success by risk and grade, sessions by type, and a section-by-outcome heatmap, plus a referrals report that surfaces waiting bottlenecks and recommended actions. The principal sees the school at a glance — enrollment, risk, ADM referrals, attendance watch, and honor roll qualifiers — with academic and attendance heatmaps. Because everything is term-scoped, the numbers reflect the same records staff work with.

## Slide 14 — Every sensitive action leaves a trace

Accountability is built into the write path. Every sensitive action — locking grades, editing an anecdote, updating SF10, moving an ADM case — writes an audit entry in the same database transaction. That entry captures who did it, their role, the action, the affected record, the optional reason, and the before/after values. If the action fails, the log rolls back with it; there is no phantom entry. Server-side role guards and row-level security limit what each account can read or change, and the same trail appears in SF10 version history and case timelines.

## Slide 15 — The mobile app: built for the hallway, not the office

The mobile app is not a shrunken website. It is designed for teachers moving between classrooms and for learners and parents checking records on their own devices. Read data is cached locally, so overviews, class records, attendance, and learner records open without signal — even after an app restart. Writes made offline — attendance, scores, new assessments, and coordinator actions — are queued and flushed in order when the connection returns. The server remains the authority: it rechecks ownership, scope, and access before accepting anything. Online, push notifications and polling keep the right desk informed.

## Slide 16 — How we verified the system

Verification had three layers. First, automated checks: Vitest and Supertest for backend behavior, Flutter widget and unit tests for key mobile flows, and type-checking, linting, and production builds in CI. Second, functional testing: we walked through each role's tasks and traced sensitive actions end-to-end. Third, the ISO 25010 user evaluation with 39 completed responses. We want to be clear about interpretation: these are user-perceived quality ratings from one school and a fixed group of respondents — they support, but do not replace, technical and longitudinal evidence.

## Slide 17 — Users rate Zentra positively across every group

Overall, every group rated Zentra at Agree or better. Parents gave the highest overall mean at 4.75, followed by the five expert evaluators at 4.65, teachers at 4.41, and students at 4.03. These are strong adoption signals, but remember that each group answered statements about its own functions, so we interpret them separately rather than averaging everyone into a single score.

## Slide 18 — Where Zentra is strong — and where to improve

This chart shows the six ISO indicators for the three groups with item-level results. The pattern is consistent: functional suitability and compatibility are relative strengths — parents, teachers, and the principal all rate them highly. The clear improvement areas are performance efficiency and the student mobile experience. The ADM coordinator rated performance efficiency 3.67, and the school nurse gave 3.00 on a single response. Students rated compatibility 3.75 and mobile loading speed 3.64. So the features fit the work; speed and learner-side consistency are where we would focus next.

## Slide 19 — What users valued — and what they flagged

If we translate the ratings into user voice: teachers valued ADM tracking and the audit trail most, both at 4.64, with SF10, OCR, and anecdotal filing close behind. Parents trusted the accuracy of information and the mobile notifications. Experts — especially the principal at 5.00 across all six indicators — and the ADM coordinator measured high functional fit. Students gave their highest marks to self-reflection and portability, but flagged compatibility and loading speed. The shared priority is clear: optimize the detection-to-notification path and the learner mobile experience.

## Slide 20 — What this study delivered

In conclusion: Zentra delivers one integrated, role-based platform across web and mobile; it operationalizes all six objectives; and it extends field work through an offline-first mobile app without compromising the server as the source of truth. The user evaluation is positive: every group rated the system Agree or better, with a range of 4.03 to 4.75. More importantly, the school now has a working, accountable foundation for records and early intervention.

## Slide 21 — Where we go next

Our recommendations fall into four areas. For implementation: start with a pilot grade level or office, train users, and establish clear data-governance and retention policies under the Data Privacy Act. For development: move beyond static rules with AI-assisted analytics and more agentic support in Bama — but keep human review in the loop. For security and integration: add secure API keys, LMS and DepEd integrations, automated reminders, MFA, permission reviews, and continuous audit monitoring. For performance and access: extend the mobile app to remaining roles, strengthen offline conflict handling, and optimize the detection-to-notification path. For future research: larger multi-school samples, outcome studies, and rule-based versus machine-learning comparisons.

## Slide 22 — See it work.

We will now demonstrate the live system. Our recommended path is: one, sign in as a teacher and show the class record and grade entry; two, open an attendance sheet and show the QR or manual flow; three, file an anecdote with Bama and choose a confidentiality tier; four, switch to guidance to show how that learner appears on the risk board and how an intervention is recorded; five, show the ADM case from coordinator and principal views; and six, close with the audit trail and a report or heatmap. If a live step is unavailable, use the screenshots on slides nine to fifteen.

## Slide 23 — Thank you

Thank you. We are ready for your questions.

## Slide 24 — Technical architecture & stack

This is a backup slide for technical questions. The web client uses Next.js and React; mobile uses Flutter with Riverpod, Hive caching, and an outbox. The backend is Node.js with Express and Prisma, backed by PostgreSQL on Supabase, object storage, Redis caching, Supabase Realtime, Tesseract OCR, and LibreOffice for document conversion. The key architectural rule is that both clients share one API and all authorization and business rules are enforced server-side. The data model is term-scoped and handles both account-linked learners and roster-only learners.

## Slide 25 — Security, privacy & evaluation notes

This slide collects security and interpretation notes for Q&A. On security: role guards, row-level security, Argon2id, rotating refresh tokens, encrypted contact data, hashed time-limited codes, audit logging, and privacy-preserving notifications. On evaluation: these are user-perceived quality ratings from 39 respondents in one school. They are positive evidence of acceptance, but they are not a technical pass rate, and they do not establish long-term learning outcomes. We are transparent about performance and student mobile experience as the next areas to improve.

