# Zentra — User Roles & Access Levels

**Plain-language guide · Mati School of Arts and Trades · December 2026**

This guide lists each Zentra role and what that role can access.

- **Web app** — based on the `main` branch.
- **Mobile app** — based on the `mobileDevice` branch.

The mobile app only has workspaces for **Student, Parent/Guardian, Subject Teacher, Class Adviser, and ADM Coordinator**. The other roles cannot sign in on mobile; the app shows: *"This account does not have a mobile workspace. Please use the web app."*

---

## Roles at a glance

| Role | Web app | Mobile app | Access level |
|---|---|---|---|
| **Student (Learner)** | My modules | Overview, Schedule, Grades, Attendance, Modules, Self Reflection, Sessions | Own records only; view and submit |
| **Parent / Guardian** | No parent page yet | Linked child's Overview, Schedule, Grades, Attendance, Modules, Sessions | View only, for linked child |
| **Subject Teacher** | Class, Gradebook, Lock Grades, Attendance, Dashboard, Student List, Reports, Settings | Overview, Class, Gradebook, Attendance, Schedule, Settings | Work and edit own classes |
| **Class Adviser** | Subject Teacher menus + Advisory menus | Subject Teacher menus + Advisory drawer + Bama | Work and edit own classes + advisory section |
| **Guidance Counsellor** | Guidance desk | None | Work and edit guidance cases |
| **School Nurse** | Nurse desk | None | Work and edit clinic cases |
| **ADM Coordinator** | Coordinator desk | Overview, ADM Cases, Enrolled, Files, Devices, Settings | Work and edit ADM pipeline; no final approval |
| **Record Keeper** | Record Keeper desk (Grades 7–10) | None | View final grades; manage SF10 and access requests |
| **Registrar** | Registrar desk (Grades 11–12) | None | Same as Record Keeper, Grades 11–12 only |
| **Principal** | Principal desk | None | View oversight; approve or return ADM cases |
| **System Administrator** | Admin console (separate sign-in) | None | Manage setup, accounts and audit log |

---

## Roles in detail

### 1. Student (Learner)

**Access level:** Own records and schoolwork only; can view and submit.

**Web app**
- Opens on **My modules**. Sees modules released to their own section, with instructions, due date and status: **Pending, Submitted, Overdue, Posted**.
- Filters modules by **All, To do, Submitted, Overdue**.
- Sees module type (**General** or **ADM**). Post-only modules have nothing to hand in.
- Submits or updates an answer as:
  - a web link,
  - a PDF or Word file (maximum 10 MB), or
  - work passed in person, with an optional photo/scan proof.
- Can add an optional note to the adviser. Submitting again replaces the previous answer.
- No grades, attendance, schedule, self-reflection or sessions pages on web.

**Mobile app**
- Bottom navigation: **Overview, Schedule, Grades, Attendance**.
- Drawer and other screens: **Modules** (General; **ADM Modules** for ADM learners), **Self Reflection**, **Sessions**, notifications, settings, profile QR.
- **Overview:** needs attention, up next, at-a-glance average, attendance, overdue, classes and today's schedule.
- **Grades:** all subjects for the selected term; tap a subject to see assessment scores.
- **Attendance:** own attendance and per-subject attendance.
- **Schedule:** own class timetable.
- **Modules:** submit or update an answer by link, photo, or in-person hand-in. A physical hand-in is recorded by the adviser/teacher.
- **Self Reflection:** add reflection entries for the selected term.
- **Sessions:** upcoming sessions.

**Cannot**
- See another learner's records, another section's modules, or staff pages.
- Change grades, attendance, schedules, or release modules.
- On mobile, submit a PDF/Word file as a module answer; mobile module options are link, photo, or in-person hand-in.

---

### 2. Parent / Guardian

**Access level:** View only, for learners linked to their account.

**Web app**
- No parent page or parent desk exists in the web app yet. No learner records are available on web.

**Mobile app**
- Bottom navigation: **Overview, Schedule, Grades, Attendance**.
- Drawer and other screens: **Modules, Sessions, Link Student**, notifications, settings.
- Selects which linked child to view.
- **Overview:** learner name, grade and section, needs attention, up next, average, attendance, overdue, classes.
- **Schedule, Grades, Attendance, Modules, Sessions:** view-only for the selected child.
- **Link Student:** enter the child's LRN and relationship to send a link request. The administrator reviews the request before the child's records appear.

