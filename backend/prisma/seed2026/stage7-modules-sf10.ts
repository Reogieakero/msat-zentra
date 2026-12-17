/**
 * Stage 7 — advisory modules (general + ADM) with uploaded PDF/DOCX files and
 * learner submissions, plus SF10 records/versions/submissions/access requests.
 */
import crypto from "node:crypto";
import {
  prisma, rng, TERMS, SUBJECTS, atUTC, addDays, uploadBuffer, buildPdf, buildDocx, safeSlug,
} from "./ctx.js";
import type { CoreResult } from "./stage1-core.js";
import type { LearnerResult } from "./stage2-learners.js";
import type { AdmResult } from "./stage6-adm.js";

const TODAY = new Date("2026-12-17T08:00:00Z");

export interface ModulesSf10Result {
  advisoryModuleCount: number;
  advisorySubmissionCount: number;
  sf10RecordCount: number;
  uploads: string[];
}

const GENERAL_MODULES = [
  { name: "Values Formation and Study Habits Activity", desc: "Weekly values integration activity focusing on responsibility, honesty, and consistent study habits." },
  { name: "Reading Enhancement and Comprehension Practice", desc: "Short reading passage with comprehension questions and vocabulary development exercises." },
  { name: "Community Awareness and Civic Responsibility", desc: "Home-based activity connecting classroom lessons to community responsibilities and service." },
  { name: "Health, Wellness, and Physical Activity Log", desc: "Weekly wellness log documenting exercise, sleep, nutrition, and personal health habits." },
];

