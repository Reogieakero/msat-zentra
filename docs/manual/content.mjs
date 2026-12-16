/**
 * Content for the Zentra web user manual.
 * Rendered to PDF by build-manual.mjs — plain document layout, no tables.
 */

export const meta = {
  title: "Zentra Web User Manual",
  subtitle: "A plain-language guide for staff, teachers, advisers, learners and administrators",
  school: "Mati School of Arts and Trades",
  system: "Zentra — Student Information and Management System",
  version: "Version 1.0",
  date: "December 2026",
};

export const chapters = [
  /* ------------------------------------------------------------------ 1 */
  {
    number: 1,
    title: "About this manual",
    blocks: [
      {
        type: "p",
        text: "This manual explains how to use the Zentra web application. It is written for the people who use the system every day — learners, teachers, class advisers, guidance counsellors, the school nurse, the ADM coordinator, the records staff, the principal and the system administrator.",
      },
      {
        type: "p",
        text: "Nothing here assumes that you are a computer specialist. Each chapter describes one desk in the system. Every screen is shown as a picture, followed by a short explanation of what the screen is for, what you can do on it, and the few rules that matter when you use it.",
      },
      {
        type: "h3",
        text: "How each screen is described",
      },
      {
        type: "ul",
        items: [
          "The picture shows the screen exactly as it appears when you sign in. The layout, colours and wording match the live system.",
          "The opening paragraph tells you, in one or two sentences, why the screen exists and when you would open it.",
          "What you can do lists the everyday actions on that screen, in the order most people use them.",
        ],
      },
      {
        type: "h3",
        text: "A few words you will see",
      },
      {
        type: "ul",
        items: [
          "Desk — your home area in Zentra. Each role has its own desk, with its own menu. The menu is the floating panel on the left of every screen.",
          "School year and term — Zentra follows the school calendar. A school year has three trimesters, called terms. Most screens show one term at a time, and the term you pick in Settings follows you across the desk.",
          "Section — a class group, such as a Grade 7 section. A learner belongs to one section, and an adviser looks after that section.",
          "Learner — a student, whether or not that student has a login for Zentra.",
          "Anecdotal record — a short, confidential written observation about a learner, filed by a teacher or adviser.",
          "Referral — a request to another desk for help with a learner, for example a referral from a teacher to guidance or to the clinic.",
          "ADM — Alternative Delivery Mode. A formal arrangement that lets a learner continue schooling with adjusted attendance and modules, and which needs the principal's signature.",
          "SF10 — the learner's permanent record form (the school form that carries grades across school years).",
          "Module — a piece of schoolwork released to a section, which learners answer by link, file upload, or a physical output handed in.",
        ],
      },
      {
        type: "h3",
        text: "How to get help",
      },
      {
        type: "p",
        text: "If a screen does not behave as this manual describes, note the name of the screen, the learner or case involved, and the time it happened, then tell your records desk or the system administrator. Nothing you do is hidden: the system keeps an audit trail of important actions, which helps the administrator find out what happened.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 2 */
  {
    number: 2,
    title: "Getting started",
    intro:
      "This chapter covers signing in for the first time, creating an account, recovering a forgotten password, and the small set of behaviours that apply to every desk: terms, notifications and sound alerts.",
    screens: [
      {
        fig: "2.1",
        image: "public/landing",
        title: "The landing page",
        objective:
          "The landing page is the front door of Zentra. It introduces the system to visitors and gives every user one obvious place to start: the Sign in button.",
        bullets: [
          "Read a short description of what Zentra does for the school.",
          "Choose Sign in to reach the sign-in form.",
          "Reach the privacy notice if you want to know how school data is handled.",
        ],
        note:
          "You can bookmark the sign-in page directly. Most people never need to open the landing page again after their first visit.",
      },
      {
        fig: "2.2",
        image: "public/login",
        title: "Signing in",
        objective:
          "One sign-in form serves the whole school. Zentra reads your account and takes you to the desk that belongs to your role, so you do not need to know which portal to use.",
        bullets: [
          "Type the school email address that the school has on file for you.",
          "Type your password. Use the eye button if you want to check what you typed.",
          "Tick the box agreeing to the Terms of Use and Privacy Policy. The Sign in button becomes available once the form is complete. Tick Remember me only on a computer that is yours.",
          "Choose Sign in. You land on your own desk automatically.",
          "If you have forgotten your password, choose the Forgot password link beside the password field.",
        ],
        note:
          "Your first sign-in may tell you that your account is still pending. That means the administrator has not approved the account yet. Approval is done by the administrator, not by your teacher or adviser. If your account was created with a Google account, the Continue with Google button signs you in the same way, without a password.",
      },
      {
        fig: "2.3",
        image: "public/login-admin",
        title: "Administrator sign in",
        objective:
          "The system administrator has a separate, restricted door. Administrator accounts cannot sign in through the ordinary form, and staff cannot sign in through this one.",
        bullets: [
          "Open the administrator address given to you by the school.",
          "Enter the administrator email and password.",
          "Choose Sign in to open the administrator console.",
        ],
        note:
          "This page is deliberately not linked from the public site. Keep the administrator address and password out of shared documents.",
      },
      {
        fig: "2.4",
        image: "public/register",
        title: "Teacher sign-up",
        objective:
          "Teachers can ask for an account themselves. Zentra collects the details the administrator needs to verify who you are, and creates nothing until you finish every step.",
        bullets: [
          "Choose how to sign up: with a Google account, or with an email address and password.",
          "With the email option, check your inbox for a six-digit code and type it in to prove the address is yours.",
          "Fill in your full name, contact number, employee ID and teaching area.",
          "Submit the request and wait for the administrator to approve it.",
        ],
        note:
          "The code proves you own the email address; it is not part of signing in. After approval you sign in with your email address and password as usual. If you leave the form before the last step, no account is created.",
      },
      {
        fig: "2.5",
        image: "public/forgot-password",
        title: "Forgot password",
        objective:
          "This screen lets you set a new password without asking anyone for help, using a code sent to your school email address.",
        bullets: [
          "Enter your email address and ask for a code.",
          "Type the six-digit code from your inbox.",
          "Choose a new password, type it twice, and save.",
        ],
        note:
          "For your protection the first step answers the same way whether or not the address has an account. A successful reset signs you out everywhere else, so use the new password from then on.",
      },
    ],
    blocksAfter: [
      {
        type: "h3",
        text: "Terms and school years",
      },
      {
        type: "p",
        text: "Zentra is organised by school year and by trimester. A school year has three terms. Almost every list, report and dashboard shows the term you have chosen, so two people looking at the same desk can be looking at two different terms without either of them being wrong.",
      },
      {
        type: "ul",
        items: [
          "Teachers and advisers: the term you pick in Settings is remembered and follows you across the whole desk.",
          "Principal and administrator: you pick one school year and term in Settings, and every page of the desk follows it.",
          "Guidance, nurse, coordinator and records desks: the same Settings card picks your working term.",
          "Learners and parents: the system chooses the current term for you.",
        ],
      },
      {
        type: "h3",
        text: "Notifications and sound alerts",
      },
      {
        type: "p",
        text: "The bell in the top bar collects everything addressed to you: a new referral, a learner who has just been detected as at risk, an SF10 access decision, a booked counselling session. Each entry opens the case it belongs to.",
      },
      {
        type: "p",
        text: "Some desks also play a short sound when something arrives that needs a quick reaction — the guidance, nurse, coordinator, principal, adviser and records desks all have their own alerts. The sound plays once, is different for different kinds of news, and is chosen so you can tell a new referral from a cancellation without looking at the screen. If your browser has not been clicked yet, Zentra waits for your first click and then plays the sound, so you never miss it.",
      },
      {
        type: "p",
        text: "Lists also refresh on their own. When a related record changes anywhere in the school, the screen you are looking at updates without you pressing anything. Each desk also re-checks quietly in the background every few seconds, which covers the rare change that arrives without an announcement.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 3 */
  {
    number: 3,
    title: "Learner desk",
    intro:
      "Learners have one working screen: the modules released to their section. Everything else about a learner — grades, attendance, records — is kept by the teachers and the records desks, and is shared with the learner through the school, not through this desk.",
    screens: [
      {
        fig: "3.1",
        image: "student/modules",
        title: "My modules",
        objective:
          "This is where a learner sees the schoolwork released to their section and hands it in. Each module shows whether it is still waiting, already submitted, or late.",
        bullets: [
          "Read the module title, the subject, the teacher and the due date.",
          "Use the filters to see everything, only what is still pending, or only what is done.",
          "Open a module and choose how to submit: paste a link to online work, upload a PDF or Word file, or mark the work as handed in physically.",
          "Check the status chip afterwards. A submitted module changes to Submitted and is visible to the teacher and adviser for checking.",
        ],
        note:
          "If a module you expect is missing, it has not been released to your section yet. Ask your adviser; the learner cannot release modules themselves. One submission per module is expected, so review your work before sending it.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 4 */
  {
    number: 4,
    title: "Teacher workspace",
    intro:
      "The teacher workspace holds everything a subject teacher does for the classes they handle: the class list, the gradebook, grade locking, attendance and confidential anecdotal records. Class advisers have an additional chapter of their own, because the advisory screens go beyond teaching.",
    screens: [
      {
        fig: "4.1",
        image: "teacher/overview",
        title: "Dashboard",
        objective:
          "The dashboard is the first thing you see after signing in. It answers one question quickly: what needs my attention today?",
        bullets: [
          "Read the risk mix and the students-by-risk-factor panels to see how many of your advisees are flagged, and by what.",
          "Follow the at-risk detection and attendance charts day by day.",
          "Use the needs-attention list on the right, which can be reordered by dragging, to keep the most urgent work at the top.",
          "Use the quick actions in the top bar: enter grades, take attendance, chat with Bama, or open V-Room.",
        ],
        note:
          "The dashboard follows the school year and term chosen in Settings. If the numbers look like the wrong term, open Settings and check the term card before anything else. A newly started term legitimately shows empty panels until grades and attendance are recorded.",
      },
      {
        fig: "4.2",
        image: "teacher/classes",
        title: "My classes",
        objective:
          "My classes is your weekly timetable. It shows the classes you actually meet, period by period and day by day, taken from the timetable the administrator publishes.",
        bullets: [
          "Read the week at a glance: each block names the subject, the section and the grade level.",
          "Find today quickly — the current day and its column are highlighted.",
          "Open a class block to work with that section.",
          "Note the period times and the lunch break, which come from the school-day configuration.",
        ],
        note:
          "Classes appear only after the administrator publishes the section timetable with your name on it, so an empty week means the grid has not been published yet, not that you have no load. The first time your desk needs a class, Zentra asks you to link the teacher code printed beside your name — one link covers every term of the same school year.",
      },
      {
        fig: "4.3",
        image: "teacher/grading",
        title: "Gradebook",
        objective:
          "The gradebook is where you record written work, performance tasks and exams, and where Zentra computes each learner's grade for the term.",
        bullets: [
          "Find the subject card for the class you are grading. Each card shows the section, grade level, how many learners are graded, and whether encoding is still in progress.",
          "Choose Open gradebook to work on that subject.",
          "In the gradebook, choose a component: written work, performance task or exam.",
          "Add an assessment, then type each learner's score. Blank rows simply mean the work has not been scored yet.",
          "Watch the computed grade update as scores are entered. Zentra applies the DepEd transmutation and the subject's weights for you.",
          "Enter the teacher's remarks where they are needed before the grading period closes.",
        ],
        note:
          "If a subject carries both regular and ADM assessments, learners under an approved ADM arrangement are graded only from ADM assessments and everyone else only from regular ones. Scores entered in the wrong pool are refused, which protects both sets of grades.",
      },
      {
        fig: "4.4",
        image: "teacher/lock-grades",
        title: "Lock grades",
        objective:
          "Locking is the last step of grading. It tells the rest of the school that the grades for that class are finished and may be used on report cards, the SF10 and the records desks' final list.",
        bullets: [
          "Switch between the Subjects tab (the classes you teach) and the Advisees tab (the learners in your advisory section).",
          "Read each class card: how many finals are locked, how many are computed, and how many are ready to lock.",
          "Use the learner table to see, learner by learner, how many subjects are graded and how many are locked.",
          "Choose Open gradebook to finish a class, then lock it from there once every learner is computed.",
        ],
        note:
          "The subject teacher's lock is the final step; there is no separate adviser approval. Anything that depends on final grades — SF10 auto-fill, the records desk's finals list, honour-roll computation — treats a locked grade as final, so lock only when the class is truly complete. Unlocking is possible for a genuine correction, and Zentra records who unlocked, when, and why.",
      },
      {
        fig: "4.5",
        image: "teacher/attendance",
        title: "Attendance",
        objective:
          "This is the daily attendance desk. It lays out the week's actual class slots, and tapping a slot opens that class's attendance sheet for that date.",
        bullets: [
          "Find the class in the weekly grid: each block names the subject, the section and the grade level.",
          "Tap a slot to open its attendance sheet, then mark each learner present, late, absent or excused.",
          "Save the sheet and follow its status. The dots under the grid mean draft, submitted and approved.",
          "Reopen a sheet to correct it while the class is still open.",
        ],
        note:
          "Weekends, future dates, declared no-class days and Philippine holidays are refused, so a wrong date cannot create bad attendance. Any sheet that is never recorded is filled in automatically as absent by the automatic sweep; open the sheet and correct it if the class did meet. Learners under a signed ADM arrangement are exempt from seat-time attendance, and the sheet says so instead of accepting marks.",
      },
      {
        fig: "4.6",
        image: "teacher/overview/students",
        title: "Student list",
        objective:
          "The student list starts one level above the learners: it shows every class you are connected to, as a card, and opens the learner list for whichever card you choose.",
        bullets: [
          "Read each card: how many learners it holds, the grade level, the section, and whether it is your advisory section or a subject class.",
          "Click a card to open that class's list of learners.",
          "Open a learner from the list to reach their records.",
          "Use it when a learner asks about a class that is not the one you are currently grading.",
        ],
      },
      {
        fig: "4.7",
        image: "teacher/overview/reports",
        title: "Teaching reports",
        objective:
          "This screen turns the term's class records into one readable report: your load, your learners' average and attendance, the spread of final grades, and the records and referrals you filed.",
        bullets: [
          "Read the strip at the top for your load: subject assignments, sections, grade levels and your teacher code.",
          "Read the summary tiles for class average, attendance, assessments graded and high-risk learners.",
          "Use the DepEd band chart to see how final grades are spread, and the case panel to see your anecdotal records and referrals for the term.",
          "Choose Generate interpretation when you want a short written article for a conference or a file.",
          "Scroll to class performance for each class's completion, average, pass rate and attendance.",
        ],
      },
      {
        fig: "4.8",
        image: "teacher/anecdotal",
        title: "Anecdotal records",
        objective:
          "This is the adviser's board of filed anecdotal records. Each card is a learner's confidential record file, labelled by category, so the adviser can see at a glance who has an active file and in what area.",
        bullets: [
          "Filter with the category tabs — anecdotal, bullying, academic, attendance, health — each with its count for the term.",
          "Search folders by learner name.",
          "Open a folder card to read that learner's records.",
          "Use the pencil and trash icons to edit or remove a record, and Archive records for files that are no longer active.",
          "Choose Chat with Bama to file a brand new record conversationally.",
        ],
        note:
          "A record marked Signed carries the adviser's signature; editing the text clears that signature, because the content changed after signing. Deleting is a soft delete: the record is hidden but recoverable, and it cannot be deleted while a referral depends on it. Anecdotal records are confidential — learners do not see them, and other teachers do not see them by default.",
      },
      {
        fig: "4.9",
        image: "teacher/anecdotal/folders",
        title: "Record folders",
        objective:
          "Record folders is the plain folder view of the same confidential files: one folder for each learner who has a filed record. It is the quickest way to reach a single learner's repository.",
        bullets: [
          "Choose the learner's folder to open their repository of records.",
          "Read the records in order and compare what different staff observed over the term.",
          "Add a record from inside the folder, or return to the filing chat to write a new one.",
          "Print a folder or a single record when a case conference needs a paper copy.",
        ],
        note:
          "Only learners with at least one filed record have a folder. If a learner is missing, no record has been filed for them yet.",
      },
      {
        fig: "4.10",
        image: "teacher/v-room",
        title: "V-Room",
        objective:
          "V-Room is a visual classroom. Each learner appears at a desk, coloured by their attendance status, so an adviser can read the whole room at a glance instead of scanning a list.",
        bullets: [
          "Pick a date and choose whether to read the daily sheet or one subject's sheet.",
          "Read the room colours: present, late, excused, absent, or not yet marked.",
          "Open a single room full screen for a class discussion or a quick check.",
          "Use the counters to compare how many learners were present in each class.",
        ],
        note:
          "V-Room shows the attendance already recorded — it does not replace the attendance sheet. This screen is available to class advisers, because it works from their own section.",
      },
      {
        fig: "4.11",
        image: "teacher/chat",
        title: "Chat with Bama",
        objective:
          "Bama is the adviser's guided assistant. It walks you through three jobs that are easier as a conversation than as a form: writing an anecdotal record, asking for SF10 access, and running the SF10 auto-fill.",
        bullets: [
          "Choose Anecdotal record and pick the learner. Answer Bama's questions one at a time: what happened, where, what you recommend, how the learner is doing in class, and their attendance.",
          "Review the draft Bama prepares, edit anything you disagree with, and save it as a normal anecdotal record.",
          "Choose SF10 access to file a read-access request for a learner or the section.",
          "Choose SF10 auto-fill to copy the section's locked grades into the learners' SF10 forms.",
          "Start another chat at any time with New chat; old chats stay in the list on the left, grouped by type.",
        ],
        note:
          "Bama drafts; you decide. Nothing is saved until you confirm, and the saved record carries your name. Auto-fill only uses locked grades, and it never overwrites a released form.",
      },
      {
        fig: "4.12",
        image: "teacher/settings",
        title: "Settings",
        objective:
          "Settings holds the personal choices that shape your whole desk: your profile, the school year and term you are working in, and your appearance and security options.",
        bullets: [
          "Review your name, contact details and teacher code.",
          "Pick the school year and term the desk should follow.",
          "Choose whether your section data may be shared with the principal's dashboards when you are an adviser.",
          "Change your password or sign out of other sessions.",
        ],
        note:
          "The term card is the most useful setting on the page. Nearly every list on the desk inherits it, so a wrong term looks like missing data everywhere.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 5 */
  {
    number: 5,
    title: "Class adviser desk",
    intro:
      "An adviser looks after one section as a whole: its roster, its attendance, its academics, and everything that happens when a learner in that section needs help. These screens appear in the same teacher workspace, in the Advisory group of the menu.",
    screens: [
      {
        fig: "5.1",
        image: "teacher/advisory/list",
        title: "Advisory list",
        objective:
          "The advisory list is the adviser's home board: every learner in the section, with the three signals that normally prompt a conversation — risk level, attendance and general average.",
        bullets: [
          "Read the row for each learner: risk level, attendance rate, general average and how many anecdotal records are on file.",
          "Filter with the risk tabs — all learners, low, moderate or high — or search by name or LRN.",
          "Choose the eye action at the end of a row to open that learner's insight panel, which pulls their live risk details into one drawer.",
          "Use Add student, the pencil and the trash icons to manage the roster, and Archive for learners who have left the section.",
        ],
        note:
          "Risk is computed live, not overnight, so a learner flagged this morning appears without waiting for the nightly update. Removing a learner only hides them from your advisory list; it does not delete the account.",
      },
      {
        fig: "5.2",
        image: "teacher/advisory/attendance",
        title: "Advisory attendance",
        objective:
          "This screen summarises how regularly the section attends, so an adviser can spot a learner whose absences are becoming a pattern before the term is lost.",
        bullets: [
          "Read each learner's present rate, then the meetups behind it — how many classes they attended out of how many were held.",
          "Check the subjects column to see how many of the learner's subjects already carry attendance marks.",
          "Use the search box to find one learner quickly.",
          "Choose the eye action to open a learner's detail, then follow up with a call, a note, or an anecdotal record.",
        ],
        note:
          "Attendance is judged per subject for the term, not by a single sheet, so a learner is not penalised for classes they never had. Learners under an approved ADM arrangement are exempt and will not be flagged for seat-time absence.",
      },
      {
        fig: "5.3",
        image: "teacher/advisory/academics",
        title: "Advisory academics",
        objective:
          "This screen shows each advisee's academic standing for the term: their general average and how much of their subject load has been graded, so the adviser can see who is failing and where grading is simply unfinished.",
        bullets: [
          "Read each learner's general average beside their risk level.",
          "Check the subjects column — for example 5 of 8 with grades — to tell a poor average from a class that has not been graded yet.",
          "Use the search box to find one learner quickly.",
          "Choose the eye action to open a learner's detail, then raise a concern with the subject teacher when a class is far behind.",
        ],
        note:
          "A learner showing no grades is not failing; it means the teachers have not finished entering scores for the term. Compare the average with the graded-subject count before drawing a conclusion.",
      },
      {
        fig: "5.4",
        image: "teacher/advisory/referrals",
        title: "Referrals",
        objective:
          "This board follows every referral the adviser filed for a learner: what happened after filing, who is handling it, and whether the case is still open.",
        bullets: [
          "Read each case's current status and the desk that owns it now.",
          "Open a case to follow its timeline of triage, sessions and notes.",
          "File a new referral when an anecdotal record needs escalation.",
          "Watch for cases that are waiting on you, such as one returned for more information.",
        ],
        note:
          "A learner can hold only one live referral of the same kind in a term. If Zentra refuses a new referral, an earlier case of that kind is still open — open it and continue there instead of filing a duplicate. A case that is effectively finished does not block you.",
      },
      {
        fig: "5.5",
        image: "teacher/advisory/interventions",
        title: "Interventions",
        objective:
          "Interventions shows the support the school is giving your advisees. The adviser sees the whole picture — who was flagged, what factors triggered it, and whether guidance has acted — without editing any of it.",
        bullets: [
          "Read each row: the learner, their risk level, and the factors behind it, such as academic, attendance or anecdotal.",
          "Check the pipeline column to see whether guidance has a plan, and the sessions column for how many sessions are booked and done.",
          "Read the flagged column to see how long the learner has been waiting for support.",
          "Search by advisee, LRN or section, and open the eye action for the full case detail.",
        ],
        note:
          "This board is read-only: guidance owns the plan and the sessions. Learners marked No plan yet are shown on purpose, because an unplanned detection is the one an adviser may need to raise. A learner rings an alert sound once when newly detected and stays quiet while guidance works the case.",
      },
      {
        fig: "5.6",
        image: "teacher/advisory/adm-cases",
        title: "ADM cases",
        objective:
          "ADM cases is the adviser's monitoring board for learners in the section who are in the Alternative Delivery Mode. It shows each case's stage and how far the learner has got through the modules issued to them.",
        bullets: [
          "Read the case list: the learner, their ADM stage and their module progress, for example 3 of 6 modules.",
          "Search by learner, LRN, section or stage.",
          "Open a case to reach its full workspace — meetings, forms, devices and modules.",
          "Use the ADM overview panel on the right to see how many cases are live, how many are signed by the principal, how many modules are in and how many devices are out.",
          "Choose New referral when a new learner needs to be assessed for ADM.",
        ],
        note:
          "A learner is exempt from seat-time attendance only after the principal signs the case. Until then, keep marking attendance normally. The overview counts every advisee in ADM monitoring for the school year, so a case from an earlier term still appears and still opens from a later term's board.",
      },
      {
        fig: "5.7",
        image: "teacher/advisory/modules",
        title: "Advisory modules",
        objective:
          "Advisers release schoolwork to the whole section and collect it here. It is the adviser's own version of the module system that learners see.",
        bullets: [
          "Create a module with a title, instructions, a due date and any attachment.",
          "Release it to the section. Every learner in the section sees it on their module screen.",
          "Follow the aggregate status to see how much of the section has submitted.",
          "Open the per-learner table to check individual submissions, including links, files and physical outputs.",
        ],
        note:
          "Modules belong to the term they were released in; switching terms shows that term's modules. Work submitted as a physical output is recorded by the adviser, not by the learner.",
      },
      {
        fig: "5.8",
        image: "teacher/advisory/sf10-access",
        title: "SF10 access",
        objective:
          "An adviser needs the learners' permanent records (SF10) for auto-fill and for parent conferences, but those records belong to the records desk. This screen is how the adviser asks for access, and sees exactly what was granted.",
        bullets: [
          "Request access for the section, or for a single learner, with a short reason.",
          "Follow the request's status while the records desk reviews it.",
          "Once approved, open the records that were granted and use them for auto-fill or printing.",
          "Check the list of approved learners before running an auto-fill, so nothing is skipped silently.",
        ],
        note:
          "Access is granted per learner, and a grant does not expire with the term. A whole-section approval covers the learners on that section's roster. If a learner has no SF10 on file, the desk reports it missing rather than creating one.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 6 */
  {
    number: 6,
    title: "Guidance counsellor desk",
    intro:
      "The guidance desk is where learner welfare is coordinated: at-risk learners, referrals, interventions, counselling sessions, and the confidential records behind them. Most of what happens elsewhere in the school arrives here as a case to be handled.",
    screens: [
      {
        fig: "6.1",
        image: "guidance/overview",
        title: "Overview",
        objective:
          "Guidance overview is a command centre. It puts the caseload, the risk picture and the detection flow on one screen so a counsellor can decide what to open first.",
        bullets: [
          "Read the six-figure strip across the top: cases referred to you, high-risk students, open interventions, pending counselling, pending ADM and ADM hand-offs.",
          "Use the grade-level table to see which grades and sections carry the most at-risk learners, with the most common risk level.",
          "Review the risk level, risk factor and at-risk-by-grade boards below the table.",
          "Choose Generate interpretation for a short written summary of the caseload.",
          "Click through any row or figure to jump into the matching queue.",
        ],
      },
      {
        fig: "6.2",
        image: "guidance/alerts",
        title: "Alerts",
        objective:
          "Alerts is one working list of everything that needs a counsellor's attention, whether it came in as a referral or was created by the risk engine, with the age of each case shown so nothing is left waiting silently.",
        bullets: [
          "Filter by case type: all, ADM, counselling or intervention.",
          "Search by learner or case detail.",
          "Read each row's status (no action yet, needs action, done) and risk level, and how long ago it was referred.",
          "Open a row with the arrow to work the case, book a session or record the outcome.",
          "Choose Create referral to start a new case directly from this board.",
        ],
        note:
          "The guidance and nurse desks share this board, so the columns and buttons match. A learner can hold only one live referral of the same kind in a term, which keeps duplicates off the board.",
      },
      {
        fig: "6.3",
        image: "guidance/schedule",
        title: "Schedule",
        objective:
          "The schedule is a month calendar of every session booked by the desk: counselling sessions, clinic sessions and ADM meetings.",
        bullets: [
          "Move between months with the arrows.",
          "Read each day's bookings, coloured by the kind of session.",
          "Click a day to see that date's sessions in a side panel and open the related case.",
          "Watch the note at the bottom for declared no-class days, which affect when sessions can be booked.",
        ],
      },
      {
        fig: "6.4",
        image: "guidance/interventions",
        title: "Interventions",
        objective:
          "Interventions is the working queue for learners the risk engine has flagged. Each card is a case: the learner, the factors that flagged them, and the plan of support.",
        bullets: [
          "Open a case and confirm the factors before writing a plan.",
          "Record the plan, assign follow-ups, and book counselling sessions.",
          "Complete sessions and record the outcome.",
          "Close the case when the support has actually happened — the system expects completed sessions, not an empty close.",
        ],
        note:
          "A learner's card can move through several sessions and reviews. The board refreshes itself when the case changes, so a booking made here appears immediately on the adviser's monitor.",
      },
      {
        fig: "6.5",
        image: "guidance/interventions-insights",
        title: "Intervention insights",
        objective:
          "This screen looks at interventions over time rather than one case at a time, so the counsellor can see what is working and where cases are stalling.",
        bullets: [
          "Read the monthly trend of cases opened and resolved.",
          "Compare success across risk levels and grade levels.",
          "Review which kinds of session are used most.",
          "Use the section-by-outcome view to see which sections need a different approach.",
        ],
        note:
          "A case counts as resolved when its last completed session has happened; the system has no separate closing date, so the last session is the record of success.",
      },
      {
        fig: "6.6",
        image: "guidance/referrals/adm",
        title: "ADM cases",
        objective:
          "ADM cases reach guidance when a learner's circumstances call for the Alternative Delivery Mode. Guidance reviews, endorses and follows the case through its stages.",
        bullets: [
          "Review the cases routed to guidance and their current stage.",
          "Endorse a case or return it with a clear reason.",
          "Book the parent conference, clinic visit or home visit the case needs.",
          "Keep the timeline — the parent meeting, the documents, the certification — up to date.",
        ],
        note:
          "Endorsing a case notifies the adviser and the coordinator, and their desks ring a distinct sound. Rejecting also notifies them; it never closes silently.",
      },
      {
        fig: "6.7",
        image: "guidance/referrals/counseling",
        title: "Counselling cases",
        objective:
          "This queue holds the referrals that are specifically for counselling: concerns about a learner's wellbeing, behaviour or home situation that a teacher or adviser has escalated.",
        bullets: [
          "Triage the case: accept it, escalate it, or reassign it to the nurse or another counsellor.",
          "Record notes as the case develops; every note is visible on the timeline.",
          "Book sessions, attach documents, and keep the case's status accurate.",
          "Close the case after at least one completed session, with the outcome recorded.",
        ],
        note:
          "Confidentiality is enforced by the system, not only by policy. Counselling detail is visible on this desk; the principal sees that a case exists and its status, without the sensitive write-ups.",
      },
      {
        fig: "6.8",
        image: "guidance/anecdotal",
        title: "Anecdotal records",
        objective:
          "Guidance reads the anecdotal records that teachers and advisers have filed and referred, so the earliest observations are available when a case is opened.",
        bullets: [
          "Browse the referred records for the term.",
          "Open a record to read the full observation and its history.",
          "Use the records to understand a pattern across teachers and subjects.",
          "Print or attach the relevant records to a case when it moves to a formal stage.",
        ],
        note:
          "Only records actually routed to guidance appear here; unreferred filings stay in the teacher's folder. The desk never edits a teacher's observation — it reads and uses it.",
      },
      {
        fig: "6.9",
        image: "guidance/session-documents",
        title: "Session documents",
        objective:
          "Every session can carry documents: counselling notes, consent forms, clinic reports. This screen is the library of those files, independent of which case they came from.",
        bullets: [
          "Search the library by learner, case or date.",
          "Open a document to read or download it.",
          "Upload new documents against the case they belong to.",
          "Use the library when you need a file for a conference and cannot remember which case it was filed under.",
        ],
      },
      {
        fig: "6.10",
        image: "guidance/risk/heatmap",
        title: "Attendance and academic heatmap",
        objective:
          "The heatmap crosses attendance against academic standing per section, which makes it obvious where a whole class, rather than a single learner, is struggling.",
        bullets: [
          "Read each section's cell for the balance of attendance and average.",
          "Compare sections within a grade level.",
          "Open a section to see the learners behind the colour.",
          "Use it to plan a group intervention instead of one case at a time.",
        ],
      },
      {
        fig: "6.11",
        image: "guidance/risk/behavioral",
        title: "Anecdotal signal feed",
        objective:
          "This screen shows the anecdotal side of risk: the categories teachers are filing, and which records were routed to guidance. It is the evidence behind the anecdotal risk flag.",
        bullets: [
          "Read the category counts for the term.",
          "Scan the feed of referred filings, newest first.",
          "Filter by category to see, for example, every attendance-related observation.",
          "Follow a record into its case when it has been escalated.",
        ],
      },
      {
        fig: "6.12",
        image: "guidance/reports",
        title: "Referrals report",
        objective:
          "The referrals report summarises case volume, status and outcomes for the term, which is what a counsellor needs for a conference, a case audit or the school's own reporting.",
        bullets: [
          "Choose the term you want reported.",
          "Read the counts by status and by kind of concern.",
          "Review how many cases were resolved, dismissed or are still open.",
          "Print or export the report for the principal or for the guidance file.",
        ],
      },
      {
        fig: "6.13",
        image: "guidance/settings",
        title: "Settings",
        objective:
          "The guidance Settings page holds the counsellor's profile, the school year and term the desk follows, and the account security options.",
        bullets: [
          "Review your profile details.",
          "Pick the school year and term for the desk.",
          "Change the appearance if the default is hard to read on your screen.",
          "Update your password when needed.",
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ 7 */
  {
    number: 7,
    title: "School nurse desk",
    intro:
      "The clinic desk handles the health side of learner welfare: clinic visits, health records, the ADM health consultation, and the clinic cases that arrive as referrals.",
    screens: [
      {
        fig: "7.1",
        image: "nurse/overview",
        title: "Overview",
        objective:
          "The nurse overview shows what the clinic is dealing with today: how many learners were seen, which cases are open, and what needs a follow-up.",
        bullets: [
          "Read the day's clinic activity.",
          "Scan the open cases and the learners waiting for a follow-up.",
          "Jump into the clinic matters board for a full list.",
          "Watch for ADM cases that need the health consultation.",
        ],
      },
      {
        fig: "7.2",
        image: "nurse/alerts",
        title: "Alerts",
        objective:
          "The clinic alerts board uses the same working board as guidance, scoped to health cases, so the nurse can triage and book sessions with the same familiar tools.",
        bullets: [
          "Work the board in card or table view.",
          "Open a case drawer to read the referral and the learner's history.",
          "Book, reschedule or cancel a clinic session.",
          "Mark a session done once the learner has been seen.",
        ],
        note:
          "A case that is withdrawn by the teacher who filed it leaves this board and plays the cancelled-referral sound once, so a dropped case is never mistaken for a new one.",
      },
      {
        fig: "7.3",
        image: "nurse/schedule",
        title: "Schedule",
        objective:
          "The clinic schedule is a month calendar of clinic sessions, ADM consultations and ADM meetings the nurse is invited to.",
        bullets: [
          "Move between months and read each day's bookings.",
          "Click a day to list its sessions and open the related case.",
          "Check the no-class-day note before agreeing to a booking.",
          "Use the track colours to tell clinic work from ADM work.",
        ],
      },
      {
        fig: "7.4",
        image: "nurse/referrals/adm",
        title: "ADM cases",
        objective:
          "When an ADM case needs health input, it appears on this board. The nurse reviews the learner's health situation and records the consultation.",
        bullets: [
          "Review the cases that name the nurse as consult reviewer.",
          "Record the consultation and any findings that matter for the learner's programme.",
          "Book a clinic session when the learner needs to be seen in person.",
          "Endorse or reject the case with a clear reason, so the adviser and coordinator know what happened.",
        ],
        note:
          "Rejecting an ADM case is a decision with consequences for the learner, so the system always asks for a reason and always notifies the adviser.",
      },
      {
        fig: "7.5",
        image: "nurse/referrals/clinic",
        title: "Clinic matters",
        objective:
          "Clinic matters holds the referrals sent to the clinic by teachers, advisers and guidance: a learner who was unwell, injured, or whose health is affecting attendance.",
        bullets: [
          "Triage each case on arrival.",
          "Record the visit, the complaint, and what was done.",
          "Attach documents such as a parent's note or a medical certificate.",
          "Close the case when the learner no longer needs clinic follow-up.",
        ],
      },
      {
        fig: "7.6",
        image: "nurse/health-records",
        title: "Health records",
        objective:
          "Health records is the learner's clinical history in the clinic: every visit, whether it came from a referral or a walk-in.",
        bullets: [
          "Search for a learner and read their visit history.",
          "Record a walk-in visit that was never a referral.",
          "Review what was treated and who attended.",
          "Use the history when a learner returns with a recurring complaint.",
        ],
        note:
          "Health records are confidential. They are kept on the clinic desk and are not shown to teachers or learners elsewhere in the system.",
      },
      {
        fig: "7.7",
        image: "nurse/reports",
        title: "Referrals report",
        objective:
          "The clinic's referrals report summarises how many learners were referred, what for, and how the cases ended, which is what the school needs for its health reporting.",
        bullets: [
          "Read the case counts for the term.",
          "See the balance of resolved, dismissed and still-open cases.",
          "Review the learners whose health is affecting their schooling.",
          "Print or export the report for the school's records.",
        ],
      },
      {
        fig: "7.8",
        image: "nurse/settings",
        title: "Settings",
        objective:
          "The nurse Settings page holds your profile, the working school year and term, appearance and account security.",
        bullets: [
          "Review your profile details.",
          "Pick the school year and term for the desk.",
          "Adjust appearance for readability.",
          "Change your password when needed.",
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ 8 */
  {
    number: 8,
    title: "ADM coordinator desk",
    intro:
      "The ADM coordinator manages the Alternative Delivery Mode pipeline from the first case meeting to the learner's completion: parents, home visits, documents, devices and modules.",
    screens: [
      {
        fig: "8.1",
        image: "coordinator/overview",
        title: "Overview",
        objective:
          "The coordinator overview shows the state of the whole ADM pipeline: how many cases are open, where they sit, and what is waiting on the coordinator today.",
        bullets: [
          "Read the pipeline counts by stage.",
          "See which cases are ready for certification and which are waiting on the principal.",
          "Check the enrolled learners and their modules.",
          "Open a case straight from the summary.",
        ],
      },
      {
        fig: "8.2",
        image: "coordinator/referrals",
        title: "ADM cases",
        objective:
          "This is the coordinator's case queue. Each case is a learner being assessed for, or already following, the ADM programme.",
        bullets: [
          "Open a case and read its history: the referral, the consultation, the parent meeting and the home visit.",
          "Book parent meetings and record who was invited and what was agreed.",
          "Record home visitations with their findings and attachments.",
          "Certify the case when the requirements are complete, which sends it to the principal.",
        ],
        note:
          "Certification is a promise that the case is complete. If the principal returns a case, it comes back to certification with the reason attached, and the coordinator must resolve it before re-certifying.",
      },
      {
        fig: "8.3",
        image: "coordinator/enrolled",
        title: "Enrolled learners",
        objective:
          "This screen tracks the learners already approved under ADM: their modules, their progress and their completion.",
        bullets: [
          "See each enrolled learner and the stage of their programme.",
          "Open a learner to review modules, submissions and devices.",
          "Follow progress until the case reaches completion.",
          "Escalate a learner who has stopped submitting.",
        ],
        note:
          "An approved learner is exempt from seat-time attendance. That exemption is switched on by the principal's signature and switched off if the case is returned.",
      },
      {
        fig: "8.4",
        image: "coordinator/files",
        title: "Files and forms",
        objective:
          "Every ADM case produces paperwork: consent forms, agreements, certifications and the principal's signed approval. This screen keeps them together.",
        bullets: [
          "Browse the documents attached to each case.",
          "Upload a new form against the case it belongs to.",
          "Check which documents are still missing before certifying.",
          "Download or print a complete file for a conference.",
        ],
      },
      {
        fig: "8.5",
        image: "coordinator/devices",
        title: "Devices",
        objective:
          "Some ADM learners are issued a device so they can study from home. This screen records what was issued, to whom, and when it came back.",
        bullets: [
          "See which devices are issued and to which learner.",
          "Record a new issue with its date and identifying number.",
          "Record a return or a replacement.",
          "Use the list when a device needs to be recovered.",
        ],
      },
      {
        fig: "8.6",
        image: "coordinator/settings",
        title: "Settings",
        objective:
          "The coordinator Settings page holds your profile, the working school year and term, appearance and account security.",
        bullets: [
          "Review your profile details.",
          "Pick the school year and term for the desk.",
          "Adjust appearance for readability.",
          "Change your password when needed.",
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ 9 */
  {
    number: 9,
    title: "Records desks: record keeper and registrar",
    intro:
      "The record keeper and the registrar run the same desk for different grade bands: the record keeper looks after Grades 7 to 10, the registrar after Grades 11 and 12. The screens are identical — the pictures in this chapter are from the record keeper's desk and apply equally to the registrar's.",
    screens: [
      {
        fig: "9.1",
        image: "record-keeper/overview",
        title: "Overview",
        objective:
          "The records overview is the desk's attention board: records waiting for review, access requests awaiting a decision, and locked final grades waiting to be used.",
        bullets: [
          "Read the attention deck to see what is waiting on the desk.",
          "Check the grade panel for the band's latest finals.",
          "Review outgoing and incoming access requests.",
          "Follow the records ledger to the SF10 record you need.",
        ],
      },
      {
        fig: "9.2",
        image: "record-keeper/final-grades",
        title: "Final grades",
        objective:
          "Final grades collects the locked grades that teachers have submitted for the band. It is the records desk's view of what is final for the term.",
        bullets: [
          "Filter by section, subject or status.",
          "Check that a class is locked before treating its grades as final.",
          "Open a subject to see the per-learner grades and remarks.",
          "Flag anything that looks wrong back to the teacher who owns the class.",
        ],
        note:
          "The desk does not edit grades; teachers own them. A correction has to come from the teacher's gradebook, which keeps the audit trail honest.",
      },
      {
        fig: "9.3",
        image: "record-keeper/adviser-access",
        title: "Adviser access requests",
        objective:
          "Advisers need to see SF10 records to run auto-fill and prepare conferences, but the records themselves belong to this desk. This screen is where access is granted.",
        bullets: [
          "Read each request: who asked, for which learners, and why.",
          "Approve the whole request, approve a single learner, or decline with a reason.",
          "Review the grants already in force.",
          "Grant only what the request actually needs.",
        ],
        note:
          "A grant is tied to the learner, not to the term, and a whole-request approval covers that section's roster. The adviser's desk rings a distinct sound when access is granted, so they know without refreshing.",
      },
      {
        fig: "9.4",
        image: "record-keeper/sf10",
        title: "SF10 records",
        objective:
          "SF10 records is the index of the band's permanent learner records: which learners have a form, what state it is in, and where the file is.",
        bullets: [
          "Search by learner name or LRN.",
          "Read each record's status: unverified, verified, validated or released.",
          "Open a record to work on it or to read its versions.",
          "Start a new record by uploading an existing form.",
        ],
        note:
          "A record is keyed by the learner's LRN, not by their account, so a learner the school has never given a login can still have a record. One open record exists per learner per desk; older released forms move to the vault.",
      },
      {
        fig: "9.5",
        image: "record-keeper/sf10/review",
        title: "SF10 review",
        objective:
          "This queue holds the records that need a human decision: new uploads to check, records that came back from a teacher's auto-fill, and forms waiting to be released.",
        bullets: [
          "Open each record and compare the captured details with the uploaded form.",
          "Correct anything the scan read wrongly.",
          "Verify the record, then validate it when the details are certain.",
          "Release the record when it is ready to become the official form.",
        ],
        note:
          "Releasing is the serious step: a released record is never rewritten. If grades must be added for a new school year, the system carries the released form forward into a new record and leaves the vault copy untouched.",
      },
      {
        fig: "9.6",
        image: "record-keeper/sf10/vault",
        title: "SF10 vault",
        objective:
          "The vault holds released SF10 forms — the official, finished copies kept for the school's records.",
        bullets: [
          "Browse the released forms for the band.",
          "Open a form to read it or print a copy.",
          "Check when it was released and who released it.",
          "Compare a vault copy with the working record when a question arises about a grade.",
        ],
      },
      {
        fig: "9.7",
        image: "record-keeper/sf10/upload",
        title: "Upload SF10",
        objective:
          "This screen brings a paper or scanned SF10 into the system. Zentra reads the form, matches the learner by LRN, and files it for review.",
        bullets: [
          "Choose the learner's existing form file, or a clear photo of it.",
          "Let the system read the form and match the learner's LRN.",
          "Review what was captured before saving.",
          "Save the record, then continue in SF10 review.",
        ],
        note:
          "The upload never creates a learner account and never rewrites learner details. If the LRN cannot be read, the form is refused rather than filed against the wrong learner. A form for a learner the school has never enrolled is stored and matched later.",
      },
      {
        fig: "9.8",
        image: "record-keeper/academics",
        title: "Subjects",
        objective:
          "This screen lists the subjects taught in the band, with the grade levels they belong to, so records staff know what a form's rows should contain.",
        bullets: [
          "Read the subject list per grade level.",
          "Check the subject names used on SF10 forms.",
          "Confirm which subjects are core and which are specialised, for senior high forms.",
          "Use it when reviewing a form whose subject rows look wrong.",
        ],
      },
      {
        fig: "9.9",
        image: "record-keeper/settings",
        title: "Settings",
        objective:
          "The records Settings page holds your profile, the working school year and term, appearance and account security.",
        bullets: [
          "Review your profile details.",
          "Pick the school year and term for the desk.",
          "Adjust appearance for readability.",
          "Change your password when needed.",
        ],
      },
    ],
    blocksAfter: [
      {
        type: "h3",
        text: "The grade band rule",
      },
      {
        type: "p",
        text: "The two desks split the school by grade band. A record keeper works on Grades 7 to 10; a registrar works on Grades 11 and 12. The system enforces this, so a record from the other band will answer that you do not have access. That answer is normal — it is not a fault, and it does not need reporting.",
      },
    ],
  },

  /* ------------------------------------------------------------------ 10 */
  {
    number: 10,
    title: "Principal desk",
    intro:
      "The principal's desk is for oversight rather than data entry. It shows how the school is doing academically, how attendance is holding up, where risk is concentrated, and which ADM cases are waiting on a signature.",
    screens: [
      {
        fig: "10.1",
        image: "principal/overview",
        title: "Overview",
        objective:
          "The overview gathers the school's health into one page: enrolment, attendance, academic standing, risk and ADM activity for the selected term.",
        bullets: [
          "Read the summary strip for the term's key numbers.",
          "See which sections and grade levels are slipping.",
          "Follow a chart into the detailed board behind it.",
          "Use it before a management meeting or a conference with the division office.",
        ],
        note:
          "The principal sees school-wide figures and the fact that a confidential case exists, but not the counselling and health write-ups. That boundary is deliberate.",
      },
      {
        fig: "10.2",
        image: "principal/academics",
        title: "Academics",
        objective:
          "This screen gives the principal a read-only view of the school's academic structure: sections, subjects, advisers and teaching assignments.",
        bullets: [
          "Review which sections exist for the school year and who advises each one.",
          "See the subjects taught at each grade level.",
          "Check which teacher is assigned to which class.",
          "Open a section to see its learner count and timetable.",
        ],
        note:
          "Sections, subjects and timetables are created and published by the system administrator. The principal's view is for checking, not for editing.",
      },
      {
        fig: "10.3",
        image: "principal/academics/assign",
        title: "Advisory board",
        objective:
          "The advisory board shows each section as a card, with its adviser, its size and its term status, so the principal can see the shape of the school at a glance.",
        bullets: [
          "Scan the cards and filter them by status.",
          "Search for a section by name or grade.",
          "Open a card to read the section's details.",
          "Compare sections of the same grade level.",
        ],
      },
      {
        fig: "10.4",
        image: "principal/academics/schedule",
        title: "Timetable",
        objective:
          "The timetable shows the published section grids: which subject meets when, in which room, with which teacher.",
        bullets: [
          "Pick a section to see its week.",
          "Read the published grid, which the administrator maintains.",
          "Check for clashes or gaps before approving a change with the administrator.",
          "Use it when a teacher or a parent asks about a class schedule.",
        ],
      },
      {
        fig: "10.5",
        image: "principal/risk",
        title: "Risk monitoring",
        objective:
          "This board shows live risk across the school. A principal can focus on a level, a factor or a section and every chart below follows.",
        bullets: [
          "Read the distribution of low, moderate and high risk learners.",
          "Focus a level to see which learners sit there.",
          "Compare sections to see where risk concentrates.",
          "Follow a section into its learners and their interventions.",
        ],
        note:
          "Risk is defined by the school's own rules: a subject average below 75, attendance below 80 percent, or at least one anecdotal record. The figures are live, so they can differ from an older printed report.",
      },
      {
        fig: "10.6",
        image: "principal/risk/students",
        title: "At-risk learners",
        objective:
          "This list names the learners currently flagged, with the factors behind each flag, so the principal can see the individuals behind the numbers.",
        bullets: [
          "Filter by risk level, grade or section.",
          "Read each learner's factors and their current support.",
          "Open a learner to see their risk history.",
          "Check whether a flagged learner already has an intervention.",
        ],
        note:
          "This list only includes sections whose adviser has agreed to share learner data. A section missing from the board is a sharing setting, not a data error.",
      },
      {
        fig: "10.7",
        image: "principal/risk/heatmaps/attendance",
        title: "Attendance heatmap",
        objective:
          "The attendance heatmap shows the daily present share per section for the term, which makes slipping attendance visible as a pattern rather than a single bad day.",
        bullets: [
          "Read each section's row across the term.",
          "Spot the sections below 80 percent attendance.",
          "Open a section for its per-learner table.",
          "Compare the same section across terms.",
        ],
      },
      {
        fig: "10.8",
        image: "principal/risk/heatmaps/academics",
        title: "Academic heatmap",
        objective:
          "The academic heatmap shows where grades are below 75, which sections are slipping, and where grades are still missing.",
        bullets: [
          "Read the section averages for the term.",
          "Pick a subject in the trend chart to rank its sections.",
          "Highlight a needs-attention row to see it in context.",
          "Follow a section into the learners who are failing.",
        ],
        note:
          "Missing grades appear as a gap on purpose: an unsubmitted class should look unfinished, not average.",
      },
      {
        fig: "10.9",
        image: "principal/risk/heatmaps/records",
        title: "Anecdotal heatmap",
        objective:
          "This board shows where anecdotal records are being filed, by section and category, which reveals behaviour and wellbeing patterns across the school.",
        bullets: [
          "Read the record counts by section.",
          "Compare categories across grade levels.",
          "Open a section to see the learners with active records.",
          "Use it to decide where guidance support is needed most.",
        ],
        note:
          "The principal sees that records exist and which category they fall in, not the confidential text of the observation.",
      },
      {
        fig: "10.10",
        image: "principal/risk/interventions",
        title: "Interventions",
        objective:
          "This screen summarises the support the school is providing to at-risk learners, and whether those cases are moving.",
        bullets: [
          "Read how many cases are open, in follow-up or completed.",
          "Compare the caseload across grade levels.",
          "Check for learners who were flagged but have no plan yet.",
          "Raise a case with guidance when support is overdue.",
        ],
      },
      {
        fig: "10.11",
        image: "principal/adm/referrals/all",
        title: "ADM referrals",
        objective:
          "This list shows every ADM referral in the school and where each one stands, so the principal can see the pipeline before cases reach the signature stage.",
        bullets: [
          "Filter by stage or grade level.",
          "Open a case to read its history and documents.",
          "See which cases are certified and waiting for approval.",
          "Follow up with the coordinator on a case that has stalled.",
        ],
      },
      {
        fig: "10.12",
        image: "principal/adm",
        title: "ADM report and approvals",
        objective:
          "This is where the principal approves or returns certified ADM cases, and where the term's ADM figures are reported.",
        bullets: [
          "Open a certified case and review its documents and history.",
          "Sign to approve. Your saved signature is applied to the case.",
          "Return a case with a reason if something is missing or wrong.",
          "Read the report figures for the term.",
        ],
        note:
          "Approval requires a drawn signature saved in Settings first; without one the system asks you to add it. Approving switches on the learner's attendance exemption. A returned case goes back to the coordinator and stays in the returned lane until it is certified again.",
      },
      {
        fig: "10.13",
        image: "principal/honor-roll",
        title: "Honor roll",
        objective:
          "The honour roll is computed live from the term's grades, so the ranking reflects the grades as they stand rather than a list prepared weeks earlier.",
        bullets: [
          "Read the ranked list for the term.",
          "Check each learner's average and the subjects behind it.",
          "Filter by grade level to prepare an awarding list.",
          "Print the list for a ceremony or a bulletin.",
        ],
        note:
          "Only locked grades count as final, so an award list prepared before a class is locked will change once that teacher finishes.",
      },
      {
        fig: "10.14",
        image: "principal/settings",
        title: "Settings",
        objective:
          "The principal Settings page holds your profile, your signature, the school-wide scope the desk follows, and account security.",
        bullets: [
          "Review your profile and contact details.",
          "Save your drawn signature, which is reused on ADM approvals.",
          "Pick the school year and term for every principal page.",
          "Change your password when needed.",
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ 11 */
  {
    number: 11,
    title: "System administrator console",
    intro:
      "The administrator keeps the school's structure and accounts in order: school years, sections, subjects, timetables, staff and learner accounts, no-class days, and the audit log. This console has its own sign-in and is not reachable from the staff site.",
    screens: [
      {
        fig: "11.1",
        image: "admin/overview",
        title: "Overview",
        objective:
          "The administrator overview shows who is using Zentra right now and what the school's activity looks like, which is the fastest way to notice a problem or confirm a rollout.",
        bullets: [
          "See active users in the last few minutes on the presence globe.",
          "Read sign-in activity by role for the day.",
          "Check the account counts and pending approvals.",
          "Jump into the area that needs attention.",
        ],
      },
      {
        fig: "11.2",
        image: "admin/academics/schedule",
        title: "Schedule board",
        objective:
          "The schedule board is the control room for the school timetable. From here the administrator prepares a term's grids, edits drafts, and publishes them.",
        bullets: [
          "Choose the school year and term you are preparing.",
          "Open a section to work on its grid.",
          "Keep work as a draft until it is right.",
          "Publish when the grid is final, which makes it visible to teachers and principals.",
        ],
        note:
          "Teachers see only published grids. Publishing is the moment a class becomes real for grading and attendance, so publish deliberately.",
      },
      {
        fig: "11.3",
        image: "admin/academics/schedule/timetable",
        title: "Timetable grid",
        objective:
          "The timetable grid is where a section's week is actually laid out: subjects, teachers, rooms and periods.",
        bullets: [
          "Drag or add entries into the periods of the week.",
          "Assign the subject and the teacher for each entry.",
          "Use the conflict check before saving.",
          "Save the draft and return to the board when the week is complete.",
        ],
      },
      {
        fig: "11.4",
        image: "admin/academics/schedule/sections",
        title: "Sections",
        objective:
          "Sections are the class groups learners belong to and advisers look after. The administrator creates them, names them and assigns their adviser.",
        bullets: [
          "Create a section with its name, grade level and school year.",
          "Assign an adviser from the staff list.",
          "Review how many learners each section currently holds.",
          "Prepare sections for a future school year before it opens.",
        ],
      },
      {
        fig: "11.5",
        image: "admin/academics/schedule/subjects",
        title: "Subjects",
        objective:
          "The subject list is the catalogue the timetable and the gradebook draw from. Every subject taught needs an entry here.",
        bullets: [
          "Add a subject with its code, title and grade level.",
          "Set the category the records desks use on senior high forms.",
          "Review which subjects are in use this term.",
          "Retire a subject that is no longer taught.",
        ],
      },
      {
        fig: "11.6",
        image: "admin/academics/schedule/teachers",
        title: "Teachers",
        objective:
          "This screen lists the teaching staff available for timetable entries, so that a class can be assigned to a real person rather than a placeholder.",
        bullets: [
          "Search for a teacher by name or employee ID.",
          "See each teacher's current load for the term.",
          "Check whether a teacher already has a class in a given period.",
          "Assign the teacher to entries from the timetable grid.",
        ],
      },
      {
        fig: "11.7",
        image: "admin/academics/schedule/configure",
        title: "School-day configuration",
        objective:
          "The configuration screen defines the shape of a school day: how many periods there are, when the lunch break falls, and which periods count as morning and afternoon.",
        bullets: [
          "Set the number of periods and their times.",
          "Place the lunch break between periods.",
          "Confirm the day shape before building grids.",
          "Save, then apply it to the term.",
        ],
        note:
          "This configuration decides what counts as morning and afternoon for attendance and for partial no-class days, so change it only between terms.",
      },
      {
        fig: "11.8",
        image: "admin/academics/schedule/school-year",
        title: "School years and terms",
        objective:
          "School years and terms are the backbone of the whole system. This screen creates them, dates them and decides which one is active.",
        bullets: [
          "Create a school year and its three terms, with start and end dates.",
          "Set the active school year for the school.",
          "Prepare a future year without making it active.",
          "Repair a term whose dates were entered wrongly.",
        ],
        note:
          "The active school year decides what most desks show by default. Selecting an older or future year is allowed and is the correct way to prepare or review it — the system does not override your choice.",
      },
      {
        fig: "11.9",
        image: "admin/academics/schedule/publish",
        title: "Publish",
        objective:
          "Publishing is the step that turns a prepared timetable into the live one teachers and principals work from.",
        bullets: [
          "Review the sections ready to publish.",
          "Check that each grid has no unresolved conflict.",
          "Publish the term's grids.",
          "Confirm on the teachers' desks that their classes appear.",
        ],
        note:
          "Publishing does not issue teacher verification codes; those are separate. If a teacher sees no classes after publishing, check the teacher's name on the grid first.",
      },
      {
        fig: "11.10",
        image: "admin/attendance/no-class-days",
        title: "No-class days",
        objective:
          "Declaring a no-class day keeps it out of attendance and out of the attendance rates, so a suspension or a holiday does not look like mass absence.",
        bullets: [
          "Add a date and say whether the whole day or only part of it has no classes.",
          "Give the reason, for example a holiday, a typhoon, or a school event.",
          "Check the list of declared days for the term.",
          "Remove a declaration that was added by mistake.",
        ],
        note:
          "Attendance submission is refused on a declared no-class day, and the day is excluded from rates and from the automatic absence sweep.",
      },
      {
        fig: "11.11",
        image: "admin/users",
        title: "User accounts",
        objective:
          "This is the directory of every live account in the school, with its role and status, and the place to suspend an account that should not be used.",
        bullets: [
          "Search by name, email or role.",
          "Read each account's role and current status.",
          "Suspend an account that must be stopped immediately.",
          "Restore an account once the reason is resolved.",
        ],
        note:
          "Suspending takes effect at once and requires signing in again. The administrator role itself cannot be created from this console, which prevents accidental extra administrators.",
      },
      {
        fig: "11.12",
        image: "admin/users/pending",
        title: "Pending approvals",
        objective:
          "Every self-registered account waits here. The administrator is the only person who approves learners, parents and teachers.",
        bullets: [
          "Work the lanes: learners, parents and teachers.",
          "Open a request and check the details against the school's records.",
          "For learners, confirm the LRN matches the right person.",
          "Approve or reject. An approved account becomes active and can sign in.",
        ],
        note:
          "Rejecting is not permanent: the person can be asked to register again with correct details. Approving a learner creates the profile the desks rely on, so check the LRN before approving.",
      },
      {
        fig: "11.13",
        image: "admin/users/create",
        title: "Create account",
        objective:
          "Not everyone registers themselves. This screen creates accounts directly for staff, teachers, learners and parents, which is how most staff accounts come into being.",
        bullets: [
          "Choose the role you are creating.",
          "Fill in the required details: name, email, employee ID for staff, or LRN and grade level for learners.",
          "Link a parent to their children by LRN when creating a parent account.",
          "Save. The account is active at once, because the administrator is the approver.",
        ],
      },
      {
        fig: "11.14",
        image: "admin/audit",
        title: "Audit log",
        objective:
          "The audit log records the actions that matter: who changed a grade, who released a record, who approved a case, who suspended an account.",
        bullets: [
          "Filter by person, action or date.",
          "Read the summary strip first to see the shape of the activity.",
          "Open an entry to see what changed and when.",
          "Use it to answer a question about a disputed change.",
        ],
      },
      {
        fig: "11.15",
        image: "admin/settings",
        title: "Settings",
        objective:
          "The administrator Settings page holds the console's own preferences, including the school year and term the console follows.",
        bullets: [
          "Review the administrator profile.",
          "Pick the school year and term for the console.",
          "Adjust appearance for readability.",
          "Change the administrator password when needed.",
        ],
      },
    ],
  },

  /* ------------------------------------------------------------------ 12 */
  {
    number: 12,
    title: "Everyday tasks and troubleshooting",
    intro:
      "This chapter is the quick reference. It lists the tasks people ask about most often, and the plain answers to the messages that appear most often.",
    blocks: [
      {
        type: "h3",
        text: "Common tasks and where they live",
      },
      {
        type: "ul",
        items: [
          "Hand in schoolwork — learner desk, My modules.",
          "Enter scores for a class — teacher workspace, Gradebook.",
          "Finish a class for the term — teacher workspace, Lock grades.",
          "Take the day's attendance — teacher workspace, Attendance.",
          "Write a confidential observation — teacher workspace, Anecdotal records.",
          "Ask guidance for help with a learner — teacher workspace, Anecdotal, then refer.",
          "Follow a learner's advisory progress — class adviser desk, Advisory list.",
          "Triage a referral — guidance desk, Counselling cases or Alerts.",
          "Book a counselling session — guidance desk, Alerts or Interventions.",
          "Record a clinic visit — nurse desk, Health records.",
          "Certify an ADM case — coordinator desk, ADM cases.",
          "Approve an ADM case — principal desk, ADM report and approvals.",
          "Grant an adviser access to SF10 — records desk, Adviser access requests.",
          "Release an SF10 form — records desk, SF10 review.",
          "Approve a new account — administrator console, Pending approvals.",
          "Declare a no-class day — administrator console, No-class days.",
          "Publish a timetable — administrator console, Schedule board, then Publish.",
        ],
      },
      {
        type: "h3",
        text: "When something does not work",
      },
      {
        type: "ul",
        items: [
          "The screen says my account is pending — the administrator has not approved it yet. Approval is not done by your teacher, adviser or records desk.",
          "I was sent to an error page — your session ended. Sign in again; if it happens repeatedly, tell the administrator.",
          "The page shows the wrong term — open Settings and check the term card. Teachers, advisers and staff desks all follow it.",
          "A learner is missing from my list — check the section and term, and remember that a learner on the roster without an account is still a learner, just without a login.",
          "I cannot close a referral — at least one session must be completed first.",
          "I cannot approve an ADM case — save a drawn signature in Settings first.",
          "A module is not visible to a learner — it has not been released to their section, or it belongs to another term.",
          "I get forbidden on a records page — the record belongs to the other grade band. That is the band rule working.",
          "A change appears a few seconds late — lists refresh on their own within seconds. Wait briefly, or open the screen again.",
          "I hear no sound alerts — click once anywhere on the page. Browsers block sound until the page has been interacted with.",
          "The grade I entered did not change the average — check that the assessment belongs to the right component and that the learner's other scores are entered.",
          "The SF10 auto-fill skipped a learner — the adviser has no access grant for that learner, or no SF10 record exists for them yet.",
        ],
      },
      {
        type: "h3",
        text: "Who owns what",
      },
      {
        type: "ul",
        items: [
          "Grades belong to the subject teacher. The adviser and the records desks can read them, not change them.",
          "Attendance belongs to the subject teacher or adviser who met the class.",
          "Anecdotal records belong to the person who filed them; guidance reads the ones referred to it.",
          "Referrals belong to the desk they were sent to, which decides their outcome.",
          "Interventions belong to guidance.",
          "SF10 records belong to the records desk for the learner's grade band.",
          "ADM cases belong to the coordinator, and are approved by the principal.",
          "Sections, subjects, timetables, school years and accounts belong to the administrator.",
        ],
      },
      {
        type: "h3",
        text: "If you still need help",
      },
      {
        type: "p",
        text: "Write down three things before you ask: the name of the screen, the learner or case you were working on, and the time it happened. With those three details the administrator can find the exact moment in the audit log and tell you what happened. That is much faster than describing the problem from memory.",
      },
    ],
  },
];