**Cannot**
- Submit modules or answers, or edit any school record.
- See a learner who is not approved and linked to their account.
- Open staff desks or change grades, attendance, or schedules.
- Use a parent desk on the web app yet.

---

### 3. Subject Teacher

**Access level:** Work and edit for their own assigned classes only.

**Web app**
- Menus:
  - **Workspace:** Class, Gradebook, Lock Grades, Attendance
  - **Overview:** Dashboard, Student List, Reports
  - **Settings:** General Settings
- Sees only classes and subjects assigned in the published timetable for the selected school year and term.
- **Class:** class list and weekly schedule.
- **Gradebook:** add assessments and enter scores; sees computed grades.
- **Lock Grades:** lock final grades for own classes.
- **Attendance:** record own class attendance and correct sheets.
- **Dashboard / Student List / Reports:** view information for learners they teach.

**Mobile app**
- Bottom navigation: **Overview, Class, Gradebook, Attendance**.
- Also: Schedule, Settings/More, notifications.
- **Overview:** today's classes, needs attention, and at-a-glance summary.
- **Class:** class list and grade records.
- **Gradebook:** assessments and score entry.
- **Attendance:** record attendance manually or by scanning a learner's Zentra QR code.
- Same assigned and published classes only.

**Cannot**
- Open the Advisory menus — those belong to the Class Adviser role.
- Open classes they are not assigned to, or classes whose timetable is not published.
- Manage accounts, sections, subjects, or timetables.
- Use another staff desk.

---

### 4. Class Adviser

**Access level:** Work and edit for own classes and the advisory section; can request SF10 access.

**Web app**
- Has all Subject Teacher menus for own classes, plus the **Advisory** group:
  - **Advisory List**
  - **Attendance**
  - **Academics**
  - **Anecdotal**
  - **Referrals**
  - **Interventions**
  - **ADM**
  - **Modules**
  - **SF10 Access**
- **Advisory List:** view advisees, open a learner's details, add/edit learners, archive learners who left.
- **Attendance / Academics:** review advisee attendance and academic progress.
- **Anecdotal:** write and edit anecdotal records for advisees.
- **Referrals:** file and follow referrals to guidance or the clinic.
- **Interventions:** view guidance's interventions for advisees — read-only.
- **ADM:** monitor ADM cases in the advisory section, create an ADM referral, track modules.
- **Modules:** release advisory modules to the section and check/record each learner's submission.
- **SF10 Access:** request access to a learner's SF10, section-wide or per learner. The records desk must approve the request.
- **Chat with Bama** (adviser-only): guided assistant for advisory tasks such as SF10 access requests and SF10 auto-fill.

**Mobile app**
- Has the Subject Teacher workspace: **Overview, Class, Gradebook, Attendance**, plus Schedule and Settings.
- Adviser-only **Advisory drawer**:
  - **Interventions**
  - **Advisory list** (with learner details: academic, attendance, risk)
  - **ADM cases**
  - **Self Reflection**
  - **Anecdotal**
  - **Referrals**
- Floating **Bama** access (adviser-only).
- Advisory attendance, academic overview and schedule screens are also part of the adviser workspace.

**Cannot**
- Approve their own SF10 access request, or edit, release, or delete an SF10 record.
- Plan interventions, book or complete counselling sessions, or record intervention outcomes — that is the Guidance Counsellor's desk.
- Certify or sign an ADM case — the ADM Coordinator certifies and the Principal signs.
- Approve final grades — the subject teacher's lock is final.
- Open sections they do not advise, or view confidential counselling/clinic write-ups.

---

### 5. Guidance Counsellor

**Access level:** Work and edit on the Guidance desk. No mobile workspace.

**Web app**
- Menus:
  - **Overview:** Overview, Alerts, Schedule, Interventions
  - **Referrals:** ADM Cases, Counseling Cases
  - **Records:** Anecdotal Records, Session Documents
  - **Insights:** Intervention Insights, Referrals Report
  - **Settings:** General Settings
