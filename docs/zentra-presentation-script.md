# Zentra — Presentation Script

> Mati School of Arts and Trades · Grades 7–12 · Trimester calendar
> Suggested runtime: ~5 minutes (trim §5 and §7 for a 3-minute version)

---

## 1. Opening (≈20s)

"Good day. Our system is called **Zentra** — a Student Information and
Management System built for **Mati School of Arts and Trades**, covering
Grades 7 to 12 on a **trimester** calendar — three terms per school year.

But before I show you what Zentra does, let me start with the problem it was
built to answer."

---

## 2. The Problem (≈60s)

"Today, most of the school's learner information lives in **paper and
separate files**.

- A learner's permanent record — the **SF10** — is a physical folder. If it's
  lost or damaged, that learner's academic history is gone. And when a teacher
  needs grades from it, someone has to copy them by hand.
- **Anecdotal records** — the notes teachers write about behavior — are kept in
  notebooks. They're sensitive, they're easy to lose, and there is no control
  over who can read them.
- When a learner is **starting to struggle** — failing grades, low attendance,
  repeated behavioral notes — the school only finds out **at the end of the
  term**, when the report card is already printed. By then the chance for early
  intervention is gone.
- **ADM learners** — students under the Alternative Delivery Mode — are tracked
  in spreadsheets and chat messages. Nobody can say for sure who has submitted
  their modules, who has a device, or which case is waiting for the principal's
  signature.
- And across all of this — **there is no audit trail**. If a grade is changed or
  a record is deleted, the school cannot prove who did it."

"So the real problem is not 'we need a website.' The problem is: **the school's
data is scattered, the at-risk learners are discovered too late, and sensitive
records are unprotected.**"

---

## 3. What Zentra Is (≈45s)

"**Zentra is one system where the whole school works from the same data.**

It's a web-based Student Information and Management System. Every role in the
school has its own desk inside it:

- **Teachers and advisers** — grading with DepEd transmutation, attendance,
  anecdotal records, advisory monitoring.
- **Guidance counselor and nurse** — referrals, counseling sessions, clinic
  visits, and an at-risk board.
- **ADM coordinator** — the whole ADM case flow, from profile to completion.
- **Record keeper and registrar** — SF10 records and final-grade validation.
- **Principal** — school-wide oversight, approvals, and reports.
- **Administrator** — accounts, sections, the class schedule, and the audit log.

Same database, same school year, same term — no more re-encoding the same
learner in five different files."

---

## 4. How Zentra Solves It (≈90s)

"Let me match each problem to what the system actually does.

**One — paper SF10.** Zentra keeps the SF10 digitally, with versioned copies,
OCR so a scanned form can be read, and a verify–validate–release workflow before
anything is finalized. Advisers can even auto-fill locked final grades straight
into the form.

**Two — late detection of at-risk learners.** This is the heart of the system.
Zentra runs a **rule-based risk engine** on every learner: a general average
below 75, attendance below 80%, or at least one anecdotal record. Each learner
gets a level — **Low, Moderate, or High** — and the guidance desk sees them
**the moment they're detected**, not at the end of the term. From there it
becomes a referral, a counseling session, and a documented intervention with an
outcome.

**Three — sensitive anecdotal records.** They're stored with
**confidentiality tiers**, role-based access, folder organization and e-signatures,
and every read or edit is logged.

**Four — ADM tracking.** Each ADM learner has a full case: profile, parent
meetings, forms, devices, module submissions, and a stage machine that only
moves forward when the right person signs off — including the principal's
signature.

**Five — no accountability.** Every sensitive action writes to an **audit log**:
who did it, what changed, and when. The administrator can review it any time.

And because the school's staff can't always be at a desk, the system **notifies
the right person in real time** — with per-role alerts, so a referral lands on
the guidance desk and the adviser who filed it is told what happened next."

---

## 5. The Foundation (≈30s, optional)

"Under the hood, Zentra is built on Next.js and React for the interface, Node
and Express for the API, and PostgreSQL for the data. Security is enforced on
the **server**, not just hidden in the screen — role-based access control, plus
row-level security in the database itself, so a teacher cannot read a record
that isn't theirs.

The data model is built around the school's real calendar — **school year →
term → section → subject** — so every grade, attendance mark, referral, and
intervention belongs to a specific term and can be reported correctly."

---

## 6. Who Benefits (≈30s)

"For the **teacher**, it removes the paperwork and shows exactly which advisees
need attention.

For the **guidance counselor and nurse**, it turns scattered notes into a
single board of cases with a clear history.

For the **principal**, it's a live picture of the school — not a report that's
three weeks old.

And for the **learner and the parent**, it means the school notices early,
responds early, and keeps their record safe."

---

## 7. Closing (≈20s)

"Zentra is not just a digitized filing cabinet. It's a system that **protects
records, connects every role, and catches struggling learners while there is
still time to help them.**

Thank you — I'm ready for your questions."

---

## Quick reference: problem → solution

| Problem today | What Zentra does |
|---|---|
| SF10 on paper, easily lost, copied by hand | Digital SF10 with versions, OCR, verify→validate→release, grade auto-fill |
| Anecdotal notes unsecured | Confidentiality tiers, folders, signatures, audit trail |
| At-risk learners found at end of term | Rule-based risk engine (grades, attendance, anecdote) → Low/Moderate/High → early intervention |
| ADM tracked in spreadsheets/chat | Full ADM case flow: meetings, forms, devices, modules, stage approvals |
| Referrals passed verbally | Referral pipeline: triage → session → intervention → outcome, with notifications |
| Same learner re-encoded in many files | One database, one school year/term scope, one record per learner |
| No accountability | Audit log + role-based access + row-level security |
| Reports take weeks | Live dashboards, heatmaps, honor roll, risk and ADM reports |
