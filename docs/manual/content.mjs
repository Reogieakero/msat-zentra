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
        image: "teacher/referrals",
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
        image: "teacher/interventions",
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
        image: "teacher/adm-cases",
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
        image: "teacher/modules",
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
        image: "teacher/sf10-access",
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
          "Interventions is the working board for learners the risk engine has flagged. Each card is a case: the learner, their risk level, the state of the support, and how long they have been waiting.",
        bullets: [
          "Search a student by name, then narrow with the chips: All, No action yet, Booked session, Session done, Follow-up session, Done, Discontinued and No longer at risk — each shows its count.",
          "Read a card: the learner, risk level and whether it is an Intervention or Follow-up; then Sessions completed, Booked, Live in (in progress) and Detected (how long since flagged, with a next-step note).",
          "Open a card to write the plan, assign follow-ups and book counselling sessions.",
          "Complete sessions and record the outcome; a learner who drops out of High or Moderate risk moves to No longer at risk.",
        ],
        note:
          "A learner's card can move through several sessions and reviews. The board refreshes itself when the case changes, so a booking made here appears immediately on the adviser's monitor.",
      },
      {
        fig: "6.5",
        image: "guidance/interventions-insights",
        title: "Intervention insights",
        objective:
          "This screen looks at interventions over time rather than one case at a time, so the counsellor can see what is working and where cases are stalling for the selected term.",
        bullets: [
          "Read the four tiles: Follow-ups this term (ongoing, resolved, unresolved), Intervention success rate, Avg. time to resolution (from triage to the last completed session) and Session completion.",
          "Read the Pipeline trend chart — monthly follow-ups opened vs. resolved and counseling sessions held — with its 'What it means' note, and Sessions by type to see how the term's sessions were delivered.",
          "Compare Success by risk level (closed vs. open follow-ups) and Success by grade (which grade levels resolve their cases).",
          "Read the section-by-outcome heatmap at the bottom to see where a different approach is needed.",
        ],
        note:
          "A case counts as resolved when its last completed session has happened; the system has no separate closing date, so the last session is the record of success.",
      },
      {
        fig: "6.6",
        image: "guidance/referrals/adm",
        title: "ADM cases",
        objective:
          "ADM Cases is the queue of referrals sent to guidance — or picked up from the risk engine — each with the concern behind it, its sessions and its status.",
        bullets: [
          "Filter with the chips: All cases, Needs review, Endorse, Follow-up, Book session, Reject and Cancelled — each shows its count — or search with Search ADM cases.",
          "Read each row: the Concern badge (for example Bullying or Attendance), Learner and LRN, Grade & section, Sessions (done / booked), Status (Needs action, Done) and how long ago it was Referred.",
          "Open a row with the arrow at the right to review the case, book a session or move it to the next stage.",
          "Endorse a case to bring the ADM coordinator in, or reject it with a clear reason.",
        ],
        note:
          "Endorsing a case notifies the adviser and the coordinator, and their desks ring a distinct sound. Rejecting also notifies them; it never closes silently.",
      },
      {
        fig: "6.7",
        image: "guidance/referrals/counseling",
        title: "Counselling cases",
        objective:
          "Counselling Cases is the queue of referrals sent specifically to the counsellor: concerns about a learner's wellbeing, behaviour or home situation that a teacher or adviser has escalated.",
        bullets: [
          "Search the queue with Search counseling cases, or open a card to work the case.",
          "Triage the case: accept it, escalate it, or reassign it to the nurse or another counsellor.",
          "Record notes as the case develops; every note is visible on the timeline.",
          "Book sessions, attach documents and keep the case's status accurate; close it after at least one completed session, with the outcome recorded.",
        ],
        note:
          "When the queue is empty it says so plainly: 'No referrals found. New cases sent to you by advisers will appear here.' Confidentiality is enforced by the system, not only by policy — counselling detail is visible on this desk, while the principal sees that a case exists and its status, without the sensitive write-ups.",
      },
      {
        fig: "6.8",
        image: "guidance/anecdotal",
        title: "Anecdotal records",
        objective:
          "Anecdotal Records is the wall of learners whose anecdotal observations have been sent to guidance, shown as a folder card each so the desk can see which cases are still pending and which have been endorsed.",
        bullets: [
          "Filter with the chips: All types, ADM consultation or Counseling, or search with Search student, LRN, observer.",
          "Read the top of each card: the concern category (for example Bullying or Attendance) and its status badge (Pending or Endorsed).",
          "Read the learner's name, LRN, Grade level and Section; the folder colour reflects the status.",
          "Click a folder card to open the learner's anecdotal record file.",
        ],
        note:
          "Only records actually routed to guidance appear here; unreferred filings stay in the teacher's folder. The desk never edits a teacher's observation — it reads and uses it.",
      },
      {
        fig: "6.9",
        image: "guidance/session-documents",
        title: "Session documents",
        objective:
          "Session Documents is the library of pictures attached to counselling sessions — on referrals or interventions — gathered in one place, independent of which case they came from.",
        bullets: [
          "When nothing has been attached yet the page says so: 'No session files yet. Images attached to counselling sessions — on referrals or interventions — will appear here.'",
          "Once files exist, open a document to read or download it.",
          "Upload new documents from the session they belong to on the case desk.",
          "Use the library when you need a file for a conference and cannot remember which case it was filed under.",
        ],
      },
      {
        fig: "6.10",
        image: "guidance/risk/heatmap",
        title: "Attendance and academic heatmap",
        objective:
          "The Attendance × Academic Heatmap is a live section-by-risk matrix: which factor trips in each section, and how many flagged students each section carries for the selected term.",
        bullets: [
          "Read the summary line under the title — for example 'Academic 1 · Attendance 1 · Anecdotal 6 flagged students across 12 sections' — where darker cells mean more students.",
          "Read Flagged students by factor: each row is a section, each column a factor (Academic, Attendance, Anecdotal) with the total flagged count under the heading; darker cells mean more students.",
          "Use Full cohort by level below the matrix to see the sections' full enrolled cohort.",
          "Use Back to risk watch or At-risk queue at the top right to switch to the other risk boards.",
        ],
        note:
          "This is a live board for the selected term: factor columns count flagged students, while the level columns cover the full enrolled cohort.",
      },
      {
        fig: "6.11",
        image: "guidance/risk/records",
        title: "Anecdotal records",
        objective:
          "This live board shows the anecdotal side of risk: the categories of records referred to guidance and the individual filings behind the anecdotal risk flag (one or more referred reports).",
        bullets: [
          "Read the header — 'Live · 5 referred' — and the subtitle: Live category flags and counts from filings referred to guidance.",
          "Read Referred filings by category: a donut with counts and shares for Attendance, Bullying, Academic, Anecdotal and Health, plus the summary note underneath.",
          "Scroll to Anecdotal signal feed and filter with the Category dropdown or search by student, LRN or section.",
          "Read each card — learner, LRN, category badge, section, grade, observed by, referred by, date filed, confidentiality, status badge and Open referral — to open the case. Cards show category and tier rows, no clinical text.",
        ],
        note:
          "Only records an adviser routed to guidance appear here. Unreferred filings never appear on this board.",
      },
      {
        fig: "6.12",
        image: "guidance/reports",
        title: "Referrals report",
        objective:
          "The Referrals Report turns the term's referral and risk data into a briefing: how many cases sit on the desk, how long they wait and how many were endorsed to ADM.",
        bullets: [
          "Read the four tiles: Referrals on your desk, Awaiting action, Avg. waiting time and ADM endorsement rate.",
          "Choose Generate interpretation under Caseload Interpretation for a short written summary of the term.",
          "Read the charts — Cases by category, Referred actions (a donut of needs review vs endorsed) and Referrals over time for the last 12 weeks — each with a 'What it means' note.",
          "Check Waiting bottlenecks for the longest and average response, and Recommended actions for the next steps to take.",
        ],
      },
      {
        fig: "6.13",
        image: "guidance/settings",
        title: "Settings",
        objective:
          "General Settings holds the counsellor's profile, the school year and term the desk follows, appearance and account security.",
        bullets: [
          "In Profile, change the Display name and pick your mascot from the grid — your mascot shows across your workspace.",
          "Scroll to Term & school year to pick the school year and term the desk follows.",
          "Use the side tabs for appearance, profile details and password or account security.",
          "Choose Save on a card after changing it.",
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
          "The nurse overview is the clinic's daily picture: how many cases still need review, how many sessions are booked, how many were endorsed to the ADM coordinator, and how the caseload is spread.",
        bullets: [
          "Read the five tiles across the top: needs review, booked sessions, endorsed to ADM, follow-ups and completed.",
          "Use Case load to see referred cases per day over the last 14 days.",
          "Read Caseload by status and the Clinic matters / ADM cases panels to see where the desk's work sits.",
          "Check Waiting time for the longest-waiting cases so nothing is left unattended.",
        ],
      },
      {
        fig: "7.2",
        image: "nurse/alerts",
        title: "Alerts",
        objective:
          "The clinic alerts board uses the same working board as guidance, scoped to health cases, so the nurse can triage and book sessions with the same familiar tools.",
        bullets: [
          "Filter with All, ADM or Clinic to see one kind of case at a time.",
          "Search by learner or case detail.",
          "Open a case with the arrow to read the referral and the learner's history.",
          "Book, reschedule or cancel a clinic session and mark it done once the learner has been seen.",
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
          "Move between months with the chevrons and click a date to list its bookings.",
          "Use the legend colours to tell Clinic sessions, ADM cases and ADM meetings apart.",
          "Reschedule a booked session right from the day panel, or open its case desk for notes, outcomes and cancellation.",
          "Cancelled bookings stay crossed out until the month ends, so a dropped slot is visible at a glance.",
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
          "Search clinic cases by learner or detail to find one quickly.",
          "Open a case with its arrow to triage it and record the visit, complaint and what was done.",
          "Attach documents such as a parent's note or a medical certificate.",
          "Close the case once the learner no longer needs clinic follow-up.",
        ],
        note:
          "Each term starts with an empty board; a case appears here as soon as a teacher, adviser or guidance refers it to the clinic.",
      },
      {
        fig: "7.6",
        image: "nurse/health-records",
        title: "Health records",
        objective:
          "Health records is the learner's clinical history in the clinic: every visit, whether it came from a referral or a walk-in.",
        bullets: [
          "Each card is one learner's record, gathered once a clinic session is finished or a case is resolved.",
          "Open a card to read the visits, complaints and care given.",
          "Use the history when a learner returns with a recurring complaint.",
        ],
        note:
          "Health records are confidential. They stay on the clinic desk and are not shown to teachers or learners elsewhere in the system. A learner has no card until at least one clinic session is completed.",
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
          "The coordinator overview shows the state of the whole ADM pipeline: what needs attention, what is referred to you, what is certified, what awaits the principal and how many learners are enrolled.",
        bullets: [
          "Read the five tiles across the top: needs attention, referred to me, certifications issued, awaiting principal and active enrolled.",
          "Review Endorsements - last 30 days to see ADM cases the clinic or guidance endorsed to you, day by day.",
          "Use Needs you next to see consultation hand-offs waiting for the learner profile; switch between Grid and Table or choose See all.",
          "Choose Open queue to jump into the ADM cases board.",
        ],
      },
      {
        fig: "8.2",
        image: "coordinator/referrals",
        title: "ADM cases",
        objective:
          "This is the coordinator's case queue: every ADM case endorsed by guidance or the clinic this school year, waiting for the coordinator to prepare it for the principal.",
        bullets: [
          "Open a case and read its history: the referral, the consultation, the parent meeting and the home visit.",
          "Book parent meetings and record who was invited and what was agreed.",
          "Record home visitations with their findings and attachments.",
          "Certify the case when the requirements are complete, which sends it to the principal.",
        ],
        note:
          "The queue covers the whole school year. Certification is a promise that the case is complete; if the principal returns a case, it comes back to certification with the reason attached, and the coordinator must resolve it before re-certifying.",
      },
      {
        fig: "8.3",
        image: "coordinator/enrolled",
        title: "Enrolled learners",
        objective:
          "Enrolled learners shows every learner under live ADM monitoring this school year, with a count of their submitted modules on the left and a monitoring report on the right.",
        bullets: [
          "Search by learner, LRN, grade or section, then open a row to see its progress.",
          "Read each row's monitoring status — for example In progress — and module count, such as 2/6 modules.",
          "Use the report tiles for Learners, Monitoring, Complete and Modules, with the percentage of modules submitted.",
          "Check Latest enrollees for who was approved most recently.",
        ],
        note:
          "An approved learner is exempt from seat-time attendance. That exemption is switched on by the principal's signature and switched off if the case is returned.",
      },
      {
        fig: "8.4",
        image: "coordinator/files",
        title: "Files",
        objective:
          "Files is the coordinator's monitoring register: one row per ADM learner showing their eligibility, the status of their file and who signed it off, with the finished file ready to open.",
        bullets: [
          "Filter with All, Prepared, Awaiting, Needs revision or Approved to see files at each stage.",
          "Search by student, LRN or grade, or type into the quick search box.",
          "Read each row: grade, eligibility, status and signatory — for example Approved, Signed by the principal.",
          "Choose View file to open the learner's monitoring report.",
        ],
        note:
          "The Prepared column shows a dash until the file has been prepared; once a file is approved it is the signed document the school keeps on record.",
      },
      {
        fig: "8.5",
        image: "coordinator/devices",
        title: "Devices",
        objective:
          "Some ADM learners are issued a learning tablet so they can study from home. This screen records which device each learner holds, its serial number and when it was issued.",
        bullets: [
          "Filter with All, Issued or Returned, or search by serial, student or LRN.",
          "Read each card: the learner, grade, device model and serial number, stage and issue date.",
          "Choose Issue device when a learner receives a new tablet.",
          "Choose Record return when a device comes back.",
        ],
        note:
          "Each card carries one tablet's serial number, so the register doubles as the recovery list if a learner leaves the programme.",
      },
      {
        fig: "8.6",
        image: "coordinator/settings",
        title: "Settings",
        objective:
          "General Settings holds your profile, the school year and term the desk follows, appearance and account security.",
        bullets: [
          "In Profile, change the Display name and pick your mascot from the grid — your mascot shows across your workspace.",
          "Scroll to Term & school year to pick the school year and term the desk follows.",
          "Use the side tabs for appearance, profile details and password or account security.",
          "Choose Save on a card after changing it.",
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
          "The records overview is the desk's attention board: locked finals waiting for the desk, adviser access requests, SF10 records still to attach and enrolled learners with no SF10 on file.",
        bullets: [
          "Read the four tiles across the top: final grade approvals, adviser access, SF10 to attach and missing SF10.",
          "Compare students per grade level by switching between Roster, Sections and Subjects, then open a grade.",
          "Watch SF10 Access Requests over 7, 14 or 30 days and open the adviser access queue from the chart.",
          "Follow Latest SF10 Files Attached and the Records Health and Final Locked Grades panels to see the band's whole picture.",
        ],
      },
      {
        fig: "9.2",
        image: "record-keeper/final-grades",
        title: "Final grades",
        objective:
          "Final grades lists every learner in the band whose term grades are fully locked, with their general average and pass or fail remark, so the desk can confirm what is final.",
        bullets: [
          "Switch between All grades and a single grade level to narrow the list.",
          "Search by name, LRN or section.",
          "Read each row: student and LRN, grade, section, number of subjects, average (circled) and remark.",
          "Choose the eye action to open the learner's per-subject final grades.",
        ],
        note:
          "The desk does not edit grades; teachers own them. A correction has to come from the teacher's gradebook, which keeps the audit trail honest.",
      },
      {
        fig: "9.3",
        image: "record-keeper/adviser-access",
        title: "Adviser access requests",
        objective:
          "Advisers ask this desk for permission to use SF10 records. The workbench checks each requested learner: whether an SF10 exists, whether access can be granted, or whether the form must be reported missing.",
        bullets: [
          "Read the four tiles across the top: unchecked learners, approved, reported missing and total requested.",
          "Filter the workbench with All learners, Unchecked, Awaiting decision, Approved or Reported, or search by name, LRN, section or adviser.",
          "Read each row: learner and LRN, grade, section, adviser, SF10 record status and request status.",
          "Choose Check on a row — or Check requests up top — to process the request; the adviser is notified of the outcome.",
        ],
        note:
          "A grant is tied to the learner's LRN, not to the term. When a learner has no SF10 on file, the desk marks the request reported missing and the adviser is told, rather than granting access to nothing. The adviser's desk rings a distinct sound when access is granted, so they know without refreshing.",
      },
      {
        fig: "9.4",
        image: "record-keeper/sf10",
        title: "SF10 records",
        objective:
          "SF10 records is the desk's filing cabinet: every learner's form as a card, showing whether it is attached, available or released, with its file and version.",
        bullets: [
          "Read the four tiles across the top: attached, available (validated and ready to release), released, and total records.",
          "Filter with All, Attached, Available or Released, and search by name, LRN or section.",
          "Read each card: status badge, learner name and LRN, file name and version number.",
          "Choose Upload to file a new SF10 form, or open a card to inspect its versions.",
        ],
        note:
          "A record is keyed by the learner's LRN, not by their account, so a learner the school has never given a login can still have a record. One open record exists per learner per desk; older released forms move to the vault.",
      },
      {
        fig: "9.5",
        image: "record-keeper/sf10/review",
        title: "SF10 review",
        objective:
          "SF10 review is the pending queue for forms an adviser rendered with auto-fill. Each row is waiting for the desk to check it before it becomes available for release.",
        bullets: [
          "Read the pending counter at the top left to see how many renders await review.",
          "Search by name, LRN or section to find one learner.",
          "Read each row: learner, grade, section, version, subjects filled, who sent it, when, and its status.",
          "Open a row to compare the auto-filled form with the record, then approve or send it back.",
        ],
        note:
          "Adviser auto-fill renders land here automatically; nothing is waiting when the counter says 0 pending. Releasing is the serious step: a released record is never rewritten — for a new school year the system carries the released form forward into a new record and leaves the vault copy untouched.",
      },
      {
        fig: "9.6",
        image: "record-keeper/sf10/vault",
        title: "SF10 vault",
        objective:
          "The vault holds approved SF10 originals — the official, finished copies kept for the school's records. A form lands here the moment it is approved from the review desk.",
        bullets: [
          "Read the approved counter at the top left to see how many originals the vault holds.",
          "Search by name, LRN or section.",
          "Open an original to read it or print a copy.",
          "Compare a vault copy with the working record when a question arises about a grade.",
        ]
      },
      {
        fig: "9.7",
        image: "record-keeper/sf10/upload",
        title: "Upload SF10",
        objective:
          "This screen files SF10 forms on the desk: drag-and-drop a batch of PDF or XLSX files, and each one is read and stored under the LRN written on it.",
        bullets: [
          "Drag SF10 files onto the drop zone, or choose Add files or Browse to select many at once.",
          "Let the system read each file and file it under the learner's LRN.",
          "Open the folder to review the extracted subjects.",
          "Uploads keep running in the dock at the bottom of the screen even if you leave the page; watch them in Recently filed.",
        ],
        note:
          "The upload never creates a learner account and never rewrites learner details. A form for a learner the school has never given an account is still stored and matched later. One SF10 file exists per learner per desk — an upload never overwrites another desk's file.",
      },
      {
        fig: "9.8",
        image: "record-keeper/subjects",
        title: "Subjects",
        objective:
          "Subjects is the band's subject catalog: every subject offered in the band's grade levels, with how many learners take it and how many passed or failed, so records staff know what a form's rows should contain.",
        bullets: [
          "Read the band's grade tabs at the top (All and one tab per grade level in the band), each showing its subject count; filter by grade or search code, learning area or category.",
          "Read each row: subject name and code, grade, category (Core, with Offered beneath), learners Enrolled, Passed, Failed and an Outcome bar with a pass percentage.",
          "Choose the eye action on a row to open the subject and see every learner's filed final grade.",
          "Use it when reviewing a form whose subject rows look wrong.",
        ],
      },
      {
        fig: "9.9",
        image: "record-keeper/settings",
        title: "Settings",
        objective:
          "General Settings holds your profile, the school year and term the desk follows, appearance and account security.",
        bullets: [
          "In Profile, change the Display name and pick your mascot from the grid — the badge beside your name names your desk and grade band.",
          "Scroll to Term & school year to pick the school year and term the desk follows.",
          "Use the side tabs for appearance, profile details and password or account security.",
          "Choose Save on a card after changing it.",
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
          "The overview gathers the school's health into one page: enrolment, sections, staff, anecdotal records, risk and the term's watch items.",
        bullets: [
          "Read School at a glance for the eight school-wide figures: enrolled, sections, teachers, anecdotal records, at-risk learners, ADM referrals, attendance watch and honor roll qualifiers.",
          "Use School health interpretation with Generate interpretation to turn the term's figures into a short written summary for a meeting.",
          "Read the three charts: Risk at a glance (by factor), Students by risk level, and At-risk students by grade — each ends with a link into the detailed board.",
          "Watch the notes under each chart for the school's own reading of the figures.",
        ],
        note:
          "Only learners whose section adviser has turned on data sharing are counted here, so the totals can be smaller than the actual roll. The principal sees school-wide figures and that a confidential case exists, but not the counselling and health write-ups. That boundary is deliberate.",
      },
      {
        fig: "10.2",
        image: "principal/academics",
        title: "Academics",
        objective:
          "Academics shows the school's sections as cards. Where the adviser has shared learner data, the card shows the section's figures; where not, the card says the learner data is hidden.",
        bullets: [
          "Search for a section with Find a section.",
          "Read a shared section's card: learners, average, learners at risk and the passing bar, then choose View roster.",
          "A card marked Not shared says Learner data is hidden because the adviser has not turned on data sharing — choose Open section to see its structure.",
          "Compare sections side by side across grade levels.",
        ],
        note:
          "Sections, subjects and timetables are created and published by the system administrator. The principal's view is for checking, not for editing.",
      },
      {
        fig: "10.3",
        image: "principal/assigning",
        title: "Assigning",
        objective:
          "Assigning shows which sections have an adviser on record and which are still unassigned, along with the claim code each adviser uses to take their section.",
        bullets: [
          "Read the four tiles: sections, claimed, awaiting claim (code not used yet) and unassigned.",
          "Filter by grade level or search for a section, adviser or code.",
          "Read each card: adviser name, grade, claim status, counts of learners and subjects, and the claim code (copyable) — claimed cards also show the claim date.",
          "Unassigned cards carry no adviser; the claim code is what the school gives the adviser to claim the section themselves.",
        ],
        note:
          "The principal's Assigning page is read-only: advisers claim their sections with the code, and the administrator manages accounts and sections.",
      },
      {
        fig: "10.4",
        image: "principal/timetable",
        title: "Timetable",
        objective:
          "The timetable lists every section with its adviser, learner count, number of timetable slots and whether its grid has been published, so the principal can check the school's schedule at a glance.",
        bullets: [
          "Read each row: section and adviser, grade, learners, slots and timetable status.",
          "A Published badge means the administrator's grid is live; Empty grid means no slots have been set.",
          "Choose Open grid to see that section's week read-only.",
          "Use it when a teacher or a parent asks about a class schedule.",
        ],
        note:
          "Timetables are designed and published by the system administrator; the principal's view is read-only.",
      },
      {
        fig: "10.5",
        image: "principal/risk",
        title: "Risk monitoring",
        objective:
          "Risk Monitoring shows live risk signals across adviser-shared sections. Focus a level, factor or section and every board below follows.",
        bullets: [
          "Read Learners at risk and the weekly checkpoints line, then the Risk levels (High, Moderate, Low) and Risk factors (Academic, Attendance, Anecdotal) tiles.",
          "Click a risk level or a factor to focus the boards below it on that slice.",
          "Read Risk by Section and switch between Sections and Grade levels to see where risk concentrates.",
          "Follow the chart note into the at-risk learner board or choose Interventions for the case list.",
        ],
        note:
          "Risk is defined by the school's own rules: a subject average below 75, attendance below 80 percent, or at least one anecdotal record. The figures are live, so they can differ from an older printed report.",
      },
      {
        fig: "10.6",
        image: "principal/risk/students",
        title: "At-risk learners",
        objective:
          "At-Risk Learners explains who is flagged across adviser-shared sections and why, following the school's rules: a subject average below 75, attendance below 80 percent, or at least one anecdotal record.",
        bullets: [
          "Read Risk at a glance: learners at risk, high and moderate counts, sections included, and the most common driver for the term.",
          "Use Cohort composition and Flagged by to see the high/moderate split and how many learners each factor flags.",
          "Check Sections needing attention, then click a section to filter the learners table below.",
          "Use the Next steps links to jump to interventions, heatmaps, records and ADM referrals, and read the Section Factor Heatmap for per-section factor counts.",
        ],
        note:
          "This list only includes sections whose adviser has agreed to share learner data. A section missing from the board is a sharing setting, not a data error.",
      },
      {
        fig: "10.7",
        image: "principal/heatmap-attendance",
        title: "Attendance heatmap",
        objective:
          "The attendance heatmap shows the daily present share per section for the term, which makes slipping attendance visible as a pattern rather than a single bad day.",
        bullets: [
          "Read Attendance at a glance: sections tracked, sections below 80%, at-risk learners and the school average, with the term direction.",
          "Choose Generate interpretation for a short written summary of the term's attendance.",
          "In Subject Trends, read each section's daily bars — green present, red absent — and its overall attendance percentage.",
          "Open a section's row for its per-student table.",
        ],
        note:
          "Only sections whose adviser has turned on data sharing are counted. A learner counts as present only when marked present in every subject held that day.",
      },
      {
        fig: "10.8",
        image: "principal/heatmap-academics",
        title: "Academic heatmap",
        objective:
          "The academic heatmap shows where grades are below 75, which sections are slipping, and where grades are still missing.",
        bullets: [
          "Read Academics at a glance: students below 75, sections at risk and learners awaiting grades.",
          "Choose Generate interpretation for a short written summary of the term's academic picture.",
          "In Subject Trends, read one row per grade level: a bar per subject's average beside the grade average, with a dashed line at 75.",
          "Click a subject bar to rank its sections below, or a needs-attention row to highlight it.",
        ],
        note:
          "Missing grades appear as 'No graded records yet' rather than zero: an unsubmitted class should look unfinished, not failing.",
      },
      {
        fig: "10.9",
        image: "principal/heatmap-records",
        title: "Anecdotal records",
        objective:
          "This board shows where anecdotal records are being filed, by category and grade level, and which learners carry the heaviest record load for the term.",
        bullets: [
          "Read Records at a glance: records on file, learners tracked, high-severity records and filing days.",
          "Use Category breakdown to compare categories by load, record count and share, and pick a category to filter the list below.",
          "Check Needs attention for the heaviest record loads, then pick a learner to pull their records.",
          "Read Records by grade level and Records filed over time to see where and when records are being filed.",
        ],
        note:
          "The principal sees that records exist, their category and severity, not the confidential text of the observation.",
      },
      {
        fig: "10.10",
        image: "principal/interventions",
        title: "Interventions",
        objective:
          "Interventions is a live briefing on the learners guidance is supporting: who was flagged this term, who still has no session booked, and how long the longest wait has been.",
        bullets: [
          "Read the headline — for example '7 learners waiting on guidance' — and the four tiles: No session yet, In progress, Recovering and All cases.",
          "Search a learner by name, LRN or section, or filter by All levels, High, Moderate or Low.",
          "Use the Case spotlight to step through flagged learners: why the system flagged them, their grades to watch and how long they have waited.",
          "Read What the data says for plan coverage, what is driving the flags, sections carrying the load and waiting times, and use the select-to-filter links.",
        ],
      },
      {
        fig: "10.11",
        image: "principal/adm-referrals",
        title: "ADM referrals",
        objective:
          "Endorsed ADM Cases lists every certified ADM case in the school with its stage, eligibility, status and dates, including the ones awaiting the principal's signature.",
        bullets: [
          "Filter with All, Awaiting signature, Returned for revision or Signed.",
          "Search by name, LRN or ID.",
          "Read each row: learner, LRN, section and grade, stage, eligibility, status and the prepared/signed dates.",
          "Open a row to read the case's history and documents before deciding.",
        ],
      },
      {
        fig: "10.12",
        image: "principal/adm-report",
        title: "ADM report",
        objective:
          "The ADM report turns the school's ADM pipeline into a briefing: how many learners were referred, how many cases await the principal's signature, how many were signed and how the cases are spread across sections.",
        bullets: [
          "Read Key findings: total referred, awaiting your signature, signed this term and active cases.",
          "Choose Generate interpretation for a short written summary of the term's ADM picture.",
          "Read the charts: Cases by stage, Section distribution and Cases over time (last 12 weeks).",
          "Check Waiting bottlenecks for the longest and average waits, and Recommended actions for next steps.",
        ],
        note:
          "Use ADM Referrals to open an individual case and apply your signature to approve it, or return it with a reason.",
        note:
          "Approval requires a drawn signature saved in Settings first; without one the system asks you to add it. Approving switches on the learner's attendance exemption. A returned case goes back to the coordinator and stays in the returned lane until it is certified again.",
      },
      {
        fig: "10.13",
        image: "principal/honor-roll",
        title: "Honor roll",
        objective:
          "Honor Roll ranks the term's awardees — learners whose locked term general average is at least 90 with no subject below 80 — in a card for each qualifier.",
        bullets: [
          "Read the awardees count and the rule under the heading.",
          "Switch between All grades and a single grade level with the tabs, or filter students.",
          "Read each ranked card: placement (#1, #2 …), learner and LRN, section and grade, locked term average and the Advancing badge.",
          "Choose Export to download the list for a ceremony or bulletin.",
        ],
        note:
          "Counts only sections where the adviser shares student data, and only locked grades count as final — so an award list prepared before a class is locked will change once that teacher finishes.",
      },
      {
        fig: "10.14",
        image: "principal/settings",
        title: "Settings",
        objective:
          "General Settings holds your profile, your signature, the school-wide scope the desk follows, appearance and account security.",
        bullets: [
          "In Profile, change the Display name and pick your mascot from the grid — your mascot shows across your workspace.",
          "Save your drawn signature, which is reused on ADM approvals; without one the principal cannot approve a certified ADM case.",
          "Scroll to Term & school year to pick the school year and term every principal page follows, and use the side tabs for appearance, profile details and password or account security.",
          "Choose Save on a card after changing it.",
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
          "The administrator overview shows who is using Zentra right now — a live presence globe with sign-in activity — which is the fastest way to notice a problem or confirm a rollout.",
        bullets: [
          "Pick the school year and term in the top bar; every admin page follows it.",
          "Read Logins & sign-outs for the last 24 hours — counts for logins and sign-outs and the hourly curve — with the role colour legend.",
          "Use Latest logins and Latest sign-outs to see who signed in or out most recently, with role and time.",
          "Watch the presence globe for active users (the 'N active now' pill at the bottom); some markers are approximate when a session came from a private network.",
        ],
      },
      {
        fig: "11.2",
        image: "admin/schedule",
        title: "Schedule board",
        objective:
          "The schedule board is the control room for the school timetable. From here the administrator prepares a term's grids, sees which sections are published and opens each section's timetable.",
        bullets: [
          "Read the four tiles: sections, published (live for teachers), in draft and no slots.",
          "Filter by grade level or search for a section, adviser or code.",
          "Read each card: adviser, status, claim code, how many slots are published, and counts of slots, learners and subjects.",
          "Choose Open timetable to work on that section's grid; a Published card says Live for teachers.",
        ],
        note:
          "Teachers see only published grids. Publishing is the moment a class becomes real for grading and attendance, so publish deliberately.",
      },
      {
        fig: "11.3",
        image: "admin/timetable",
        title: "Timetable workspace",
        objective:
          "The timetable workspace lists every section with its adviser, learner count, number of timetable slots and whether its grid is published, and is where the grid is opened.",
        bullets: [
          "Read each row: section and adviser, grade, learners, slots and timetable status.",
          "A Published badge means the grid is live; Empty grid means no slots have been placed yet.",
          "Use New section, Add subject and Add teacher to set up the pieces a timetable needs.",
          "Choose Open grid to lay out or edit that section's timetable.",
        ],
      },
      {
        fig: "11.4",
        image: "admin/sections",
        title: "Sections",
        objective:
          "Sections are the class groups learners belong to and advisers look after. The administrator creates a section, hands its advisory code to the adviser who will claim it, and manages its timetable.",
        bullets: [
          "Choose Add section to create one for a grade level; filter by grade or search by section, adviser or code.",
          "Read each card: adviser, status (Claimed or Awaiting claim), the advisory code and counts of learners, slots and records.",
          "Share the advisory code with the adviser so they can claim the section — claimed cards name who claimed it and when.",
          "Use Open grid to work on its timetable; delete is offered only while a section holds no records.",
        ],
      },
      {
        fig: "11.5",
        image: "admin/subjects",
        title: "Subjects",
        objective:
          "The subject list is the catalogue the timetable and the gradebook draw from. Every subject taught needs an entry here.",
        bullets: [
          "Choose Add subject to add one; each subject is created for a grade level and becomes pickable on that grade's section timetables.",
          "Filter by grade or search by subject or code.",
          "Read each row: subject name, grade, category (Core or specialised), code and availability.",
          "Use the pencil or trash icons to edit or delete; subjects already in use show Locked and cannot be deleted.",
        ],
      },
      {
        fig: "11.6",
        image: "admin/teachers",
        title: "Teachers",
        objective:
          "Teachers is the shared list of teacher names every section timetable draws from — add the name once, then pick it in a slot.",
        bullets: [
          "Filter with All teachers, Name only or With account, or search by name or code.",
          "Read each row: teacher name, code, account status (Linked or Name only), timetable slots in use and availability.",
          "Use Add teacher to add a name; a name-only teacher can later be linked to an account.",
          "Teachers with slots show Locked; delete is offered only for names with no slots.",
        ],
      },
      {
        fig: "11.7",
        image: "admin/configure",
        title: "School-day configurations",
        objective:
          "Configure holds the school-day shape in use for the school year, plus any alternates kept ready — a shortened El Niño day, exam week, a half day — which can be switched when the times change.",
        bullets: [
          "If no configuration is saved yet, choose New configuration to set the start time, subject length, lunch and breaks.",
          "Once one exists, it is the shape every timetable, attendance slot and principal view for the year follows.",
          "Keep alternate shapes for special schedules and switch to them when needed.",
          "Save when the times are right.",
        ],
        note:
          "One shape is in use across the school year at a time. The configuration decides what counts as morning and afternoon for attendance and for partial no-class days, so change it only when the times really change.",
      },
      {
        fig: "11.8",
        image: "admin/school-year",
        title: "School years and terms",
        objective:
          "School years is the backbone of the whole system: each year is shown as a card with three terms, their dates and whether the year is in use.",
        bullets: [
          "Choose Add school year to create a year; each card shows its date range and how many of its three terms have dates set.",
          "Badges tell the year's state — In use, Year in use, Current, Locked — and whether it can be deleted.",
          "Use Set dates or Edit dates to fill in or correct the three terms; dates are set per term.",
          "Click a term to work on it — the whole desk follows the school year and term you pick. The footer names the term picked automatically from today's date when you have not picked one.",
        ],
        note:
          "The active school year decides what most desks show by default. Selecting an older or future year is allowed and is the correct way to prepare or review it — the system does not override your choice.",
      },
      {
        fig: "11.9",
        image: "admin/publish",
        title: "Publish",
        objective:
          "Publishing is the step that turns a prepared timetable into the live one: published grids are what teachers see in grading and attendance, while drafts stay private to this workspace.",
        bullets: [
          "Filter with All sections, Draft or Published, or search for a section, adviser or grade.",
          "Read each card: whether the grid is Published (Live for teachers - grading and attendance read this grid), has no slots yet, or is a working draft.",
          "Use Open grid to build or edit, then Publish on the card — or Publish all drafts / Unpublish all at the top right.",
          "Move a grid back to draft with Move to draft if it needs more work.",
        ],
        note:
          "Publishing does not issue teacher verification codes; those are separate. If a teacher sees no classes after publishing, check the teacher's name on the grid first.",
      },
      {
        fig: "11.10",
        image: "admin/no-class-days",
        title: "No-class days",
        objective:
          "No-Class Days is a month calendar for declaring days when classes are cancelled, whole day or partly, so they are kept out of attendance and attendance rates.",
        bullets: [
          "Move between months with the chevrons and click a date to declare it.",
          "Use the legend colours: Whole day, Morning or Afternoon — a half-day declaration cancels only that half of the schedule.",
          "Read the counter at the bottom right for how many days are declared this school year.",
          "Click a declared day to remove the declaration if it was added by mistake.",
        ],
        note:
          "A declared no-class day cancels its meetups: teachers cannot take attendance for them, attendance submission is refused, and the day is left out of attendance rates, risk checks and the automatic absence sweep.",
      },
      {
        fig: "11.11",
        image: "admin/users",
        title: "User accounts",
        objective:
          "User accounts is the directory of every live account in the school, with its role, status and creation date, and the place to suspend or restore access.",
        bullets: [
          "Read the four tiles: total accounts, active, suspended and pending approval.",
          "Filter with All accounts, Active or Suspended, or use Filter accounts to search by name, email or role.",
          "Read each row: account (name and email, with its mascot), role, status and the date it was created.",
          "Use Suspend to block an account at once; on a suspended account the button reads Restore. Choose Create account to add one directly.",
        ],
        note:
          "Suspending takes effect at once and the person must sign in again once restored. Pending sign-ups are reviewed on Pending Approvals, and the administrator role itself cannot be created from this console, which prevents accidental extra administrators.",
      },
      {
        fig: "11.12",
        image: "admin/users/pending",
        title: "Pending approvals",
        objective:
          "Every self-registered account waits here. The administrator is the only person who approves learners, parents and teachers.",
        bullets: [
          "Read the four tiles: students (needing LRN verification), parents (guardian sign-ups), teachers (self-registered staff) and the total pending sign-ups.",
          "Work the Student, Parent and Teacher tabs, and search by name or email.",
          "Open a request and check the details against the school's records; for students, confirm the LRN matches the right person.",
          "Approve or reject. An approved account becomes active and can sign in.",
        ],
        note:
          "When nothing is waiting, each tab says so plainly. Rejecting is not permanent: the person can be asked to register again with correct details. Approving a learner creates the profile the desks rely on, so check the LRN before approving.",
      },
      {
        fig: "11.13",
        image: "admin/users/create",
        title: "Create account",
        objective:
          "Create account is the form for provisioning staff, teachers, learners and parents directly — new accounts are active immediately, because the administrator is the approver.",
        bullets: [
          "Choose the role under Role: Registrar, Record Keeper, Nurse, Guidance, Coordinator, Principal, Subject Teacher, Adviser, Student or Parent; the short note under the row explains what that desk handles.",
          "Fill in the full name, suffix (optional), email address and an initial password of at least 8 characters — share it with the account holder out-of-band.",
          "Optionally add a contact number, an employee ID (blank mints a placeholder the staff member can keep) and a department or teaching area.",
          "For a student, supply the LRN and grade level, with an optional section; for a parent, link children by LRN. Save to create the account active.",
        ],
      },
      {
        fig: "11.14",
        image: "admin/audit",
        title: "Audit log",
        objective:
          "The audit log is the school's paper trail: every recorded write, newest first — who did it, in what role, and on which record.",
        bullets: [
          "Read each row of the Audit trail: Action (Create, Update, S10 Update, Anecdotal Edit, Attendance Submit and similar), Actor (email and mascot), Role and Source.",
          "Use the search box for Search reason, source, or actor to narrow the list.",
          "Open a row to see the full before-and-after payload behind the change.",
          "Use it to answer a question about a disputed change or to check who touched a record.",
        ],
        note:
          "The log is read-only: nothing in the console edits or deletes audit entries.",
      },
      {
        fig: "11.15",
        image: "admin/settings",
        title: "Settings",
        objective:
          "The administrator Settings page holds the console's own preferences: the mascot and display name, the school year and term the console follows, appearance and account security.",
        bullets: [
          "In Profile, change the Display name and pick your mascot from the grid — your mascot shows across the console.",
          "Scroll to School year and term to pick the year and term every admin page follows.",
          "Use the side tabs for appearance and password or account security.",
          "Choose Save on a card after changing it.",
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
          "Approve an ADM case — principal desk, ADM Referrals (certified cases await your signature) or ADM Report.",
          "Grant an adviser access to SF10 — records desk, Adviser Access Requests.",
          "Release an SF10 form — records desk, SF10 Vault (approved originals) and SF10 Review (pending).",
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