- **Overview:** caseload, risk picture and detection flow.
- **Alerts:** all referrals and interventions needing attention; can create a referral.
- **Schedule:** view intervention, counselling, ADM sessions and ADM meetings on the calendar.
- **Interventions:** plan interventions, assign follow-ups, book/complete sessions, record outcomes.
- **ADM Cases:** review ADM cases sent to guidance, book sessions, and endorse to the ADM Coordinator or reject with a reason.
- **Counseling Cases:** triage cases, record notes and attach documents.
- **Anecdotal Records:** read anecdotal records routed to guidance (does not edit the teacher's original observation).
- **Session Documents / Intervention Insights / Referrals Report:** view and export term records.

**Cannot**
- Edit a teacher's anecdotal observation, grades, or attendance.
- Certify or sign an ADM case, issue devices, or run the coordinator's monitoring files.
- Manage accounts, timetables, or school-wide settings.
- Open clinic health records or the SF10 records desk.
- Sign in to the mobile app.

---

### 6. School Nurse

**Access level:** Work and edit on the Nurse desk. No mobile workspace.

**Web app**
- Menus:
  - **Overview:** Overview, Alerts, Schedule
  - **Referrals:** ADM Cases, Clinic Matters
  - **Records:** Health Records
  - **Insights:** Referrals Report
  - **Settings:** General Settings
- **Overview:** cases to review, booked sessions, follow-ups, completed cases, ADM endorsements.
- **Alerts:** clinic referrals and cases needing attention.
- **Schedule:** clinic sessions, ADM consultations and ADM meetings the nurse is invited to.
- **Clinic Matters:** record the visit, complaint and care given; attach notes or medical certificates; complete/close clinic cases.
- **Health Records:** maintain confidential health records, including walk-in visits.
- **ADM Cases:** review ADM cases where the nurse is the consult reviewer, record consultation, book a clinic session, and endorse to the ADM Coordinator or reject with a reason.
- **Referrals Report:** view and export the clinic referrals report.

**Cannot**
- Edit grades, attendance, advisory modules, or SF10 records.
- Plan guidance interventions or take over counselling cases.
- Certify or sign an ADM case.
- View confidential records that belong to guidance or other desks.
- Sign in to the mobile app.

---

### 7. ADM Coordinator

**Access level:** Work and edit the ADM pipeline. Cannot give final approval. Mobile workspace available.

**Web app**
- Menus:
  - **Overview:** Overview
  - **Intake:** ADM Cases
  - **Monitoring:** Enrolled
  - **Records:** Files, Devices
  - **Settings:** General Settings
- **ADM Cases:** read case history, book parent meetings and invitees, record agreements, record home visitations and attachments, track forms/requirements, add ADM modules, certify the case when complete.
- **Enrolled:** monitor enrolled ADM learners, module progress and monitoring report.
- **Files:** view eligibility, file status and signatory; open approved monitoring reports.
- **Devices:** issue learning devices and record returns.

**Mobile app**
- Bottom/section menus: **Overview, ADM Cases, Enrolled, Files, Devices**, plus **Settings** and notifications.
- Same ADM coordinator workspace as web, including meeting booking and case records.

**Cannot**
- Sign or approve an ADM case — only the Principal can approve with a saved drawn signature, or return it with a reason.
- Overrule guidance or clinic decisions, or edit their session notes.
- Edit grades or attendance, approve SF10 access, or manage accounts and timetables.
- View confidential counselling or health write-ups not shared on the case.

---

### 8. Record Keeper

**Access level:** Records desk for **Grades 7–10 only**. View final grades; manage SF10 records and access requests. No mobile workspace.

**Web app**
- Menus:
  - **Overview:** Overview
  - **Records:** Final Grades, Adviser Access Requests, SF10 Records, SF10 Review, SF10 Vault, Upload SF10, Subjects
  - **Settings:** General Settings
- **Overview:** band summary of final grades, access requests, SF10 records to attach, and learners with no SF10 on file.
- **Final Grades:** view locked final grades for Grades 7–10 — view only.
- **Adviser Access Requests:** review adviser requests; approve access per learner, or report the SF10 missing.
- **Upload SF10:** upload SF10 files (PDF or XLSX); Zentra reads the LRN and files the record under that learner.
- **SF10 Records / SF10 Review / SF10 Vault:** inspect versions, review adviser auto-filled forms (approve or send back), release approved records, and keep vault copies.
- **Subjects:** view the band's subjects catalog.

**Cannot**
- Open or act on Grades 11–12 records — that is the Registrar's band.
- Change grades or attendance.
- Create or edit learner accounts, or rewrite learner details during an SF10 upload.
- Grant access to an SF10 that does not exist — report it missing instead.
- Edit or delete a released SF10.
- Sign in to the mobile app.

---

### 9. Registrar

**Access level:** Records desk for **Grades 11–12 only**. Same permissions as the Record Keeper, for the senior high band. No mobile workspace.

**Web app**
- Menus:
  - **Overview:** Overview
  - **Records:** Final Grades, Adviser Access Requests, SF10 Records, SF10 Review, SF10 Vault, Upload SF10, Subjects
  - **Settings:** General Settings
- Same features as the Record Keeper for Grades 11–12:
  - view locked final grades,
  - review adviser access requests and approve or report missing,
  - upload, review, release, and keep SF10 records and vault copies,
  - view the band's Subjects catalog.

**Cannot**
- Open or act on Grades 7–10 records — that is the Record Keeper's band.
- Change grades or attendance.
- Create or edit learner accounts, or rewrite learner details during an SF10 upload.
- Grant access to an SF10 that does not exist — report it missing instead.
- Edit or delete a released SF10.
- Sign in to the mobile app.

---

### 10. Principal

**Access level:** View-only oversight, plus approve or return certified ADM cases. No mobile workspace.

**Web app**
- Menus:
  - **Overview:** Overview
  - **Academics:** Academics, Assigning, Timetable (read-only)
  - **Risk:** Risk Board, Students, Attendance Heatmap, Academic Heatmap, Anecdotal Records, Interventions
  - **ADM Cases:** Referrals
  - **Insights:** ADM Report, Honor Roll
  - **Settings:** General Settings
- **Overview:** school-wide "School at a glance" figures and written interpretation.
- **Academics / Assigning / Timetable:** view sections, advisers, claim codes and published timetables — read-only.
- **Risk:** view risk board, at-risk learners, attendance/academic heatmaps, anecdotal records board, and interventions briefing. Only sections that share learner data are included.
- **ADM Referrals:** read certified ADM cases; approve with a saved drawn signature or return with a reason.
- **ADM Report / Honor Roll:** view ADM report and export honor roll for the selected term.
- **Settings:** save drawn signature and choose school year/term.

**Cannot**
- Enter or change grades, attendance, anecdotal records, counselling notes, or health records.
- Create sections, subjects, timetables, publish grids, or manage accounts.
- Certify ADM cases, or handle coordinator meetings, devices, Enrolled or Files.
- Read confidential counselling/health write-ups or the confidential full text of anecdotal observations; sees that a record exists, its category and status.
- Approve an ADM case without a saved signature.
- Sign in to the mobile app.

---

### 11. System Administrator

**Access level:** Full system setup and account management on the separate Administrator console. No mobile workspace.

**Web app**
- Signs in at the separate administrator sign-in page, not the ordinary sign-in. The administrator console is not linked from the public site.
- Menus:
  - **Overview:** Overview
  - **Academics:** Schedule Board, Timetable, Sections, Subjects, Teachers, Configure, School Year, Publish
  - **Attendance:** No-Class Days
  - **Administration:** User Accounts, Pending Approvals, Create Account, Audit Log
  - **Settings:** Settings
- **Overview:** system activity overview.
- **Academics:** create sections, subjects and teacher names; build and publish section timetables; set school-day configuration; prepare school years/terms; move a grid back to draft.
- **No-Class Days:** declare whole-day, morning or afternoon no-class days on the calendar.
- **User Accounts:** search accounts, suspend access, or restore access.
- **Pending Approvals:** the only approver for student, parent and teacher sign-ups. The **Parents** tab also handles guardian learner-link requests (approve or decline) and linked learners (unlink).
- **Create Account:** create staff, teacher, learner and parent accounts; accounts created here are active immediately.
- **Audit Log:** view recorded changes with before/after details; the log cannot be edited or deleted.

**Cannot**
- Create another System Administrator from the console.
- Use the administrator sign-in with a non-admin account or sign in to the admin console with a staff account.
- Use the teaching, guidance, clinic, coordinator, records, or principal desks for day-to-day work.
- Edit or delete audit log entries.
- Sign in to the mobile app.
