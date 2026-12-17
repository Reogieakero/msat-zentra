/**
 * Realistic school-scale seed for Mati School of Arts and Trades — SY 2026-2027.
 *
 * Usage (from backend/):
 *   npx tsx prisma/seed2026/index.ts
 *
 * Database must be clean except the 7 kept desk accounts + SY 2026-2027
 * (run `npx tsx prisma/wipe-keep-desk-roles.ts --apply` first if needed).
 */
import fs from "node:fs";
import path from "node:path";
import { prisma, mainBootstrap, hashPassword } from "./ctx.js";
import { runStage1 } from "./stage1-core.js";
import { runStage2 } from "./stage2-learners.js";
import { runStage3 } from "./stage3-gradebook.js";
import { runStage4 } from "./stage4-attendance.js";
import { runStage5 } from "./stage5-behavioral.js";
import { runStage6 } from "./stage6-adm.js";
import { runStage7 } from "./stage7-modules-sf10.js";
import { runStage8 } from "./stage8-system.js";

async function main() {
  const t0 = Date.now();
  console.log("Zentra realistic seed SY 2026-2027 — Terms 1 & 2");
  const coreCtx = await mainBootstrap();

  const core = await runStage1(coreCtx);
  const learners = await runStage2(core);
  const grades = await runStage3(core, learners);
  const attendance = await runStage4(core, learners);
  const behavioral = await runStage5(core, learners);
  const adm = await runStage6(core, learners, behavioral);
  const modSf10 = await runStage7(core, learners, adm);
  await runStage8(core, learners, grades, attendance, behavioral, adm, modSf10);

  // Write credentials file for the user.
  const credLines: string[] = [];
  credLines.push("ZENTRA SEED ACCOUNTS — SY 2026-2027");
  credLines.push("====================================");
  credLines.push("");
  credLines.push("Existing desk accounts kept from the wiped DB (passwords unchanged):");
  credLines.push("  admin@zentra.test (admin)");
  credLines.push("  principal@zentra.test (principal)");
  credLines.push("  adm_coordinator@zentra.test (adm_coordinator)");
  credLines.push("  record_keeper@zentra.test (record_keeper)");
  credLines.push("  registrar@zentra.test (registrar)");
  credLines.push("  nurse@zentra.test (nurse)");
  credLines.push("  guidance_counselor@zentra.test (guidance_counselor)");
  credLines.push("");
  credLines.push(`Teacher accounts (${core.accounts.length}) — password: <FirstLast>@2026 (see each row)`);
  for (const a of core.accounts) {
    credLines.push(`  [${a.role}] ${a.fullName} | ${a.email} | ${a.password}`);
  }
  credLines.push("");
  credLines.push(`Student accounts (${learners.accounts.length}) — only the 8 ADM learners have logins`);
  for (const a of learners.accounts) {
    credLines.push(`  [student/ADM] ${a.fullName} | ${a.email} | ${a.password} | ${a.note ?? ""}`);
  }
  credLines.push("");
  credLines.push("All other learners are roster-only (StudentRoster rows, no login accounts).");
  const credPath = path.join(process.cwd(), "prisma", "seed2026-credentials.txt");
  fs.writeFileSync(credPath, credLines.join("\n"), "utf8");
  console.log(`\nCredentials written to ${credPath}`);

  // Final counts
  const tables: [string, any][] = [
    ["User", prisma.user], ["StudentRoster", prisma.studentRoster], ["StudentProfile", prisma.studentProfile],
    ["Section", prisma.section], ["Subject", prisma.subject], ["TeacherName", prisma.teacherName],
    ["SectionTimetableEntry", prisma.sectionTimetableEntry], ["TeacherSubjectAssignment", prisma.teacherSubjectAssignment],
    ["TeacherTermGrant", prisma.teacherTermGrant], ["GradeComponent", prisma.gradeComponent],
    ["Assessment", prisma.assessment], ["StudentGrade", prisma.studentGrade], ["FinalGrade", prisma.finalGrade],
    ["AttendanceRecord", prisma.attendanceRecord], ["AnecdotalFolder", prisma.anecdotalFolder],
    ["AnecdotalRecord", prisma.anecdotalRecord], ["AnecdotalRecordFollowup", prisma.anecdotalRecordFollowup],
    ["Referral", prisma.referral], ["CounselingSession", prisma.counselingSession],
    ["ClinicSessionAttachment", prisma.clinicSessionAttachment], ["Intervention", prisma.intervention],
    ["HealthRecord", prisma.healthRecord], ["HomeVisitationRecord", prisma.homeVisitationRecord],
    ["AdmLearnerProfile", prisma.admLearnerProfile], ["AdmParentMeeting", prisma.admParentMeeting],
    ["AdmMeetingInvitee", prisma.admMeetingInvitee], ["AdmMeetingAttachment", prisma.admMeetingAttachment],
    ["AdmForm", prisma.admForm], ["AdmDevice", prisma.admDevice], ["AdmModule", prisma.admModule],
    ["AdvisoryModule", prisma.advisoryModule], ["AdvisoryModuleSubmission", prisma.advisoryModuleSubmission],
    ["SelfReflection", prisma.selfReflection], ["Sf10Record", prisma.sf10Record],
    ["Sf10RecordVersion", prisma.sf10RecordVersion], ["Sf10Submission", prisma.sf10Submission],
    ["AdviserSf10AccessRequest", prisma.adviserSf10AccessRequest], ["GradeFlag", prisma.gradeFlag],
    ["RiskSnapshot", prisma.riskSnapshot], ["ReportSnapshot", prisma.reportSnapshot],
    ["Notification", prisma.notification], ["AuditLog", prisma.auditLog],
    ["LoginEvent", prisma.loginEvent], ["RefreshToken", prisma.refreshToken], ["DeviceToken", prisma.deviceToken],
    ["NoClassDay", prisma.noClassDay], ["TermRosterConfirmation", prisma.termRosterConfirmation],
    ["AdviserArchivedStudent", prisma.adviserArchivedStudent], ["EmailVerification", prisma.emailVerification],
  ];
  const counts: Record<string, number> = {};
  for (const [name, model] of tables) {
    try { counts[name] = await model.count(); } catch { counts[name] = -1; }
  }
  console.table(counts);
  console.log(`\nDone in ${Math.round((Date.now() - t0) / 1000)}s`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