export async function runStage7(core: CoreResult, learners: LearnerResult, adm: AdmResult): Promise<ModulesSf10Result> {
  console.log("Stage 7: advisory modules + submissions, SF10 records + submissions + access requests…");
  const guidance = core.staff.guidance_counselor;

  // --- Advisory modules + submissions ---
  const moduleRows: any[] = [];
  const submissionRows: any[] = [];
  const uploads: string[] = [];
  const activeTerms = TERMS.filter((t) => t.n === 1 || t.n === 2);

  for (const sec of learners.sections) {
    const adviser = sec.adviser;
    const admLearners = sec.learners.filter((l) => l.isAdm);
    for (const term of activeTerms) {
      const termId = core.terms[term.n];
      const termStart = term.start;
      const g = GENERAL_MODULES[(term.n + sec.index) % GENERAL_MODULES.length];
      const subject = sec.subjects[(sec.index + term.n) % sec.subjects.length];
      const releaseDate = addDays(termStart, 10 + sec.index * 2);
      const dueDate = addDays(releaseDate, 10);
      const isDocx = (sec.index + term.n) % 2 === 0;
      const title = `${g.name} — Term ${term.n}`;
      const lines = [
        `Advisory Module / Activity — ${title}`,
        `Section: ${sec.name}    Adviser: ${adviser.fullName}`,
        `Subject area: ${subject.name}`,
        `SY 2026-2027, Term ${term.n}`,
        `Release date: ${releaseDate.toISOString().slice(0, 10)}    Due date: ${dueDate.toISOString().slice(0, 10)}`,
        `Description: ${g.desc}`,
        "Instructions:",
        "1. Read the activity guide and complete all tasks on a separate sheet or notebook.",
        "2. Write your name, section, and the module title on your output.",
        "3. Submit your output to the class adviser on or before the due date. You may submit a photo/scan or a link to your file.",
        "4. Parents/guardians are encouraged to sign the completed activity.",
        "Learning Competencies: Demonstrate understanding, appreciation, and application of the lesson in daily life.",
        "Assessment: Content and accuracy 40%, completeness 30%, organization and neatness 20%, reflection 10%.",
      ];
      const buffer = isDocx ? await buildDocx(title, lines) : await buildPdf(title, lines, `${sec.name} — Term ${term.n}`);
      const ext = isDocx ? "docx" : "pdf";
      const contentType = isDocx
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/pdf";
      const moduleUrl = await uploadBuffer(
        buffer,
        `seed2026/advisory-modules/${safeSlug(sec.name)}/term-${term.n}-general.${ext}`,
        contentType,
      );
      uploads.push(moduleUrl);
      const moduleId = crypto.randomUUID();
      moduleRows.push({
        id: moduleId,
        sectionId: sec.id,
        termId,
        kind: "general",
        moduleName: title,
        subjectId: subject.id,
        moduleUrl,
        description: g.desc,
        releaseDate,
        dueDate,
        createdBy: adviser.id,
        createdAt: releaseDate,
        updatedAt: releaseDate,
      });

      // Submissions for general module: 3 sample learners (roster-only) with real uploaded sample answer.
      const nonAdm = sec.learners.filter((l) => !l.isAdm);
      const sampleLearners = rng.shuffle([...nonAdm]).slice(0, 3);
      if (sampleLearners.length) {
        const samplePdf = await buildPdf(`Answered Activity — ${title}`, [
          `Section: ${sec.name}`,
          `Subject area: ${subject.name}`,
          `Term ${term.n}, SY 2026-2027`,
          "Learner output sample:",
          "This activity helped me understand the lesson and how it connects to my daily life. I completed the tasks carefully and reflected on what I learned.",
          "Answers: 1) Key concepts were identified from the reading. 2) Examples from home and community were listed. 3) Reflection written in complete sentences.",
        ], "Sample Learner Submission");
        const sampleUrl = await uploadBuffer(
          samplePdf,
          `seed2026/advisory-submissions/${safeSlug(sec.name)}/term-${term.n}-general-sample.pdf`,
          "application/pdf",
        );
        uploads.push(sampleUrl);
        sampleLearners.forEach((learner, i) => {
          const submittedAt = addDays(releaseDate, 5 + i);
          const kind = i % 3 === 0 ? "file" : i % 3 === 1 ? "link" : "physical";
          submissionRows.push({
            id: crypto.randomUUID(),
            moduleId,
            rosterId: learner.id,
            studentId: null,
            submissionUrl: kind === "link" ? sampleUrl : null,
            submissionKind: kind,
            fileUrl: kind === "file" ? sampleUrl : null,
            fileName: kind === "file" ? `answered-${safeSlug(learner.fullName)}.pdf` : null,
            fileMimeType: kind === "file" ? "application/pdf" : null,
            fileSize: kind === "file" ? 31_000 : null,
            submitted: true,
            submittedAt: submittedAt > TODAY ? new Date(TODAY.getTime() - 86_400_000) : submittedAt,
            remarks: i === 0 ? "Submitted on time; answers are complete and well-organized." : i === 1 ? "Link received and checked by the adviser." : "Paper output passed to the adviser in person.",
            recordedBy: adviser.id,
            createdAt: submittedAt,
            updatedAt: submittedAt,
          });
        });
      }

      // ADM kind module for sections with ADM learners
      if (admLearners.length) {
        const admTitle = `ADM Learning Contract and Module Orientation — Term ${term.n}`;
        const admRelease = addDays(termStart, 18);
        const admDue = addDays(admRelease, 12);
        const admBuffer = await buildPdf(admTitle, [
          `Section: ${sec.name}    Adviser: ${adviser.fullName}`,
          "ADM Program — Flexible Learning Module Orientation and Learning Contract",
          `Release date: ${admRelease.toISOString().slice(0, 10)}    Due date: ${admDue.toISOString().slice(0, 10)}`,
          "Purpose: Orient ADM learners on the module schedule, submission requirements, and learning contract.",
          "Activities:",
          "1. Read the learning contract carefully with your parent/guardian.",
          "2. List your weekly study schedule and target module completion dates.",
          "3. Answer the reflection guide: What are your goals this term? What support do you need?",
          "Submission: Submit your answered orientation activity to the class adviser.",
        ], "ADM Program — SY 2026-2027");
        const admUrl = await uploadBuffer(
          admBuffer,
          `seed2026/advisory-modules/${safeSlug(sec.name)}/term-${term.n}-adm.pdf`,
          "application/pdf",
        );
        uploads.push(admUrl);
        const admModuleId = crypto.randomUUID();
        moduleRows.push({
          id: admModuleId,
          sectionId: sec.id,
          termId,
          kind: "adm",
          moduleName: admTitle,
          subjectId: null,
          moduleUrl: admUrl,
          description: "ADM learning contract and module orientation activity for learners enrolled in the ADM program.",
          releaseDate: admRelease,
          dueDate: admDue,
          createdBy: adviser.id,
          createdAt: admRelease,
          updatedAt: admRelease,
        });

        for (const learner of admLearners) {
          const answerPdf = await buildPdf(`ADM Orientation Output — ${admTitle}`, [
            `Learner: ${learner.fullName}    LRN: ${learner.lrn}`,
            `Section: ${sec.name}`,
            `Term ${term.n}, SY 2026-2027`,
            "My Weekly Study Schedule: Monday to Friday, 4:00 PM – 6:00 PM module reading and answering activities; Saturday, 9:00 AM – 11:00 AM review and submission preparation.",
            "My Goals: Complete all modules on time, improve my grades, and attend the follow-up conferences with my adviser.",
            "Support Needed: A quiet study space at home, occasional internet data for research, and guidance from my parent/guardian and adviser.",
            "Learner's Reflection: I will manage my time better and ask for help when I do not understand a lesson.",
          ], "ADM Answered Module");
          const answerUrl = await uploadBuffer(
            answerPdf,
            `seed2026/advisory-submissions/${safeSlug(sec.name)}/term-${term.n}-adm-${safeSlug(learner.fullName)}.pdf`,
            "application/pdf",
          );
          uploads.push(answerUrl);
          const kind = term.n === 1 ? "file" : "link";
          const submittedAt = addDays(admDue, -1);
          submissionRows.push({
            id: crypto.randomUUID(),
            moduleId: admModuleId,
            rosterId: null,
            studentId: learner.profileUserId!,
            submissionUrl: kind === "link" ? answerUrl : null,
            submissionKind: kind,
            fileUrl: kind === "file" ? answerUrl : null,
            fileName: kind === "file" ? `adm-orientation-${safeSlug(learner.fullName)}.pdf` : null,
            fileMimeType: kind === "file" ? "application/pdf" : null,
            fileSize: kind === "file" ? 33_000 : null,
            submitted: true,
            submittedAt: submittedAt > TODAY ? new Date(TODAY.getTime() - 86_400_000) : submittedAt,
            remarks: "ADM learner submitted the orientation output on time. Reviewed by the class adviser.",
            recordedBy: adviser.id,
            createdAt: submittedAt,
            updatedAt: submittedAt,
          });
        }
      }
    }
  }

  await prisma.advisoryModule.createMany({ data: moduleRows });
  await prisma.advisoryModuleSubmission.createMany({ data: submissionRows });
  console.log(`  AdvisoryModule: ${moduleRows.length}, AdvisoryModuleSubmission: ${submissionRows.length}`);

  // --- SF10 records (one per learner, LRN-keyed) ---
  // Upload one real SF10 sample PDF per grade and reuse for that grade's records.
  const sf10UrlByGrade: Record<string, string> = {};
  for (const grade of ["G7", "G8", "G9", "G10", "G11", "G12"]) {
    const pdf = await buildPdf(
      `Student Permanent Record (SF10) — ${grade}`,
      [
        "Republic of the Philippines — Department of Education",
        "Mati School of Arts and Trades — Mati City, Davao Oriental",
        `School Year 2026-2027 — ${grade}`,
        "This is the official Student Permanent Record (SF10) file uploaded to the Zentra records vault.",
        "Subject areas:",
        ...SUBJECTS[grade as keyof typeof SUBJECTS].map((s, i) => `${i + 1}. ${s.name} (${s.code})`),
        "Certification: This record was verified and validated by the school registry desk.",
      ],
      "Registry Records Vault — SF10",
    );
    const url = await uploadBuffer(pdf, `seed2026/sf10/sf10-template-${grade.toLowerCase()}.pdf`, "application/pdf");
    sf10UrlByGrade[grade] = url;
    uploads.push(url);
  }

  const deskForGrade = (grade: string) => (grade === "G11" || grade === "G12" ? "registrar" : "record_keeper");
  const deskUser = (desk: string) => (desk === "registrar" ? core.staff.registrar : core.staff.record_keeper);

  const sf10Rows: any[] = [];
  const sf10VersionRows: any[] = [];
  const recordMeta: { id: string; learner: typeof learners.all[number]; desk: string; currentVersion: number }[] = [];
  for (const learner of learners.all) {
    const desk = deskForGrade(learner.grade);
    const staff = deskUser(desk);
    const roll = rng.next();
    const status = roll < 0.18 ? "attach" : roll < 0.70 ? "available" : "released";
    const id = crypto.randomUUID();
    const uploadedAt = status === "attach" ? null : addDays(new Date("2026-06-15T08:00:00Z"), rng.int(0, 60));
    const verified = status !== "attach" && rng.next() < 0.85;
    const validated = status !== "attach" && verified && rng.next() < 0.75;
    const released = status === "released";
    const source = rng.weighted(["auto_populated", "ocr_upload", "manual"], [50, 35, 15]);
    const currentVersion = status !== "attach" && rng.next() < 0.3 ? 2 : 1;
    const verifiedAt = verified && uploadedAt ? addDays(uploadedAt, rng.int(1, 5)) : null;
    const validatedAt = validated && verifiedAt ? addDays(verifiedAt, rng.int(1, 5)) : null;
    const releasedAt = released && validatedAt ? addDays(validatedAt, rng.int(1, 6)) : null;
    const archivedAt = released && releasedAt ? addDays(releasedAt, 1) : null;
    sf10Rows.push({
      id,
      lrn: learner.lrn,
      learnerName: learner.fullName,
      gradeLevel: learner.grade,
      desk,
      source,
      status,
      uploadedFileUrl: status === "attach" && !uploadedAt ? null : sf10UrlByGrade[learner.grade],
      ocrExtractedData: source === "ocr_upload" ? {
        learnerName: learner.fullName,
        lrn: learner.lrn,
        gradeLevel: learner.grade,
        schoolYear: "SY 2026-2027",
        subjects: SUBJECTS[learner.grade as keyof typeof SUBJECTS].map((s) => s.name),
      } : null,
      verifiedBy: verified ? staff.id : null,
      verifiedAt,
      validatedBy: validated ? staff.id : null,
      validatedAt,
      releasedAt,
      archivedAt,
      uploadedAt,
      updatedAt: releasedAt ?? validatedAt ?? verifiedAt ?? uploadedAt ?? new Date("2026-06-10T08:00:00Z"),
      currentVersion,
    });
    recordMeta.push({ id, learner, desk, currentVersion });

    // Versions
    const baseSnapshot: any = {
      learnerName: learner.fullName,
      lrn: learner.lrn,
      gradeLevel: learner.grade,
      schoolYear: "SY 2026-2027",
      subjects: SUBJECTS[learner.grade as keyof typeof SUBJECTS].map((s) => ({ name: s.name, code: s.code })),
    };
    if (uploadedAt) {
      sf10VersionRows.push({
        id: crypto.randomUUID(),
        sf10RecordId: id,
        versionNumber: 1,
        dataSnapshot: { ...baseSnapshot, note: "Initial SF10 upload from the registry desk." },
        changedBy: staff.id,
        changeReason: source === "ocr_upload" ? "OCR upload extracted learner details" : source === "auto_populated" ? "Auto-populated SF10 from locked grades" : "Manual SF10 entry",
        changedAt: uploadedAt,
      });
    }
    if (currentVersion >= 2 && uploadedAt) {
      sf10VersionRows.push({
        id: crypto.randomUUID(),
        sf10RecordId: id,
        versionNumber: 2,
        dataSnapshot: { ...baseSnapshot, note: "Updated grades and subject list after term validation." },
        changedBy: staff.id,
        changeReason: "Updated subject grades after term validation",
        changedAt: addDays(uploadedAt, rng.int(3, 14)),
      });
    }
  }
  for (let i = 0; i < sf10Rows.length; i += 1500) {
    await prisma.sf10Record.createMany({ data: sf10Rows.slice(i, i + 1500) });
  }
  for (let i = 0; i < sf10VersionRows.length; i += 1500) {
    await prisma.sf10RecordVersion.createMany({ data: sf10VersionRows.slice(i, i + 1500) });
  }
  console.log(`  Sf10Record: ${sf10Rows.length}, Sf10RecordVersion: ${sf10VersionRows.length}`);

  // --- Sf10Submission (adviser renders sent to the registry desk) ---
  const readyRecords = recordMeta.filter((r) => sf10Rows.find((x) => x.id === r.id)?.uploadedFileUrl);
  const subSamples = rng.shuffle([...readyRecords]).slice(0, 16);
  const submissionRowsSf10: any[] = [];
  for (let i = 0; i < subSamples.length; i++) {
    const meta = subSamples[i];
    const sec = learners.sections.find((s) => s.id === meta.learner.sectionId)!;
    const statusRoll = rng.next();
    const status = statusRoll < 0.45 ? "approved" : statusRoll < 0.8 ? "pending" : "rejected";
    const reviewer = status === "pending" ? null : deskUser(meta.desk);
    const createdAt = addDays(new Date("2026-10-01T08:00:00Z"), rng.int(0, 45));
    const reviewedAt = status === "pending" ? null : addDays(createdAt, rng.int(1, 7));
    submissionRowsSf10.push({
      id: crypto.randomUUID(),
      recordId: meta.id,
      versionNumber: meta.currentVersion + 1,
      lrn: meta.learner.lrn,
      learnerName: meta.learner.fullName,
      gradeLevel: meta.learner.grade,
      desk: meta.desk,
      sectionId: sec.id,
      sectionName: sec.name,
      termNumber: rng.next() < 0.5 ? 1 : 2,
      schoolYearName: "SY 2026-2027",
      adviserId: sec.adviser.id,
      fileUrl: sf10UrlByGrade[meta.learner.grade],
      extraction: {
        subjects: SUBJECTS[meta.learner.grade as keyof typeof SUBJECTS].map((s) => ({ name: s.name, quarters: [null, null, null, null] })),
        note: "Auto-fill render from locked term grades.",
      },
      status,
      note: status === "rejected" ? "Please re-run auto-fill; quarter 1 grade is missing for one subject." : status === "approved" ? "Validated and copied to the SF10 vault." : null,
      reviewedBy: reviewer?.id ?? null,
      reviewedAt,
      createdAt,
      updatedAt: reviewedAt ?? createdAt,
    });
  }
  await prisma.sf10Submission.createMany({ data: submissionRowsSf10 });
  console.log(`  Sf10Submission: ${submissionRowsSf10.length}`);

  // --- AdviserSf10AccessRequest (G11–G12 advisers → registrar) ---
  const accessRows: any[] = [];
  const seniorSections = learners.sections.filter((s) => s.grade === "G11" || s.grade === "G12");
  for (const sec of seniorSections) {
    const deskStaff = core.staff.registrar;
    const requestsCount = 2;
    for (let r = 0; r < requestsCount; r++) {
      const status = r === 0 ? rng.pick(["approved", "approved", "pending", "denied"]) : rng.pick(["pending", "approved", "denied"]);
      const requestedAt = addDays(new Date("2026-09-20T08:00:00Z"), rng.int(0, 60));
      const lrns = sec.learners.slice(0, 3).map((l) => l.lrn);
      const approvedLrns = status === "approved" ? lrns.slice(0, 2) : [];
      const reportedMissing = status === "approved" ? lrns.slice(2) : [];
      accessRows.push({
        id: crypto.randomUUID(),
        adviserId: sec.adviser.id,
        sectionId: sec.id,
        gradeLevel: sec.grade,
        reason: r === 0
          ? "Need to review advisees' SF10 records for senior high school completion and college application advising."
          : "Requesting SF10 access to verify grades for the honor roll and graduation clearance.",
        requestedLrns: r === 0 ? lrns : [],
        checkedAt: addDays(requestedAt, 1),
        checkedBy: deskStaff.id,
        checkSummary: { matched: lrns.length - 1, missing: 1, checkedLrns: lrns },
        reportedMissingLrns: reportedMissing,
        reportedLrnAt: reportedMissing.length ? Object.fromEntries(reportedMissing.map((l) => [l, addDays(requestedAt, 2).toISOString()])) : null,
        approvedLrns,
        approvedLrnAt: approvedLrns.length ? Object.fromEntries(approvedLrns.map((l) => [l, addDays(requestedAt, 2).toISOString()])) : null,
        status,
        decidedBy: status === "pending" ? null : deskStaff.id,
        decidedAt: status === "pending" ? null : addDays(requestedAt, 2),
        decisionReason: status === "approved" ? "Access granted for the requested learners; SF10 records verified by the registrar." : status === "denied" ? "Request lacks sufficient justification; please coordinate with the registrar office." : null,
        requestedAt,
        createdAt: requestedAt,
      });
    }
  }
  await prisma.adviserSf10AccessRequest.createMany({ data: accessRows });
  console.log(`  AdviserSf10AccessRequest: ${accessRows.length}`);

  return {
    advisoryModuleCount: moduleRows.length,
    advisorySubmissionCount: submissionRows.length,
    sf10RecordCount: sf10Rows.length,
    uploads,
  };
}
