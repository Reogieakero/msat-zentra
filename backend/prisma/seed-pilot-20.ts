/**
 * Pilot-testing dataset — "20 rows in every table", realistic Mati School of
 * Arts and Trades data, with the active school year (SY 2026-2027, trimester
 * terms 1-3) fully graded so the SF10 auto-fill and every report have a whole
 * year behind them.
 *
 *   npm run prisma:seed:pilot20
 *
 * SELF-CONTAINED: truncates every public table first (same contract as
 * `prisma:seed:sample5`), then rebuilds the 11 canonical role accounts plus
 * 11 extra staff, 20 learner accounts, 20 parent accounts and 20 roster-only
 * learners.
 *
 * Do not stack it with `prisma:seed:school` or `prisma:seed:sample5` — they
 * wipe the same tables and reuse the same employee ids / section codes.
 */
import "dotenv/config";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createPrismaAdapter } from "../src/lib/prismaAdapter.js";

const prisma = new PrismaClient({ adapter: createPrismaAdapter() });

const STAFF_PASSWORD = "Zentra2025!";
const STUDENT_PASSWORD = "Student2025!";
const PARENT_PASSWORD = "Parent2025!";

type Role =
  | "student"
  | "parent"
  | "subject_teacher"
  | "adviser"
  | "nurse"
  | "adm_coordinator"
  | "guidance_counselor"
  | "record_keeper"
  | "registrar"
  | "principal"
  | "admin";

type GradeLevel = "G7" | "G8" | "G9" | "G10" | "G11" | "G12";

// --------------------------------------------------------------- canonical logins
const ACCOUNTS: {
  email: string;
  fullName: string;
  role: Role;
  password: string;
  employeeId?: string;
  department?: string;
  handledGradeLevels?: GradeLevel[];
}[] = [
  { email: "admin@zentra.test", fullName: "System Administrator", role: "admin", password: "Admin2025!", employeeId: "SYS001", department: "ICT", handledGradeLevels: ["G7", "G8", "G9", "G10", "G11", "G12"] },
  { email: "principal@zentra.test", fullName: "Dr. Editha M. Cabrera", role: "principal", password: STAFF_PASSWORD, employeeId: "PRN001", department: "Administration", handledGradeLevels: ["G7", "G8", "G9", "G10", "G11", "G12"] },
  { email: "registrar@zentra.test", fullName: "Mr. Rolando P. Sabanal", role: "registrar", password: STAFF_PASSWORD, employeeId: "REG001", department: "Registrar", handledGradeLevels: ["G11", "G12"] },
  { email: "record_keeper@zentra.test", fullName: "Ms. Analyn B. Tumulak", role: "record_keeper", password: STAFF_PASSWORD, employeeId: "RKP001", department: "Records", handledGradeLevels: ["G7", "G8", "G9", "G10"] },
  { email: "nurse@zentra.test", fullName: "Mrs. Jocelyn D. Bentulan", role: "nurse", password: STAFF_PASSWORD, employeeId: "NUR001", department: "Clinic" },
  { email: "guidance_counselor@zentra.test", fullName: "Ms. Richelle Anne V. Lopoz", role: "guidance_counselor", password: STAFF_PASSWORD, employeeId: "GDC001", department: "Guidance" },
  { email: "adm_coordinator@zentra.test", fullName: "Mr. Elmer T. Cadungog", role: "adm_coordinator", password: STAFF_PASSWORD, employeeId: "ADM001", department: "ADM" },
  { email: "subject_teacher@zentra.test", fullName: "Mr. Arnel C. Villanueva", role: "subject_teacher", password: STAFF_PASSWORD, employeeId: "TCH001", department: "Academic", handledGradeLevels: ["G7", "G8"] },
  { email: "adviser@zentra.test", fullName: "Mrs. Marilou S. Guinto", role: "adviser", password: STAFF_PASSWORD, employeeId: "ADV001", department: "Academic", handledGradeLevels: ["G7"] },
  { email: "student@zentra.test", fullName: "Mark Angelo D. Reyes", role: "student", password: STUDENT_PASSWORD },
  { email: "parent@zentra.test", fullName: "Mr. Rodolfo A. Reyes", role: "parent", password: PARENT_PASSWORD },
];

// --------------------------------------------------------------- extra staff
const EXTRA_ADVISERS = [
  { email: "adviser.emerald@zentra.test", fullName: "Mr. Jonel B. Salazar", employeeId: "ADV002", department: "Academic" },
  { email: "adviser.ruby@zentra.test", fullName: "Ms. Ferlyn T. Magbanua", employeeId: "ADV003", department: "Academic" },
  { email: "adviser.narra@zentra.test", fullName: "Mr. Dante L. Ocampo", employeeId: "ADV004", department: "Academic" },
  { email: "adviser.molave@zentra.test", fullName: "Mrs. Cheryl M. Bantay", employeeId: "ADV005", department: "Academic" },
  { email: "adviser.acacia@zentra.test", fullName: "Mr. Reymart C. Dacera", employeeId: "ADV006", department: "Academic" },
];

const EXTRA_TEACHERS = [
  { email: "teacher.math8@zentra.test", fullName: "Ms. Aileen R. Mercado", employeeId: "TCH102", department: "Mathematics" },
  { email: "teacher.science@zentra.test", fullName: "Mr. Jerome P. Lim", employeeId: "TCH103", department: "Science" },
  { email: "teacher.filipino@zentra.test", fullName: "Mrs. Nina V. Bautista", employeeId: "TCH104", department: "Filipino" },
  { email: "teacher.mapeh@zentra.test", fullName: "Mr. Christian D. Uy", employeeId: "TCH105", department: "MAPEH" },
  { email: "teacher.tle@zentra.test", fullName: "Ms. Rea A. Pacheco", employeeId: "TCH106", department: "TLE" },
  { email: "teacher.english8@zentra.test", fullName: "Mr. Noel S. Bantilan", employeeId: "TCH107", department: "English" },
];

// --------------------------------------------------------------- learners
const LEARNERS: {
  email: string;
  fullName: string;
  lrn: string;
  grade: GradeLevel;
  section: string;
  birthdate: string;
  gender: string;
  address: string;
}[] = [
  { email: "cristina.dizon@student.zentra.test", fullName: "Ma. Cristina B. Dizon", lrn: "136207010001", grade: "G7", section: "Grade 7 - Amethyst", birthdate: "2013-03-14", gender: "Female", address: "Purok 3, Brgy. Central, Mati City, Davao Oriental" },
  { email: "johnpaul.maturan@student.zentra.test", fullName: "John Paul R. Maturan", lrn: "136207010002", grade: "G7", section: "Grade 7 - Amethyst", birthdate: "2013-07-02", gender: "Male", address: "Purok 1, Brgy. Dahican, Mati City, Davao Oriental" },
  { email: "angelamae.lumactod@student.zentra.test", fullName: "Angela Mae S. Lumactod", lrn: "136207010003", grade: "G7", section: "Grade 7 - Amethyst", birthdate: "2013-11-21", gender: "Female", address: "Purok 5, Brgy. Mayo, Mati City, Davao Oriental" },
  { email: "joshua.bacalso@student.zentra.test", fullName: "Joshua E. Bacalso", lrn: "136207010004", grade: "G7", section: "Grade 7 - Amethyst", birthdate: "2013-05-30", gender: "Male", address: "Purok 2, Brgy. Matiao, Mati City, Davao Oriental" },
  { email: "samantha.ungab@student.zentra.test", fullName: "Samantha D. Ungab", lrn: "136207010005", grade: "G7", section: "Grade 7 - Amethyst", birthdate: "2013-09-18", gender: "Female", address: "Purok 4, Brgy. Sainz, Mati City, Davao Oriental" },
  { email: "karlvincent.tamayo@student.zentra.test", fullName: "Karl Vincent O. Tamayo", lrn: "136207010006", grade: "G7", section: "Grade 7 - Emerald", birthdate: "2013-01-25", gender: "Male", address: "Purok 3, Brgy. Central, Mati City, Davao Oriental" },
  { email: "nica.salazar@student.zentra.test", fullName: "Nica Mae L. Salazar", lrn: "136207010007", grade: "G7", section: "Grade 7 - Emerald", birthdate: "2013-06-11", gender: "Female", address: "Purok 6, Brgy. Dahican, Mati City, Davao Oriental" },
  { email: "dave.bautista@student.zentra.test", fullName: "Dave Anthony C. Bautista", lrn: "136207010008", grade: "G7", section: "Grade 7 - Emerald", birthdate: "2013-08-08", gender: "Male", address: "Purok 1, Brgy. Mayo, Mati City, Davao Oriental" },
  { email: "trisha.abellana@student.zentra.test", fullName: "Trisha Kaye M. Abellana", lrn: "136207010009", grade: "G7", section: "Grade 7 - Emerald", birthdate: "2013-12-02", gender: "Female", address: "Purok 5, Brgy. Matiao, Mati City, Davao Oriental" },
  { email: "ralph.lim@student.zentra.test", fullName: "Ralph Jerson T. Lim", lrn: "136207010010", grade: "G7", section: "Grade 7 - Ruby", birthdate: "2013-04-19", gender: "Male", address: "Purok 2, Brgy. Central, Mati City, Davao Oriental" },
  { email: "jessa.pacheco@student.zentra.test", fullName: "Jessa Marie A. Pacheco", lrn: "136207010011", grade: "G7", section: "Grade 7 - Ruby", birthdate: "2013-10-07", gender: "Female", address: "Purok 4, Brgy. Sainz, Mati City, Davao Oriental" },
  { email: "nico.uy@student.zentra.test", fullName: "Nico Angelo D. Uy", lrn: "136207010012", grade: "G7", section: "Grade 7 - Ruby", birthdate: "2013-02-16", gender: "Male", address: "Purok 3, Brgy. Mayo, Mati City, Davao Oriental" },
  { email: "kervinjay.abad@student.zentra.test", fullName: "Kervin Jay D. Abad", lrn: "136207020001", grade: "G8", section: "Grade 8 - Narra", birthdate: "2012-05-09", gender: "Male", address: "Purok 2, Brgy. Sainz, Mati City, Davao Oriental" },
  { email: "lovely.pineda@student.zentra.test", fullName: "Lovely Grace T. Pineda", lrn: "136207020002", grade: "G8", section: "Grade 8 - Narra", birthdate: "2012-09-30", gender: "Female", address: "Purok 4, Brgy. Matiao, Mati City, Davao Oriental" },
  { email: "mark.ocampo@student.zentra.test", fullName: "Mark Dave L. Ocampo", lrn: "136207020003", grade: "G8", section: "Grade 8 - Narra", birthdate: "2012-01-22", gender: "Male", address: "Purok 1, Brgy. Dahican, Mati City, Davao Oriental" },
  { email: "ria.bantay@student.zentra.test", fullName: "Ria Mae M. Bantay", lrn: "136207020004", grade: "G8", section: "Grade 8 - Molave", birthdate: "2012-06-27", gender: "Female", address: "Purok 6, Brgy. Central, Mati City, Davao Oriental" },
  { email: "paolo.dacera@student.zentra.test", fullName: "Paolo Miguel C. Dacera", lrn: "136207020005", grade: "G8", section: "Grade 8 - Molave", birthdate: "2012-11-13", gender: "Male", address: "Purok 5, Brgy. Mayo, Mati City, Davao Oriental" },
  { email: "shine.mercado@student.zentra.test", fullName: "Shine Marie R. Mercado", lrn: "136207020006", grade: "G8", section: "Grade 8 - Molave", birthdate: "2012-03-05", gender: "Female", address: "Purok 2, Brgy. Matiao, Mati City, Davao Oriental" },
  { email: "janus.villamor@student.zentra.test", fullName: "Janus Rafael B. Villamor", lrn: "136207020007", grade: "G8", section: "Grade 8 - Acacia", birthdate: "2012-08-21", gender: "Male", address: "Purok 4, Brgy. Sainz, Mati City, Davao Oriental" },
  { email: "fatima.sabanal@student.zentra.test", fullName: "Fatima Jane P. Sabanal", lrn: "136207020008", grade: "G8", section: "Grade 8 - Acacia", birthdate: "2012-12-09", gender: "Female", address: "Purok 3, Brgy. Central, Mati City, Davao Oriental" },
];

const PARENTS = [
  { email: "mother.dizon@parent.zentra.test", fullName: "Mrs. Elena B. Dizon", relationship: "Mother", occupation: "Public school teacher" },
  { email: "father.maturan@parent.zentra.test", fullName: "Mr. Benjamin R. Maturan", relationship: "Father", occupation: "Fisherman" },
  { email: "mother.lumactod@parent.zentra.test", fullName: "Mrs. Marilyn S. Lumactod", relationship: "Mother", occupation: "Sari-sari store owner" },
  { email: "father.bacalso@parent.zentra.test", fullName: "Mr. Rolando E. Bacalso", relationship: "Father", occupation: "Tricycle driver" },
  { email: "mother.ungab@parent.zentra.test", fullName: "Mrs. Delia D. Ungab", relationship: "Mother", occupation: "Barangay health worker" },
  { email: "father.tamayo@parent.zentra.test", fullName: "Mr. Oscar O. Tamayo", relationship: "Father", occupation: "Carpenter" },
  { email: "mother.salazar@parent.zentra.test", fullName: "Mrs. Lorna L. Salazar", relationship: "Mother", occupation: "Market vendor" },
  { email: "father.bautista@parent.zentra.test", fullName: "Mr. Cesar C. Bautista", relationship: "Father", occupation: "Construction worker" },
  { email: "mother.abellana@parent.zentra.test", fullName: "Mrs. Glenda M. Abellana", relationship: "Mother", occupation: "Laundrywoman" },
  { email: "father.lim@parent.zentra.test", fullName: "Mr. Henry T. Lim", relationship: "Father", occupation: "Hardware store owner" },
  { email: "mother.pacheco@parent.zentra.test", fullName: "Mrs. Vivian A. Pacheco", relationship: "Mother", occupation: "Barangay nutrition scholar" },
  { email: "father.uy@parent.zentra.test", fullName: "Mr. Dennis D. Uy", relationship: "Father", occupation: "Welder" },
  { email: "father.abad@parent.zentra.test", fullName: "Mr. Dante M. Abad", relationship: "Father", occupation: "Construction worker" },
  { email: "aunt.pineda@parent.zentra.test", fullName: "Ms. Rosalie T. Pineda", relationship: "Guardian", occupation: "Barangay health worker" },
  { email: "mother.ocampo@parent.zentra.test", fullName: "Mrs. Marissa L. Ocampo", relationship: "Mother", occupation: "Fish vendor" },
  { email: "mother.bantay@parent.zentra.test", fullName: "Mrs. Perlita M. Bantay", relationship: "Mother", occupation: "Homemaker" },
  { email: "father.dacera@parent.zentra.test", fullName: "Mr. Melchor C. Dacera", relationship: "Father", occupation: "Driver" },
  { email: "mother.mercado@parent.zentra.test", fullName: "Mrs. Arlene R. Mercado", relationship: "Mother", occupation: "Sari-sari store owner" },
  { email: "father.villamor@parent.zentra.test", fullName: "Mr. Rodel B. Villamor", relationship: "Father", occupation: "Farm worker" },
  { email: "mother.sabanal@parent.zentra.test", fullName: "Mrs. Jocelyn P. Sabanal", relationship: "Mother", occupation: "Public school teacher" },
];

// --------------------------------------------------------------- sections
const SECTIONS = [
  { name: "Grade 7 - Amethyst", grade: "G7" as GradeLevel, adviserCode: "ADV-7AME" },
  { name: "Grade 7 - Emerald", grade: "G7" as GradeLevel, adviserCode: "ADV-7EMR" },
  { name: "Grade 7 - Ruby", grade: "G7" as GradeLevel, adviserCode: "ADV-7RBY" },
  { name: "Grade 7 - Sapphire", grade: "G7" as GradeLevel, adviserCode: "ADV-7SPP" },
  { name: "Grade 7 - Topaz", grade: "G7" as GradeLevel, adviserCode: "ADV-7TPZ" },
  { name: "Grade 8 - Narra", grade: "G8" as GradeLevel, adviserCode: "ADV-8NRR" },
  { name: "Grade 8 - Molave", grade: "G8" as GradeLevel, adviserCode: "ADV-8MLV" },
  { name: "Grade 8 - Acacia", grade: "G8" as GradeLevel, adviserCode: "ADV-8ACC" },
  { name: "Grade 8 - Ipil", grade: "G8" as GradeLevel, adviserCode: "ADV-8IPL" },
  { name: "Grade 8 - Lauan", grade: "G8" as GradeLevel, adviserCode: "ADV-8LUN" },
  { name: "Grade 9 - Sampaguita", grade: "G9" as GradeLevel, adviserCode: "ADV-9SMP" },
  { name: "Grade 9 - Camia", grade: "G9" as GradeLevel, adviserCode: "ADV-9CAM" },
  { name: "Grade 9 - Ilang-Ilang", grade: "G9" as GradeLevel, adviserCode: "ADV-9ILG" },
  { name: "Grade 10 - Rizal", grade: "G10" as GradeLevel, adviserCode: "ADV-10RZL" },
  { name: "Grade 10 - Bonifacio", grade: "G10" as GradeLevel, adviserCode: "ADV-10BNF" },
  { name: "Grade 10 - Mabini", grade: "G10" as GradeLevel, adviserCode: "ADV-10MBN" },
  { name: "Grade 11 - STEM (Newton)", grade: "G11" as GradeLevel, adviserCode: "ADV-11NWT" },
  { name: "Grade 11 - ABM (Turing)", grade: "G11" as GradeLevel, adviserCode: "ADV-11TRG" },
  { name: "Grade 12 - STEM (Einstein)", grade: "G12" as GradeLevel, adviserCode: "ADV-12ENS" },
  { name: "Grade 12 - HUMSS (Calderon)", grade: "G12" as GradeLevel, adviserCode: "ADV-12CLD" },
];

const SUBJECTS: { name: string; code: string; grade: GradeLevel }[] = [
  { name: "Mathematics 7", code: "MATH7", grade: "G7" },
  { name: "English 7", code: "ENG7", grade: "G7" },
  { name: "Science 7", code: "SCI7", grade: "G7" },
  { name: "Filipino 7", code: "FIL7", grade: "G7" },
  { name: "Araling Panlipunan 7", code: "AP7", grade: "G7" },
  { name: "Edukasyon sa Pagpapakatao 7", code: "ESP7", grade: "G7" },
  { name: "MAPEH 7", code: "MAPEH7", grade: "G7" },
  { name: "TLE 7", code: "TLE7", grade: "G7" },
  { name: "Mathematics 8", code: "MATH8", grade: "G8" },
  { name: "English 8", code: "ENG8", grade: "G8" },
  { name: "Science 8", code: "SCI8", grade: "G8" },
  { name: "Filipino 8", code: "FIL8", grade: "G8" },
  { name: "Araling Panlipunan 8", code: "AP8", grade: "G8" },
  { name: "Edukasyon sa Pagpapakatao 8", code: "ESP8", grade: "G8" },
  { name: "MAPEH 8", code: "MAPEH8", grade: "G8" },
  { name: "TLE 8", code: "TLE8", grade: "G8" },
  { name: "Mathematics 9", code: "MATH9", grade: "G9" },
  { name: "English 9", code: "ENG9", grade: "G9" },
  { name: "Science 9", code: "SCI9", grade: "G9" },
  { name: "Filipino 9", code: "FIL9", grade: "G9" },
];

/** Roster learners without accounts — they fill the grades with no logins. */
const ROSTER_LEARNERS: { lrn: string; fullName: string; grade: GradeLevel; section: string }[] = [
  { lrn: "136207010101", fullName: "Marlon E. Cabalhin", grade: "G7", section: "Grade 7 - Sapphire" },
  { lrn: "136207010102", fullName: "Shaira D. Orquia", grade: "G7", section: "Grade 7 - Sapphire" },
  { lrn: "136207010103", fullName: "Clyde Vincent O. Suan", grade: "G7", section: "Grade 7 - Topaz" },
  { lrn: "136207010104", fullName: "Jonalyn P. Aying", grade: "G7", section: "Grade 7 - Topaz" },
  { lrn: "136207010105", fullName: "Rico M. Balos", grade: "G7", section: "Grade 7 - Topaz" },
  { lrn: "136207020101", fullName: "Nino Anthony C. Digal", grade: "G8", section: "Grade 8 - Ipil" },
  { lrn: "136207020102", fullName: "Jessa Mae L. Tabilon", grade: "G8", section: "Grade 8 - Ipil" },
  { lrn: "136207020103", fullName: "Arnel D. Panerio", grade: "G8", section: "Grade 8 - Lauan" },
  { lrn: "136207020104", fullName: "Cristy V. Montojo", grade: "G8", section: "Grade 8 - Lauan" },
  { lrn: "136207020105", fullName: "Bryan K. Estrada", grade: "G8", section: "Grade 8 - Lauan" },
  { lrn: "136207090101", fullName: "Daisy R. Ampo", grade: "G9", section: "Grade 9 - Sampaguita" },
  { lrn: "136207090102", fullName: "Edgar T. Lumasag", grade: "G9", section: "Grade 9 - Sampaguita" },
  { lrn: "136207090103", fullName: "Faith A. Manulat", grade: "G9", section: "Grade 9 - Camia" },
  { lrn: "136207090104", fullName: "Gerald P. Omandam", grade: "G9", section: "Grade 9 - Camia" },
  { lrn: "136207090105", fullName: "Hazel M. Rances", grade: "G9", section: "Grade 9 - Ilang-Ilang" },
  { lrn: "136207100101", fullName: "Ivan C. Sarmiento", grade: "G10", section: "Grade 10 - Rizal" },
  { lrn: "136207100102", fullName: "Jade L. Tampus", grade: "G10", section: "Grade 10 - Bonifacio" },
  { lrn: "136207110101", fullName: "Kaye D. Ugdang", grade: "G11", section: "Grade 11 - STEM (Newton)" },
  { lrn: "136207110102", fullName: "Lester P. Villegas", grade: "G11", section: "Grade 11 - ABM (Turing)" },
  { lrn: "136207120101", fullName: "Mika A. Ybañez", grade: "G12", section: "Grade 12 - STEM (Einstein)" },
];

const PH_SCHOOL_YEARS = [
  { name: "SY 2020-2021", start: "2020-06-01", end: "2021-03-31" },
  { name: "SY 2021-2022", start: "2021-06-07", end: "2022-04-01" },
  { name: "SY 2022-2023", start: "2022-08-22", end: "2023-07-07" },
  { name: "SY 2023-2024", start: "2023-08-29", end: "2024-07-06" },
  { name: "SY 2024-2025", start: "2024-07-29", end: "2025-06-13" },
  { name: "SY 2025-2026", start: "2025-06-16", end: "2026-04-03" },
  { name: "SY 2026-2027", start: "2026-06-08", end: "2027-04-08" },
];

const TERM_WINDOWS = [
  { n: 1, startMonth: 6, startDay: 8, endMonth: 9, endDay: 15 },
  { n: 2, startMonth: 9, startDay: 16, endMonth: 12, endDay: 18 },
  { n: 3, startMonth: 1, startDay: 4, endMonth: 4, endDay: 8 },
];

const d = (iso: string) => new Date(`${iso}T08:00:00.000Z`);
const at = (iso: string) => new Date(iso);
const rt = () => Math.random().toString(36).slice(2, 10);

/** Deterministic PRNG so a reseed produces the same demo numbers. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261216);
const pick = <T,>(arr: readonly T[], i: number) => arr[i % arr.length]!;

const WEIGHTS = { WRITTEN_WORK: 30, PERFORMANCE_TASK: 50, EXAM: 20 } as const;
const ASSESSMENT_TITLES: Record<keyof typeof WEIGHTS, string[]> = {
  WRITTEN_WORK: ["Long Quiz 1", "Long Quiz 2"],
  PERFORMANCE_TASK: ["Performance Task 1 – Real-life problem solving"],
  EXAM: ["Quarterly Examination"],
};

/** DepEd-style transmutation (integer scores; 75 is the passing mark). */
function transmute(initial: number): number {
  if (initial >= 100) return 100;
  if (initial <= 60) return 60;
  return Math.round(initial);
}

async function wipeAll() {
  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (nodeEnv === "production" && process.env.ALLOW_PROD_SEED !== "yes") {
    throw new Error("Refusing to wipe in production without ALLOW_PROD_SEED=yes");
  }
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'
    ORDER BY tablename
  `;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.tablename}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE;`);
  console.log(`Wipe: truncated ${tables.length} public tables.`);
}

async function main() {
  const t0 = Date.now();
  await prisma.$executeRawUnsafe(`ALTER TYPE "Role" ADD VALUE IF NOT EXISTS 'admin'`);
  await wipeAll();

  // ---------------------------------------------------------------- accounts
  const staffHash = await argon2.hash(STAFF_PASSWORD);
  const studentHash = await argon2.hash(STUDENT_PASSWORD);
  const parentHash = await argon2.hash(PARENT_PASSWORD);
  const adminHash = await argon2.hash("Admin2025!");

  const users: Record<string, { id: string }> = {};
  const staffUsers: { id: string; fullName: string; role: Role }[] = [];
  for (const a of ACCOUNTS) {
    const passwordHash =
      a.role === "admin" ? adminHash : a.role === "student" ? studentHash : a.role === "parent" ? parentHash : staffHash;
    const user = await prisma.user.create({
      data: { email: a.email, fullName: a.fullName, role: a.role, passwordHash, status: "active" },
    });
    users[a.role] = user;
    if (a.employeeId) {
      await prisma.staffProfile.create({
        data: {
          userId: user.id,
          employeeId: a.employeeId,
          department: a.department,
          isAdviser: a.role === "adviser",
          handledGradeLevels: a.handledGradeLevels ?? [],
          shareStudentData: a.role !== "admin",
        },
      });
      staffUsers.push({ id: user.id, fullName: a.fullName, role: a.role });
    }
  }

  const extraStaff: { id: string; fullName: string; role: Role; email: string }[] = [];
  for (const [i, t] of [...EXTRA_ADVISERS.map((x) => ({ ...x, role: "adviser" as Role, grades: ["G7", "G8"] as GradeLevel[] })), ...EXTRA_TEACHERS.map((x) => ({ ...x, role: "subject_teacher" as Role, grades: ["G7", "G8"] as GradeLevel[] }))].entries()) {
    const user = await prisma.user.create({
      data: { email: t.email, fullName: t.fullName, role: t.role, passwordHash: staffHash, status: "active" },
    });
    await prisma.staffProfile.create({
      data: {
        userId: user.id,
        employeeId: t.employeeId,
        department: t.department,
        isAdviser: t.role === "adviser",
        handledGradeLevels: t.grades,
        // The principal's honor roll and academics summaries only read sections
        // whose adviser opted in, so every seeded adviser shares.
        shareStudentData: true,
      },
    });
    staffUsers.push({ id: user.id, fullName: t.fullName, role: t.role });
    extraStaff.push({ id: user.id, fullName: t.fullName, role: t.role, email: t.email });
  }

  const admin = users.admin!;
  const principal = users.principal!;
  const registrar = users.registrar!;
  const recordKeeper = users.record_keeper!;
  const nurse = users.nurse!;
  const guidance = users.guidance_counselor!;
  const admCoord = users.adm_coordinator!;
  const subjectTeacher = users.subject_teacher!;
  const adviser = users.adviser!;
  const seededStudent = users.student!;
  const seededParent = users.parent!;

  const advisers: { id: string; fullName: string }[] = [
    { id: adviser.id, fullName: "Mrs. Marilou S. Guinto" },
    ...extraStaff.filter((s) => s.role === "adviser").map((s) => ({ id: s.id, fullName: s.fullName })),
  ];
  const subjectTeachers: { id: string; fullName: string }[] = [
    { id: subjectTeacher.id, fullName: "Mr. Arnel C. Villanueva" },
    ...extraStaff.filter((s) => s.role === "subject_teacher").map((s) => ({ id: s.id, fullName: s.fullName })),
  ];

  // ------------------------------------------------------- school years/terms
  const years: { id: string; name: string; terms: { id: string; termNumber: number; startDate: Date; endDate: Date }[] }[] = [];
  for (const [i, sy] of PH_SCHOOL_YEARS.entries()) {
    const year = await prisma.schoolYear.create({
      data: {
        name: sy.name,
        startDate: d(sy.start),
        endDate: d(sy.end),
        isActive: i === PH_SCHOOL_YEARS.length - 1,
        scheduleSharedAcrossTerms: i === PH_SCHOOL_YEARS.length - 1,
        createdBy: principal.id,
      },
    });
    const startYear = Number(sy.start.slice(0, 4));
    const terms: { id: string; termNumber: number; startDate: Date; endDate: Date }[] = [];
    for (const t of TERM_WINDOWS) {
      const row = await prisma.term.create({
        data: {
          schoolYearId: year.id,
          termNumber: t.n,
          startDate: d(`${t.startMonth >= 6 ? startYear : startYear + 1}-${String(t.startMonth).padStart(2, "0")}-${String(t.startDay).padStart(2, "0")}`),
          endDate: d(`${t.n === 3 ? startYear + 1 : startYear}-${String(t.endMonth).padStart(2, "0")}-${String(t.endDay).padStart(2, "0")}`),
        },
      });
      terms.push({ id: row.id, termNumber: row.termNumber, startDate: row.startDate!, endDate: row.endDate! });
    }
    years.push({ id: year.id, name: sy.name, terms });
  }
  const activeYear = years[years.length - 1]!;
  const previousYear = years[years.length - 2]!;
  const terms = activeYear.terms;
  const termOf = (i: number) => terms[i % 3]!;
  const allTerms = years.flatMap((y) => y.terms);

  // ------------------------------------------------------------- sections
  const sectionAdviserIndex: Record<string, number> = {
    "Grade 7 - Amethyst": 0,
    "Grade 7 - Emerald": 1,
    "Grade 7 - Ruby": 2,
    "Grade 8 - Narra": 3,
    "Grade 8 - Molave": 4,
    "Grade 8 - Acacia": 5,
  };
  const sections: Record<string, { id: string; grade: GradeLevel }> = {};
  for (const s of SECTIONS) {
    const seat = sectionAdviserIndex[s.name];
    const adviserSeat = seat === undefined ? null : advisers[seat]!;
    const row = await prisma.section.create({
      data: {
        name: s.name,
        gradeLevel: s.grade,
        schoolYearId: activeYear.id,
        adviserCode: s.adviserCode,
        adviserId: adviserSeat?.id ?? null,
        adviserLabel: adviserSeat?.fullName ?? null,
      },
    });
    sections[s.name] = { id: row.id, grade: s.grade };
  }
  const learnerSections = [...new Set(LEARNERS.map((l) => l.section))].map((name) => {
    const seat = sectionAdviserIndex[name];
    return {
      name,
      id: sections[name]!.id,
      grade: sections[name]!.grade,
      adviserId: seat === undefined ? adviser.id : advisers[seat]!.id,
    };
  });

  // -------------------------------------------------------------- subjects
  const subjects: Record<string, { id: string; grade: GradeLevel }> = {};
  for (const subj of SUBJECTS) {
    const row = await prisma.subject.create({
      data: { name: subj.name, code: subj.code, gradeLevel: subj.grade, category: "CORE" },
    });
    subjects[subj.code] = { id: row.id, grade: subj.grade };
  }

  // ------------------------------------------------------------- learners
  const learnerProfiles: { userId: string; sectionId: string; sectionName: string; lrn: string; fullName: string; grade: GradeLevel }[] = [];
  for (const [i, l] of LEARNERS.entries()) {
    const user = await prisma.user.create({
      data: {
        email: l.email,
        fullName: l.fullName,
        role: "student",
        passwordHash: studentHash,
        status: "active",
        approvedBy: registrar.id,
        approvedAt: at("2026-06-05T01:00:00.000Z"),
      },
    });
    await prisma.studentProfile.create({
      data: {
        userId: user.id,
        lrn: l.lrn,
        gradeLevel: l.grade,
        sectionId: sections[l.section]!.id,
        birthdate: d(l.birthdate),
        gender: l.gender,
        address: l.address,
        riskLevel: i < 3 ? "High" : i < 7 ? "Moderate" : "Low",
        riskCount: i < 3 ? 3 : i < 7 ? 2 : 1,
        academicFlag: i < 3,
        attendanceFlag: i >= 3 && i < 7,
        behavioralFlag: i === 1 || i === 5,
      },
    });
    learnerProfiles.push({
      userId: user.id,
      sectionId: sections[l.section]!.id,
      sectionName: l.section,
      lrn: l.lrn,
      fullName: l.fullName,
      grade: l.grade,
    });

    const p = PARENTS[i]!;
    const parentUser = await prisma.user.create({
      data: {
        email: p.email,
        fullName: p.fullName,
        role: "parent",
        passwordHash: parentHash,
        status: "active",
        approvedBy: registrar.id,
        approvedAt: at("2026-06-05T01:00:00.000Z"),
      },
    });
    await prisma.parentProfile.create({
      data: { userId: parentUser.id, occupation: p.occupation, address: l.address },
    });
    await prisma.parentStudentLink.create({
      data: { parentId: parentUser.id, studentId: user.id, relationship: p.relationship, approvedBy: registrar.id },
    });
  }

  // The canonical student/parent accounts also get profiles.
  await prisma.studentProfile.create({
    data: {
      userId: seededStudent.id,
      lrn: "136207010000",
      gradeLevel: "G7",
      sectionId: sections["Grade 7 - Amethyst"]!.id,
      birthdate: d("2013-01-08"),
      gender: "Male",
      address: "Purok 6, Brgy. Central, Mati City, Davao Oriental",
    },
  });
  await prisma.parentProfile.create({
    data: { userId: seededParent.id, occupation: "Tricycle driver", address: "Purok 6, Brgy. Central, Mati City, Davao Oriental" },
  });
  await prisma.parentStudentLink.create({
    data: { parentId: seededParent.id, studentId: seededStudent.id, relationship: "Father", approvedBy: registrar.id },
  });

  // ------------------------------------------------------- roster learners
  const rosters: { id: string; sectionId: string; lrn: string; fullName: string; grade: GradeLevel }[] = [];
  for (const r of ROSTER_LEARNERS) {
    const row = await prisma.studentRoster.create({
      data: {
        lrn: r.lrn,
        fullName: r.fullName,
        gradeLevel: r.grade,
        sectionId: sections[r.section]!.id,
        schoolYearId: activeYear.id,
        enlistedTermId: terms[0]!.id,
        learnerType: "regular",
      },
    });
    rosters.push({ id: row.id, sectionId: row.sectionId, lrn: row.lrn, fullName: r.fullName, grade: r.grade });
  }

  // ------------------------------------------------- day shapes (20 presets)
  const presetNames = ["Default", "El Niño Adjusted", "Half-Day (AM)", "Examination Week"];
  for (const [yi, year] of years.entries()) {
    for (const [pi, name] of presetNames.entries()) {
      await prisma.scheduleConfig.create({
        data: {
          schoolYearId: year.id,
          name,
          isActive: yi === years.length - 1 && pi === 0,
          startTime: pi === 2 ? "07:30" : "07:30",
          periodMins: pi === 2 ? 30 : 60,
          lunchAfter: 4,
          lunchMins: pi === 2 ? 0 : 60,
          recessAmOn: pi !== 0,
          recessAmAfter: 2,
          recessAmMins: 15,
          recessPmOn: pi !== 0,
          recessPmAfter: 6,
          recessPmMins: 15,
        },
      });
    }
  }

  // ------------------------------------------------------------- no-class days
  const noClassDates = [
    "2026-06-12", "2026-06-19", "2026-06-26", "2026-07-03", "2026-07-17",
    "2026-07-24", "2026-08-07", "2026-08-14", "2026-08-21", "2026-08-28",
    "2026-09-04", "2026-09-11", "2026-10-02", "2026-10-16", "2026-10-30",
    "2026-11-06", "2026-11-20", "2026-12-04", "2026-12-11", "2026-12-16",
  ];
  const noClassReasons = [
    "Local holiday declared by the City Government of Mati",
    "Parent–teacher conference day",
    "School-based feeding and deworming activity",
    "Division athletic meet",
    "Barangay fiesta (Sainz)",
    "Typhoon signal no. 1 — classes suspended",
    "Teachers' seminar on the MATATAG curriculum",
    "Foundation day rehearsals",
  ];
  for (const [i, date] of noClassDates.entries()) {
    await prisma.noClassDay.create({
      data: {
        date: d(date),
        scope: i % 7 === 5 ? "whole_day" : i % 5 === 0 ? "am" : i % 5 === 1 ? "pm" : "whole_day",
        reason: pick(noClassReasons, i),
        schoolYearId: activeYear.id,
        createdBy: admin.id,
      },
    });
  }

  // ------------------------------------------------------------- teacher names
  const teacherNames: { id: string; name: string; code: string; userId: string | null }[] = [];
  const namedStaff = staffUsers.slice(0, 20);
  for (const [i, staff] of namedStaff.entries()) {
    const row = await prisma.teacherName.create({
      data: {
        name: staff.fullName,
        code: `MS-${String(101 + i)}`,
        userId: i === namedStaff.length - 1 ? null : staff.id,
        attendanceVerifiedAt: i % 2 === 0 ? d("2026-06-10") : null,
      },
    });
    teacherNames.push({ id: row.id, name: row.name, code: row.code!, userId: row.userId });
  }
  const teacherNameFor = (fullName: string) => teacherNames.find((t) => t.name === fullName) ?? teacherNames[0]!;

  // -------------------------------------------------------------- timetables
  // Four core subjects per section so the honor-roll board shows a real subject
  // spread instead of two rows per awardee.
  const taughtCodes = ["MATH7", "ENG7", "FIL7", "SCI7", "MATH8", "ENG8", "FIL8", "SCI8"];
  const sectionTeacher: Record<string, { id: string; fullName: string }> = {};
  for (const s of learnerSections) {
    sectionTeacher[s.id] = s.adviserId === adviser.id ? { id: adviser.id, fullName: "Mrs. Marilou S. Guinto" } : (advisers.find((a) => a.id === s.adviserId) ?? advisers[0]!);
  }
  const mathTeacher = subjectTeachers[0]!;
  const engTeacherFor = (sectionId: string) => sectionTeacher[sectionId] ?? { id: adviser.id, fullName: "Mrs. Marilou S. Guinto" };
  const filTeacher = subjectTeachers[1] ?? subjectTeachers[0]!;
  const sciTeacher = subjectTeachers[2] ?? subjectTeachers[0]!;
  const codesForGrade = (grade: GradeLevel) =>
    grade === "G7" ? ["MATH7", "ENG7", "FIL7", "SCI7"] : ["MATH8", "ENG8", "FIL8", "SCI8"];
  /** Per-subject bias so an awardee's lowest subject is not always the same one. */
  const subjectOffset: Record<string, number> = { MATH: -2, ENG: 1, FIL: 1, SCI: 0 };
  const teacherForCode = (sectionId: string, code: string) => {
    const kind = code.slice(0, -1);
    return kind === "MATH" ? mathTeacher : kind === "ENG" ? engTeacherFor(sectionId) : kind === "FIL" ? filTeacher : sciTeacher;
  };

  for (const term of terms) {
    for (const s of learnerSections) {
      const slots: [number, number, string, string][] = [
        [1, 1, "MATH", mathTeacher.fullName],
        [1, 2, "ENG", engTeacherFor(s.id).fullName],
        [2, 1, "FIL", filTeacher.fullName],
        [2, 2, "SCI", sciTeacher.fullName],
        [3, 1, "MATH", mathTeacher.fullName],
        [3, 2, "ENG", engTeacherFor(s.id).fullName],
      ];
      for (const [day, period, kind, fullName] of slots) {
        const code = kind === "MATH" ? (s.grade === "G7" ? "MATH7" : "MATH8") : kind === "ENG" ? (s.grade === "G7" ? "ENG7" : "ENG8") : kind === "FIL" ? (s.grade === "G7" ? "FIL7" : "FIL8") : s.grade === "G7" ? "SCI7" : "SCI8";
        await prisma.sectionTimetableEntry.create({
          data: {
            sectionId: s.id,
            subjectId: subjects[code]!.id,
            termId: term.id,
            day,
            period,
            teacherNameId: teacherNameFor(fullName).id,
            status: "APPROVED",
            submittedBy: subjectTeacher.id,
            submittedAt: d("2026-06-12"),
            reviewedBy: principal.id,
            reviewedAt: d("2026-06-13"),
          },
        });
      }
    }
  }

  // --------------------------------------------------- teaching assignments
  const assignmentBySectionTermSubject: Record<string, string> = {};
  const assignments: { id: string; subjectCode: string; sectionId: string; teacherId: string; termId: string }[] = [];
  for (const term of terms) {
    for (const s of learnerSections) {
      for (const [kind, code] of [
        ["MATH", s.grade === "G7" ? "MATH7" : "MATH8"],
        ["ENG", s.grade === "G7" ? "ENG7" : "ENG8"],
        ["FIL", s.grade === "G7" ? "FIL7" : "FIL8"],
        ["SCI", s.grade === "G7" ? "SCI7" : "SCI8"],
      ] as const) {
        const teacherId = kind === "MATH" ? mathTeacher.id : kind === "ENG" ? engTeacherFor(s.id).id : kind === "FIL" ? filTeacher.id : sciTeacher.id;
        const row = await prisma.teacherSubjectAssignment.create({
          data: { teacherId, subjectId: subjects[code]!.id, sectionId: s.id, termId: term.id },
        });
        assignments.push({ id: row.id, subjectCode: code, sectionId: s.id, teacherId, termId: term.id });
        assignmentBySectionTermSubject[`${s.id}:${term.id}:${code}`] = row.id;
      }
    }
  }

  // ------------------------------------------------------------- term grants
  const grantUsers = [...advisers, mathTeacher, filTeacher, sciTeacher];
  const seenGrant = new Set<string>();
  for (const u of grantUsers) {
    for (const term of terms) {
      const key = `${u.id}:${term.id}`;
      if (seenGrant.has(key)) continue;
      seenGrant.add(key);
      await prisma.teacherTermGrant.create({
        data: {
          userId: u.id,
          termId: term.id,
          via: "code",
          teacherNameId: teacherNameFor(u.fullName).id,
          attendanceVerifiedAt: d("2026-06-10"),
          createdAt: d("2026-06-10"),
        },
      });
    }
  }
  // Top-ups so the grant table clears 20 rows even with a small adviser set.
  for (const s of staffUsers.slice(0, 3)) {
    for (const term of terms) {
      const key = `${s.id}:${term.id}`;
      if (seenGrant.has(key)) continue;
      seenGrant.add(key);
      await prisma.teacherTermGrant.create({
        data: { userId: s.id, termId: term.id, via: "adviser", teacherNameId: teacherNameFor(s.fullName).id, createdAt: d("2026-06-11") },
      });
    }
  }

  // ------------------------------------------------ roster confirmations (20+)
  for (const [ai, s] of learnerSections.entries()) {
    for (const term of terms) {
      await prisma.termRosterConfirmation.create({
        data: {
          userId: s.adviserId,
          termId: term.id,
          kind: ai < 3 ? "roster" : "classes",
          rosterFingerprint: `fp-${term.id.slice(0, 8)}-${ai}`,
          sameAsPrevious: term.termNumber > 1,
        },
      });
    }
  }
  // Two extra class-list acknowledgements so the table clears 20 rows.
  for (const term of terms.slice(0, 2)) {
    await prisma.termRosterConfirmation.create({
      data: {
        userId: advisers[0]!.id,
        termId: term.id,
        kind: "classes",
        rosterFingerprint: `fp-classes-${term.id.slice(0, 8)}`,
        sameAsPrevious: term.termNumber > 1,
      },
    });
  }

  // ---------------------------------------------------------- gradebook
  const components: Record<string, string> = {};
  for (const code of taughtCodes) {
    for (const term of terms) {
      for (const [type, weight] of Object.entries(WEIGHTS) as [keyof typeof WEIGHTS, number][]) {
        const row = await prisma.gradeComponent.create({
          data: { subjectId: subjects[code]!.id, termId: term.id, componentType: type, weightPercentage: weight },
        });
        components[`${code}:${term.id}:${type}`] = row.id;
      }
    }
  }

  const assessments: {
    id: string;
    code: string;
    sectionId: string;
    termId: string;
    type: keyof typeof WEIGHTS;
    max: number;
  }[] = [];
  for (const term of terms) {
    for (const s of learnerSections) {
      for (const code of codesForGrade(s.grade)) {
        for (const [type, titles] of Object.entries(ASSESSMENT_TITLES) as [keyof typeof WEIGHTS, string[]][]) {
          for (const [ti, title] of titles.entries()) {
            const maxScore = type === "EXAM" ? 60 : 30;
            const row = await prisma.assessment.create({
              data: {
                gradeComponentId: components[`${code}:${term.id}:${type}`]!,
                sectionId: s.id,
                title: `${title} — ${term.termNumber === 1 ? "First" : term.termNumber === 2 ? "Second" : "Third"} Trimester`,
                maxScore,
                dateGiven: d(`${term.startDate.toISOString().slice(0, 10)}`),
                createdBy: teacherForCode(s.id, code).id,
              },
            });
            assessments.push({ id: row.id, code, sectionId: s.id, termId: term.id, type, max: maxScore });
            void ti;
          }
        }
      }
    }
  }

  // Scores per learner. Base ability drifts by term so the trend lines move.
  // Three bands so every board has its cast: the flagged learners (High risk),
  // the middle of the pack, and a top band that clears the DepEd academic
  // excellence award (general average >= 90, no subject below 80) and fills the
  // principal's honor-roll board.
  const abilityFor = (learnerIndex: number, termNumber: number) => {
    const base = learnerIndex < 3 ? 76 : learnerIndex < 7 ? 84 : 91 + ((learnerIndex - 7) % 5);
    const drift = termNumber === 1 ? -1 : termNumber === 2 ? 1 : 2;
    const noise = Math.floor(rng() * 5) - 2;
    return Math.max(65, Math.min(99, base + drift + noise));
  };

  const studentGradeRows: {
    assessmentId: string;
    studentId: string;
    rawScore: number;
    percentageScore: number;
  }[] = [];

  const finalGradeRows: {
    studentId: string;
    subjectId: string;
    termId: string;
    computedAverage: number;
    transmutedGrade: number;
    remarks: "Passed" | "Failed";
    lockStatus: "locked";
    lockedBy: string;
    lockedAt: Date;
  }[] = [];

  for (const [li, learner] of learnerProfiles.entries()) {
    for (const term of terms) {
      let betterThanBefore = 0;
      for (const code of codesForGrade(learner.grade)) {
        const classAssessments = assessments.filter((a) => a.code === code && a.termId === term.id && a.sectionId === learner.sectionId);
        const subjectAbility = abilityFor(li, term.termNumber) + (subjectOffset[code.slice(0, -1)] ?? 0);
        let weighted = 0;
        let weightTotal = 0;
        for (const a of classAssessments) {
          const typeNoise = a.type === "EXAM" ? -2 : a.type === "PERFORMANCE_TASK" ? 2 : 0;
          const pct = Math.max(55, Math.min(100, subjectAbility + typeNoise + Math.floor(rng() * 9) - 4));
          const raw = Math.round((pct / 100) * a.max);
          studentGradeRows.push({
            assessmentId: a.id,
            studentId: learner.userId,
            rawScore: raw,
            percentageScore: Math.round((raw / a.max) * 10000) / 100,
          });
          weighted += pct * WEIGHTS[a.type];
          weightTotal += WEIGHTS[a.type];
        }
        const initial = weightTotal > 0 ? weighted / weightTotal : 75;
        const finalScore = Math.round(initial * 100) / 100;
        const transmuted = transmute(finalScore);
        if (transmuted >= 75) betterThanBefore++;
        finalGradeRows.push({
          studentId: learner.userId,
          subjectId: subjects[code]!.id,
          termId: term.id,
          computedAverage: finalScore,
          transmutedGrade: transmuted,
          remarks: transmuted >= 75 ? "Passed" : "Failed",
          lockStatus: "locked",
          lockedBy: teacherForCode(learner.sectionId, code).id,
          lockedAt: d(term.endDate.toISOString().slice(0, 10)),
        });
      }
      void betterThanBefore;
    }
  }

  await prisma.studentGrade.createMany({ data: studentGradeRows });
  await prisma.finalGrade.createMany({ data: finalGradeRows });
  for (const [ri, r] of rosters.entries()) {
    for (const term of terms) {
      await prisma.finalGrade.create({
        data: {
          rosterId: r.id,
          subjectId: subjects[r.grade === "G7" ? "MATH7" : r.grade === "G8" ? "MATH8" : "MATH9"]!.id,
          termId: term.id,
          computedAverage: 78 + (ri % 10),
          transmutedGrade: 78 + (ri % 10),
          remarks: "Passed",
          lockStatus: "locked",
          lockedBy: mathTeacher.id,
          lockedAt: d(term.endDate.toISOString().slice(0, 10)),
        },
      });
    }
  }

  // ------------------------------------------------------------ attendance
  // Marks land on the dates the section timetable actually meets (day 1 =
  // Monday, matching `elapsedSubjectMeetupDates`), skipping weekends and the
  // no-class days that cancel the morning. That is what makes the risk
  // engine's subject-average presence and the honor-roll gate see a real
  // denominator instead of 0%-present every day.
  const attendanceRows: {
    studentId: string;
    sectionId: string;
    date: Date;
    session: "AM" | "PM";
    status: "present" | "absent" | "late" | "excused";
    recordedBy: string;
    termId: string;
    subjectId: string;
    assignmentId: string;
    slot: number;
  }[] = [];

  // Mirrors the seeded grid: MATH and ENG meet Mon+Wed, FIL and SCI meet Tue.
  const subjectMeetupDays: Record<string, number[]> = { MATH: [1, 3], ENG: [1, 3], FIL: [2], SCI: [2] };
  const noClassByDate = new Map<string, string>();
  for (const [ni, date] of noClassDates.entries()) {
    noClassByDate.set(date, ni % 7 === 5 ? "whole_day" : ni % 5 === 0 ? "am" : ni % 5 === 1 ? "pm" : "whole_day");
  }
  const attendanceStatusFor = (learnerIndex: number, meetup: number): "present" | "absent" | "late" => {
    if (learnerIndex >= 7) return meetup % 12 === 0 ? "late" : "present";
    if (learnerIndex < 3) {
      const r = (learnerIndex * 7 + meetup * 5) % 10;
      return r < 5 ? "absent" : r < 6 ? "late" : "present";
    }
    const r = (learnerIndex * 5 + meetup * 3) % 10;
    return r < 3 ? "absent" : r === 3 ? "late" : "present";
  };
  const todayMs = Date.now();
  for (const term of terms) {
    const lastMs = Math.min(term.endDate.getTime(), todayMs);
    if (lastMs < term.startDate.getTime()) continue; // term 3 is still ahead
    for (const [li, learner] of learnerProfiles.entries()) {
      for (const code of codesForGrade(learner.grade)) {
        const kind = code.slice(0, -1);
        const meetDays = subjectMeetupDays[kind] ?? [];
        const assignmentId = assignmentBySectionTermSubject[`${learner.sectionId}:${term.id}:${code}`]!;
        let meetup = 0;
        for (let ms = term.startDate.getTime(); ms <= lastMs; ms += 86_400_000) {
          const date = new Date(ms);
          const dow = date.getUTCDay();
          const day = dow === 0 ? 7 : dow;
          if (!meetDays.includes(day)) continue;
          const key = date.toISOString().slice(0, 10);
          const scope = noClassByDate.get(key);
          if (scope === "whole_day" || scope === "am") continue; // every seeded class sits in the morning
          meetup += 1;
          attendanceRows.push({
            studentId: learner.userId,
            sectionId: learner.sectionId,
            date,
            session: "AM",
            status: attendanceStatusFor(li, meetup),
            recordedBy: sectionTeacher[learner.sectionId]?.id ?? adviser.id,
            termId: term.id,
            subjectId: subjects[code]!.id,
            assignmentId,
            slot: 1,
          });
        }
      }
    }
  }
  await prisma.attendanceRecord.createMany({ data: attendanceRows });

  for (const [i, r] of rosters.entries()) {
    await prisma.attendanceRecordLegacy.create({
      data: {
        id: `legacy-att-${rt()}-${i}`,
        rosterId: r.id,
        sectionId: r.sectionId,
        date: d(pick(["2026-07-06", "2026-07-07", "2026-07-08", "2026-07-09", "2026-07-10"], i)),
        session: i % 2 === 0 ? "AM" : "PM",
        status: pick(["present", "late", "absent", "excused"] as const, i),
        recordedBy: adviser.id,
        termId: terms[0]!.id,
      },
    });
  }

  // ---------------------------------------------------- anecdotal + folders
  const folders: { id: string; ownerId: string }[] = [];
  const folderNames = ["Behavioral Concerns", "Academic Follow-ups", "Attendance Notes", "Health Referrals"];
  for (const [oi, owner] of advisers.entries()) {
    for (const [fi, name] of folderNames.entries()) {
      folders.push(await prisma.anecdotalFolder.create({ data: { ownerId: owner.id, name: `${name} — ${owner.fullName.split(" ").slice(-1)[0]}` } }));
      void fi;
    }
  }

  const categories = ["behavioral", "bullying", "academic", "attendance", "health"] as const;
  const anecdoteTexts = [
    "Repeatedly talking with seatmates during Mathematics class despite verbal reminders.",
    "Reported by classmates for teasing a Grade 7 learner during recess.",
    "Submitted three consecutive missing written works in English.",
    "Absent for four consecutive days without a letter from the parent.",
    "Complained of recurring headache and dizziness after the flag ceremony.",
    "Caught using a mobile phone during class hours; device was turned over to the adviser.",
    "Showed improvement in recitation after a week of peer tutoring.",
    "Left the classroom without permission during the TLE workshop.",
    "Failed to submit the required project output for two weeks.",
    "Was involved in a minor argument with a classmate over a borrowed book.",
  ];
  const observers = advisers;

  const anecdoteRows: { id: string; studentId: string; sectionId: string; termId: string; category: (typeof categories)[number]; observerId: string }[] = [];
  for (let i = 0; i < 44; i++) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const observer = observers[i % observers.length]!;
    const term = termOf(i);
    const row = await prisma.anecdotalRecord.create({
      data: {
        studentId: learner.userId,
        observerId: observer.id,
        sectionId: learner.sectionId,
        observationDatetime: new Date(term.startDate.getTime() + (7 + (i % 20)) * 24 * 60 * 60 * 1000 + 2 * 60 * 60 * 1000),
        descriptionOfIncident: pick(anecdoteTexts, i),
        descriptionOfLocation: pick(["Room 204, MSAT Main Building", "School grounds near the canteen", "TLE workshop room", "Library"], i),
        notesRecommendationsActions: "Discussed with the learner; parent informed through the adviser's logbook.",
        classPerformance: pick(["Satisfactory", "Needs improvement", "Very satisfactory"], i),
        attendanceSummary: pick(["2 absences, 1 late this month", "No absences this month", "1 absence, 3 lates this month"], i),
        termId: term.id,
        category: pick(categories, i),
        confidentialityLevel: "restricted",
        folderId: pick(folders, i).id,
        signedBy: observer.id,
        signedAt: new Date(term.startDate.getTime() + (8 + (i % 20)) * 24 * 60 * 60 * 1000),
      },
    });
    anecdoteRows.push({ id: row.id, studentId: learner.userId, sectionId: learner.sectionId, termId: term.id, category: pick(categories, i), observerId: observer.id });
  }

  for (const [i, a] of anecdoteRows.slice(0, 24).entries()) {
    await prisma.anecdotalRecordFollowup.create({
      data: {
        anecdotalRecordId: a.id,
        followupBy: pick(observers, i).id,
        followupDate: new Date(new Date().getTime() - (24 - i) * 24 * 60 * 60 * 1000),
        notes: pick(
          [
            "Follow-up conference held; learner committed to improved attendance.",
            "Parent was contacted by phone and acknowledged the report.",
            "Learner was referred to the guidance office for counseling.",
            "Behavior contract signed by the learner and the adviser.",
          ],
          i,
        ),
      },
    });
  }

  // --------------------------------------------------------------- referrals
  const guidanceReferralSpec = [
    { status: "in_progress", reason: "Repeated classroom disruption affecting the section's recitation schedule." },
    { status: "resolved", reason: "Learner reported being teased by older students along the corridor." },
    { status: "follow_up", reason: "Frequent absenteeism; the learner's family needs follow-up." },
    { status: "info_requested", reason: "Behavioral concern in three subjects; more details requested from the adviser." },
    { status: "escalated", reason: "Bullying incident escalated to the guidance office." },
    { status: "pending", reason: "Learner appears withdrawn and refuses to join group activities." },
  ] as const;
  const nurseReferralSpec = [
    { status: "in_progress", reason: "Frequent headache and dizziness reported during class hours." },
    { status: "dismissed", reason: "Minor wound on the right hand from a TLE workshop activity." },
    { status: "resolved", reason: "Recurring stomach ache; learner was advised on meal habits." },
    { status: "pending", reason: "Fever and body ache; learner needs to be checked at the clinic." },
  ] as const;

  const referrals: { id: string; target: string; studentId: string; termId: string; status: string }[] = [];
  let anecdoteCursor = 0;

  const makeReferral = async (
    target: "guidance_counselor" | "nurse" | "adm_coordinator",
    learnerIndex: number,
    termIndex: number,
    status: "pending" | "in_progress" | "resolved" | "escalated" | "info_requested" | "dismissed" | "follow_up",
    reason: string,
  ) => {
    const anecdote = anecdoteRows[anecdoteCursor % anecdoteRows.length]!;
    anecdoteCursor++;
    const learner = learnerProfiles[learnerIndex % learnerProfiles.length]!;
    const row = await prisma.referral.create({
      data: {
        anecdotalRecordId: anecdote.id,
        referredToRole: target,
        referredBy: pick(observers, learnerIndex).id,
        reason,
        status,
        priority: learnerIndex < 4 ? "high" : "normal",
        notes: "Referred after a follow-up conference with the learner.",
        studentId: learner.userId,
        termId: terms[termIndex]!.id,
        // The teacher picks the reviewer who endorses the case; only an endorsed
        // referral reaches the coordinator desk.
        consultReviewer: target === "adm_coordinator" ? (learnerIndex % 2 === 0 ? "guidance_counselor" : "nurse") : target,
        consultReviewedAt: terms[termIndex]!.startDate,
        referralFormReady: true,
        acceptedAt: terms[termIndex]!.startDate,
        resolutionSummary: status === "resolved" ? "Case closed after the learner's attendance and grades improved." : null,
        resolvedAt: status === "resolved" ? new Date(terms[termIndex]!.endDate.getTime() - 5 * 24 * 60 * 60 * 1000) : null,
      },
    });
    referrals.push({ id: row.id, target, studentId: learner.userId, termId: terms[termIndex]!.id, status });
    return row;
  };

  const guidanceReferrals = [];
  for (let i = 0; i < 12; i++) {
    const spec = pick(guidanceReferralSpec, i);
    guidanceReferrals.push(await makeReferral("guidance_counselor", i, i % 3, spec.status, spec.reason));
  }
  const nurseReferrals = [];
  for (let i = 0; i < 8; i++) {
    const spec = pick(nurseReferralSpec, i);
    nurseReferrals.push(await makeReferral("nurse", i + 3, (i + 1) % 3, spec.status, spec.reason));
  }
  const admReferrals = [];
  for (let i = 0; i < 20; i++) {
    admReferrals.push(
      await makeReferral(
        "adm_coordinator",
        i,
        i % 3,
        i % 4 === 0 ? "escalated" : "in_progress",
        "Family requested ADM assessment for continued learning while working.",
      ),
    );
  }

  // ------------------------------------------------------ counseling sessions
  const sessions: { id: string; referralId: string | null; interventionId: string | null }[] = [];
  const sessionTypes = ["individual", "parent_conference", "group", "home_visit"];
  for (let i = 0; i < 24; i++) {
    const ref = pick(guidanceReferrals, i);
    const term = terms.find((t) => t.id === referrals.find((r) => r.id === ref.id)?.termId) ?? terms[0]!;
    const scheduled = new Date(term.startDate.getTime() + (10 + i * 2) * 24 * 60 * 60 * 1000 + 60 * 60 * 1000);
    const completed = i % 4 !== 3;
    const row = await prisma.counselingSession.create({
      data: {
        referralId: ref.id,
        sessionType: pick(sessionTypes, i),
        scheduledAt: scheduled,
        venue: pick(["Guidance Office, MSAT", "MSAT Conference Room", "Home visit"], i),
        status: completed ? "completed" : "scheduled",
        sessionNotes: completed ? "Learner shared the situation at home and agreed on a support plan." : null,
        outcome: completed ? "Learner agreed to a behavior contract with the adviser." : null,
        cancelReason: null,
        createdBy: guidance.id,
        completedAt: completed ? scheduled : null,
      },
    });
    sessions.push({ id: row.id, referralId: ref.id, interventionId: null });
  }

  // ------------------------------------------------------------ interventions
  const interventionRows: { id: string; studentId: string; termId: string; level: "High" | "Moderate" | "Low" }[] = [];
  const actions = [
    "Weekly counseling session and behavior contract monitoring.",
    "Parent-teacher conference and daily attendance monitoring.",
    "Referral to the school nurse for recurring headaches; stress management.",
    "Home visitation with the barangay and ADM orientation.",
    "Peer tutoring in Mathematics after class.",
  ];
  const levels = ["High", "High", "Moderate", "Moderate", "Low"] as const;
  for (let i = 0; i < 20; i++) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const level = pick(levels, i);
    const term = termOf(i);
    const row = await prisma.intervention.create({
      data: {
        studentId: learner.userId,
        riskLevelAtFlag: level,
        recommendedAction: pick(actions, i),
        assignedTo: guidance.id,
        assignedAt: new Date(term.startDate.getTime() + 14 * 24 * 60 * 60 * 1000),
        approvalStatus: i % 3 === 0 ? "pending" : "approved",
        outcomeStatus: i % 4 === 0 ? "resolved" : i % 5 === 0 ? "unresolved" : "ongoing",
        outcomeNotes: i % 4 === 0 ? "Learner showed improvement in the last two weeks." : null,
        priority: level === "High" ? "high" : "normal",
        termId: term.id,
      },
    });
    interventionRows.push({ id: row.id, studentId: learner.userId, termId: term.id, level });
  }

  // Follow-up sessions hang off interventions (same session flow).
  for (let i = 0; i < 10; i++) {
    const intervention = pick(interventionRows, i);
    const term = terms.find((t) => t.id === intervention.termId)!;
    const scheduled = new Date(term.startDate.getTime() + (20 + i) * 24 * 60 * 60 * 1000);
    const row = await prisma.counselingSession.create({
      data: {
        interventionId: intervention.id,
        sessionType: pick(sessionTypes, i + 1),
        scheduledAt: scheduled,
        venue: "Guidance Office, MSAT",
        status: i % 3 === 0 ? "scheduled" : "completed",
        sessionNotes: i % 3 === 0 ? null : "Follow-up on the intervention plan; learner is progressing.",
        outcome: i % 3 === 0 ? null : "Plan adjusted; learner remains monitored.",
        createdBy: guidance.id,
        completedAt: i % 3 === 0 ? null : scheduled,
      },
    });
    sessions.push({ id: row.id, referralId: null, interventionId: intervention.id });
  }

  for (let i = 0; i < 20; i++) {
    const session = pick(sessions, i);
    await prisma.clinicSessionAttachment.create({
      data: {
        sessionId: session.id,
        fileUrl: `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/referral-docs/sessions/session-${i + 1}-notes.pdf`,
        fileName: `counseling-session-${i + 1}-notes.pdf`,
        mimeType: "application/pdf",
        fileSize: 184_320 + i * 2048,
        uploadedBy: session.referralId ? guidance.id : nurse.id,
      },
    });
  }

  // ------------------------------------------------- health + home visitation
  const healthSpec = [
    { complaint: "Headache and dizziness", diagnosis: "Tension headache", treatment: "Rest at the clinic, 500 ml oral hydration; advised to see a physician if it recurs." },
    { complaint: "Stomach ache", diagnosis: "Mild gastritis", treatment: "Antacid given; advised to eat breakfast before coming to school." },
    { complaint: "Minor cut on the right hand", diagnosis: "Superficial laceration", treatment: "Wound cleaned and dressed; tetanus status verified with the parent." },
    { complaint: "Fever, 38.1°C", diagnosis: "Viral fever", treatment: "Paracetamol given; parent notified and learner sent home." },
    { complaint: "Sprained ankle during PE", diagnosis: "Grade 1 ankle sprain", treatment: "RICE protocol applied; advised 3 days rest and follow-up." },
  ];
  for (let i = 0; i < 20; i++) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const term = termOf(i + 1);
    const h = pick(healthSpec, i);
    await prisma.healthRecord.create({
      data: {
        studentId: learner.userId,
        referralId: pick(nurseReferrals, i).id,
        visitDatetime: new Date(term.startDate.getTime() + (7 + i) * 24 * 60 * 60 * 1000 + 60 * 60 * 1000),
        complaint: h.complaint,
        diagnosis: h.diagnosis,
        treatmentGiven: h.treatment,
        recordedBy: nurse.id,
        termId: term.id,
        confidentialityLevel: "restricted",
      },
    });
  }

  const visitSpec = [
    { home: "Concrete house, 2 rooms, with electricity and running water.", family: "Both parents employed; learner shares a study area with two siblings." },
    { home: "Semi-concrete house near the shoreline; affected by high tide.", family: "Father is a fisherman; learner helps with the family livelihood before school." },
    { home: "Sari-sari store at the front of the residence.", family: "Mother manages the store; learner minds the store after class." },
    { home: "Boarding house shared with relatives.", family: "Father works out of town; learner stays with an aunt." },
    { home: "Barangay housing unit.", family: "Guardian is a barangay health worker; learner's mother works abroad." },
  ];
  for (let i = 0; i < 20; i++) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const term = termOf(i + 2);
    const v = pick(visitSpec, i);
    await prisma.homeVisitationRecord.create({
      data: {
        studentId: learner.userId,
        referralId: pick(guidanceReferrals, i).id,
        personVisited: pick(PARENTS, i).fullName + " (Parent/Guardian)",
        homeCondition: v.home,
        familyCondition: v.family,
        agreements: "Parent will monitor the learner's attendance weekly and inform the adviser of any absence.",
        certificationBy: guidance.id,
        termId: term.id,
        confidentialityLevel: "restricted",
      },
    });
  }

  // -------------------------------------------------------------------- ADM
  // Stage spread tuned to the two coordinator boards: 10 cases sit across the
  // four referral stages (3/3/2/2) and 10 are enrolled (5 monitoring + 5
  // completed), so /coordinator/referrals and /coordinator/enrolled each list a
  // full page of demo rows instead of two or three.
  const referralStages = ["meeting_parents", "home_visitation", "certification", "principal_approval"] as const;
  const enrolledStages = ["enrollment_monitoring", "completion"] as const;
  const admStages = ["anecdotal", "consultation", ...referralStages, ...enrolledStages] as const;
  const admProfiles: { id: string; studentId: string; referralId: string; termId: string; stage: (typeof admStages)[number] }[] = [];
  for (const [i, ref] of admReferrals.entries()) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const stage = i < 10 ? referralStages[i % referralStages.length]! : enrolledStages[(i - 10) % enrolledStages.length]!;
    const approved = stage === "enrollment_monitoring" || stage === "completion";
    const term = terms[i % 3]!;
    const row = await prisma.admLearnerProfile.create({
      data: {
        studentId: learner.userId,
        referralId: ref.id,
        eligibilityStatus: approved ? "eligible" : i % 7 === 0 ? "ineligible" : "pending",
        stage,
        preparedBy: admCoord.id,
        approvedBy: approved ? principal.id : null,
        // Approvals land in the last five days so the principal's recently
        // approved lane and the coordinator's enrolled board both look alive.
        approvedAt: approved ? new Date(Date.now() - (i - 9) * 12 * 60 * 60 * 1000) : null,
        certificationDetails: {
          reason: "Alternative Delivery Mode due to family livelihood constraints",
          reviewedBy: "ADM Coordinator",
        },
        termId: term.id,
        confidentialityLevel: "restricted",
      },
    });
    admProfiles.push({ id: row.id, studentId: learner.userId, referralId: ref.id, termId: term.id, stage });
  }

  const meetingVenues = ["school", "home"] as const;
  for (const [i, profile] of admProfiles.entries()) {
    const meeting = await prisma.admParentMeeting.create({
      data: {
        admLearnerProfileId: profile.id,
        referralId: profile.referralId,
        recordedBy: admCoord.id,
        meetingDatetime: new Date(new Date(profile.termId === terms[0]!.id ? "2026-08-25T02:00:00.000Z" : profile.termId === terms[1]!.id ? "2026-11-10T02:00:00.000Z" : "2026-12-10T02:00:00.000Z").getTime() + i * 60 * 60 * 1000),
        venue: pick(meetingVenues, i),
        attended: i % 5 !== 3,
        parentConfirmedAt: i % 5 !== 3 ? new Date(new Date().getTime() - (20 - i) * 24 * 60 * 60 * 1000) : null,
        minutesOfMeeting: "Orientation on the ADM program, module release schedule and submission expectations.",
        attendanceLogbookRef: `ADM-LOG-2026-${String(i + 1).padStart(3, "0")}`,
        attendees: [
          { name: "ADM Coordinator", role: "adm_coordinator" },
          { name: "Adviser", role: "teacher" },
          { name: "Parent/Guardian", role: "parent" },
        ],
      },
    });
    await prisma.admMeetingInvitee.create({ data: { meetingId: meeting.id, userId: pick([adviser.id, guidance.id, principal.id, nurse.id, admCoord.id], i) } });
    await prisma.admMeetingAttachment.create({
      data: {
        meetingId: meeting.id,
        fileUrl: `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/referral-docs/adm/meeting-${i + 1}-minutes.pdf`,
        fileName: `adm-meeting-${i + 1}-minutes.pdf`,
        mimeType: "application/pdf",
        fileSize: 96_256,
        uploadedBy: admCoord.id,
      },
    });
    for (let m = 0; m < 2; m++) {
      await prisma.admModule.create({
        data: {
          admLearnerProfileId: profile.id,
          moduleName: `Trimester ${(m % 3) + 1} Module ${m + 1} – ${learnerProfiles[i % learnerProfiles.length]!.grade === "G7" ? "Mathematics 7" : "Mathematics 8"}`,
          releaseDate: d("2026-08-25"),
          dueDate: d("2026-09-08"),
          submitted: i % 2 === 0,
          submissionDate: i % 2 === 0 ? d("2026-09-06") : null,
          submissionUrl: i % 2 === 0 ? `https://drive.google.com/file/d/msat-adm-module-${i + 1}` : null,
          studentSubmissionUrl: i % 2 === 0 ? `https://drive.google.com/file/d/msat-adm-answer-${i + 1}` : null,
          recordedBy: admCoord.id,
        },
      });
    }
    await prisma.admDevice.create({
      data: {
        admLearnerProfileId: profile.id,
        deviceType: i % 2 === 0 ? "Tablet" : "Laptop",
        deviceSerial: `MSAT-ADM-2026-${String(i + 1).padStart(4, "0")}`,
        issuedBy: admCoord.id,
        issuedDate: d("2026-08-25"),
        returnedDate: null,
        conditionNotes: "Issued in good condition with charger and case.",
      },
    });
    await prisma.admForm.create({
      data: {
        admLearnerProfileId: profile.id,
        formType: profile.stage === "completion" || profile.stage === "enrollment_monitoring" ? "PRINCIPAL_SIGNAGE" : pick(["REFERRAL_FORM", "ANECDOTAL_REPORT", "CERTIFICATION", "MINUTES_OF_MEETING", "HV_FORM"] as const, i),
        title: `ADM form — ${learnerProfiles[i % learnerProfiles.length]!.fullName}`,
        fileUrl: `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/referral-docs/adm/form-${i + 1}.pdf`,
        status: i % 3 === 0 ? "pending" : i % 3 === 1 ? "submitted" : "verified",
        uploadedBy: admCoord.id,
        notes: "Scanned copy filed with the ADM coordinator.",
      },
    });
  }

  // ------------------------------------------------------------- advisory modules
  const modules: { id: string; sectionId: string }[] = [];
  const moduleNames = [
    "Homeroom Guidance Module 1 – Self-awareness",
    "Homeroom Guidance Module 2 – Family and community",
    "Reading Intervention 1 – Context clues",
    "Reading Intervention 2 – Main idea",
    "Values Formation – Respect and responsibility",
    "Career Guidance – Knowing my strengths",
    "Study Skills – Managing my time",
    "Digital Citizenship – Safe online behavior",
  ];
  for (let i = 0; i < 20; i++) {
    const section = learnerSections[i % learnerSections.length]!;
    const term = termOf(i);
    const row = await prisma.advisoryModule.create({
      data: {
        sectionId: section.id,
        termId: term.id,
        kind: i % 5 === 0 ? "adm" : "general",
        moduleName: pick(moduleNames, i),
        moduleUrl: `https://drive.google.com/file/d/msat-advisory-module-${i + 1}`,
        description: "Answer the activity sheet and submit through the adviser's link.",
        releaseDate: new Date(term.startDate.getTime() + 20 * 24 * 60 * 60 * 1000),
        dueDate: new Date(term.startDate.getTime() + 34 * 24 * 60 * 60 * 1000),
        createdBy: section.adviserId,
      },
    });
    modules.push({ id: row.id, sectionId: section.id });
  }
  const submissionKinds = ["link", "file", "physical"] as const;
  for (const [i, m] of modules.entries()) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const kind = pick(submissionKinds, i);
    await prisma.advisoryModuleSubmission.create({
      data: {
        moduleId: m.id,
        studentId: learner.userId,
        submissionUrl: kind === "link" ? `https://docs.google.com/document/d/msat-submission-${i + 1}` : null,
        submissionKind: kind,
        fileUrl: kind === "file" ? `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/zentra-docs/advisory/submission-${i + 1}.pdf` : null,
        fileName: kind === "file" ? `advisory-submission-${i + 1}.pdf` : null,
        fileMimeType: kind === "file" ? "application/pdf" : null,
        fileSize: kind === "file" ? 245_760 : null,
        submitted: true,
        submittedAt: new Date(new Date().getTime() - (20 - i) * 24 * 60 * 60 * 1000),
        remarks: kind === "physical" ? "Passed in person to the adviser." : "Submitted on time.",
        recordedBy: learnerSections[i % learnerSections.length]!.adviserId,
      },
    });
  }

  // -------------------------------------------------------- self reflections
  for (let i = 0; i < 20; i++) {
    const learner = learnerProfiles[i]!;
    const kind = pick(submissionKinds, i + 1);
    const term = termOf(i);
    await prisma.selfReflection.create({
      data: {
        studentId: learner.userId,
        termId: term.id,
        sectionId: learner.sectionId,
        submissionKind: kind,
        submissionUrl: kind === "link" ? `https://docs.google.com/document/d/msat-reflection-${i + 1}` : null,
        fileUrl: kind === "file" ? `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/zentra-docs/self-reflections/reflection-${i + 1}.pdf` : null,
        fileName: kind === "file" ? `self-reflection-${i + 1}.pdf` : null,
        fileMimeType: kind === "file" ? "application/pdf" : null,
        fileSize: kind === "file" ? 182_272 : null,
        remarks: kind === "physical" ? "Handed my written reflection to my adviser." : "My reflection for this term.",
        submittedAt: new Date(term.startDate.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    });
  }

  // -------------------------------------------------------------------- SF10
  const sf10Records: { id: string; lrn: string; learnerName: string; grade: GradeLevel; desk: "record_keeper" | "registrar" }[] = [];
  const sf10Targets: { lrn: string; name: string; grade: GradeLevel; desk: "record_keeper" | "registrar" }[] = [
    ...learnerProfiles.map((l) => ({ lrn: l.lrn, name: l.fullName, grade: l.grade, desk: "record_keeper" as const })),
  ];
  // Roster-only learners at the registrar band (G11/G12) round the vault out.
  for (const r of rosters.filter((x) => x.grade === "G11" || x.grade === "G12")) {
    sf10Targets.push({ lrn: r.lrn, name: r.fullName, grade: r.grade, desk: "registrar" });
  }
  for (const [i, s] of sf10Targets.entries()) {
    const learner = learnerProfiles[i % learnerProfiles.length]!;
    const term = termOf(i);
    const status = i % 5 === 0 ? "released" : i % 3 === 0 ? "attach" : "available";
    const rec = await prisma.sf10Record.create({
      data: {
        lrn: s.lrn,
        learnerName: s.name,
        gradeLevel: s.grade,
        desk: s.desk,
        source: i % 2 === 0 ? "ocr_upload" : "manual",
        status,
        uploadedFileUrl: `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/zentra-docs/sf10/${s.lrn}-SF10.pdf`,
        uploadedAt: d("2026-07-01"),
        ocrExtractedData: { lrn: s.lrn, name: s.name, school: "Mati School of Arts and Trades" },
        verifiedBy: status === "attach" ? null : s.desk === "record_keeper" ? recordKeeper.id : registrar.id,
        verifiedAt: status === "attach" ? null : d("2026-07-03"),
        validatedBy: status === "attach" ? null : s.desk === "record_keeper" ? recordKeeper.id : registrar.id,
        validatedAt: status === "attach" ? null : d("2026-07-05"),
        releasedAt: status === "released" ? d("2026-07-08") : null,
        currentVersion: 1,
      },
    });
    sf10Records.push({ id: rec.id, lrn: s.lrn, learnerName: s.name, grade: s.grade, desk: s.desk });
    await prisma.sf10RecordVersion.create({
      data: {
        sf10RecordId: rec.id,
        versionNumber: 1,
        dataSnapshot: {
          lrn: s.lrn,
          learnerName: s.name,
          gradeLevel: s.grade,
          subjects: { "Mathematics 7": 88 + (i % 6), "English 7": 90 - (i % 5) },
          term: term.termNumber,
        },
        changedBy: s.desk === "record_keeper" ? recordKeeper.id : registrar.id,
        changeReason: "Initial upload from the learner's previous school record",
      },
    });
    await prisma.sf10Submission.create({
      data: {
        recordId: rec.id,
        versionNumber: 1,
        lrn: s.lrn,
        learnerName: s.name,
        gradeLevel: s.grade,
        desk: s.desk,
        sectionId: learner.sectionId,
        sectionName: learner.sectionName,
        termNumber: term.termNumber,
        schoolYearName: activeYear.name,
        adviserId: adviser.id,
        fileUrl: `https://fqqhezpdniohylybujhp.supabase.co/storage/v1/object/public/zentra-docs/sf10/${s.lrn}-autofill.pdf`,
        extraction: { subjects: 2, quarters: [term.termNumber] },
        status: i % 4 === 0 ? "pending" : i % 4 === 1 ? "approved" : "rejected",
        note: i % 4 === 2 ? "Grade block is incomplete; re-run after the term is locked." : null,
        reviewedBy: s.desk === "record_keeper" ? recordKeeper.id : registrar.id,
        reviewedAt: d("2026-07-12"),
      },
    });
  }

  const accessReasons = [
    "Verify the learner's grades for the SF10 auto-fill.",
    "Confirm the SF10 record of a transferee before grading.",
    "Cross-check the learner's previous-school subjects.",
    "Prepare the advisory honor roll.",
    "Validate quarterly grades before releasing the card.",
  ];
  for (let i = 0; i < 20; i++) {
    const section = learnerSections[i % learnerSections.length]!;
    const status = i % 3 === 0 ? "approved" : i % 3 === 1 ? "pending" : "denied";
    const lrns = learnerProfiles.filter((l) => l.sectionId === section.id).slice(0, 2).map((l) => l.lrn);
    await prisma.adviserSf10AccessRequest.create({
      data: {
        adviserId: section.adviserId,
        sectionId: section.id,
        gradeLevel: section.grade,
        reason: pick(accessReasons, i),
        requestedLrns: lrns,
        approvedLrns: status === "approved" ? lrns : [],
        status,
        decidedBy: status === "pending" ? null : section.grade === "G7" || section.grade === "G8" ? recordKeeper.id : registrar.id,
        decidedAt: status === "pending" ? null : d("2026-07-10"),
        decisionReason: status === "denied" ? "SF10 not yet filed for this section." : null,
      },
    });
  }

  // ------------------------------------------------- risk / reports / flags
  const riskRows: {
    studentId: string;
    riskLevel: "Low" | "Moderate" | "High";
    riskLevelRaw: "Low" | "Moderate" | "High";
    riskLevelFinal: "Low" | "Moderate" | "High";
    academicFlag: boolean;
    attendanceFlag: boolean;
    behavioralFlag: boolean;
    riskCount: number;
    snapshotDate: Date;
    termId: string;
  }[] = [];
  for (const [li, learner] of learnerProfiles.entries()) {
    for (const [ti, term] of terms.entries()) {
      const high = li < 3;
      const moderate = li >= 3 && li < 7;
      const level = high ? (ti === 2 ? "High" : "Moderate") : moderate ? (ti === 2 ? "Moderate" : "Low") : "Low";
      const academic = high;
      const attendance = high || moderate;
      const behavioral = li === 1 || li === 5;
      const count = [academic, attendance, behavioral].filter(Boolean).length;
      riskRows.push({
        studentId: learner.userId,
        riskLevel: level,
        riskLevelRaw: level,
        riskLevelFinal: level,
        academicFlag: academic,
        attendanceFlag: attendance,
        behavioralFlag: behavioral,
        riskCount: count,
        snapshotDate: new Date(term.startDate.getTime() + 40 * 24 * 60 * 60 * 1000),
        termId: term.id,
      });
    }
  }
  await prisma.riskSnapshot.createMany({ data: riskRows });

  const reportTypes = ["trends", "intervention_success", "heat_map", "honor_roll"];
  const scopes = ["school", "grade", "section"];
  for (let i = 0; i < 20; i++) {
    const term = termOf(i);
    const scope = pick(scopes, i);
    await prisma.reportSnapshot.create({
      data: {
        reportType: pick(reportTypes, i),
        scope,
        scopeId: scope === "section" ? pick(learnerSections, i).id : scope === "grade" ? (i % 2 === 0 ? "G7" : "G8") : null,
        termId: term.id,
        payload: {
          generated: term.endDate.toISOString().slice(0, 10),
          rows: 20,
          learners: 20,
          note: "Pilot seed snapshot",
        },
        generatedAt: new Date(term.endDate.getTime() - 24 * 60 * 60 * 1000),
      },
    });
  }

  const flagReasons = ["wrong_score", "missing_assessment", "transmutation_error", "late_submission", "other"] as const;
  for (let i = 0; i < 20; i++) {
    const learner = learnerProfiles[i]!;
    const term = termOf(i);
    const status = i % 3 === 0 ? "open" : i % 3 === 1 ? "resolved" : "escalated";
    const resolved = status === "resolved";
    await prisma.gradeFlag.create({
      data: {
        studentId: learner.userId,
        subjectId: subjects[learner.grade === "G7" ? "MATH7" : "MATH8"]!.id,
        sectionId: learner.sectionId,
        termId: term.id,
        reason: pick(flagReasons, i),
        note: "Raised from the learner's grade consultation.",
        status,
        raisedBy: i % 2 === 0 ? sectionTeacher[learner.sectionId]?.id ?? adviser.id : adviser.id,
        ownerId: sectionTeacher[learner.sectionId]?.id ?? adviser.id,
        resolvedBy: resolved ? mathTeacher.id : null,
        resolvedAt: resolved ? new Date(term.endDate.getTime() - 6 * 24 * 60 * 60 * 1000) : null,
        resolutionNote: resolved ? "Score corrected after re-checking the answer sheet." : null,
        escalatedAt: status === "escalated" ? new Date(term.endDate.getTime() - 3 * 24 * 60 * 60 * 1000) : null,
      },
    });
  }

  // ---------------------------------------------------- notifications / audit
  const notifMeta = [
    { to: guidance.id, type: "referral_created", message: "New referral for Ma. Cristina B. Dizon from the Grade 7 adviser." },
    { to: nurse.id, type: "referral_created", message: "New clinic referral for Kervin Jay D. Abad." },
    { to: admCoord.id, type: "adm_referral", message: "ADM case forwarded for Lovely Grace T. Pineda." },
    { to: adviser.id, type: "session_scheduled", message: "Guidance booked a counseling session for John Paul R. Maturan." },
    { to: principal.id, type: "adm_approval", message: "An ADM case is ready for the principal's signature." },
    { to: recordKeeper.id, type: "adviser_sf10_access_requests", message: "SF10 access requested: Grade 7 - Amethyst." },
  ];
  for (let i = 0; i < 20; i++) {
    const n = pick(notifMeta, i);
    await prisma.notification.create({
      data: {
        userId: n.to,
        type: n.type,
        sourceTable: "Referral",
        sourceId: pick(referrals, i).id,
        channel: (i % 4 === 0 ? ["web", "email"] : ["web"]) as ("web" | "email")[],
        message: n.message,
        isRead: i > 11,
        createdAt: new Date(new Date().getTime() - (20 - i) * 3 * 60 * 60 * 1000),
      },
    });
  }

  const auditActions = [
    "referral_status_change",
    "session_scheduled",
    "grade_lock",
    "sf10_update",
    "account_approval",
    "adviser_sf10_access_requests",
  ] as const;
  for (let i = 0; i < 20; i++) {
    await prisma.auditLog.create({
      data: {
        userId: pick([adviser.id, guidance.id, subjectTeacher.id, recordKeeper.id, registrar.id, principal.id, nurse.id], i),
        actionType:
          i % 6 === 5 ? "sf10_access_grant" : i % 6 === 4 ? "account_approval" : i % 6 === 3 ? "sf10_update" : i % 6 === 2 ? "grade_lock" : i % 6 === 1 ? "session_scheduled" : "referral_status_change",
        sourceTable: pick(["Referral", "CounselingSession", "FinalGrade", "Sf10Record", "User"], i),
        sourceId: pick(referrals, i).id,
        reason: "Pilot seed audit trail",
        oldValue: { status: "pending" },
        newValue: { status: "in_progress" },
        createdAt: new Date(new Date().getTime() - (20 - i) * 6 * 60 * 60 * 1000),
      },
    });
    void auditActions;
  }

  // ------------------------------------------------- presence / tokens / codes
  const activeUsers = [...staffUsers.map((s) => s.id), ...learnerProfiles.map((l) => l.userId)];
  for (let i = 0; i < 20; i++) {
    await prisma.loginEvent.create({
      data: {
        userId: activeUsers[i % activeUsers.length]!,
        ip: `112.198.${68 + (i % 10)}.${20 + i * 3}`,
        kind: i % 4 === 0 ? "logout" : "login",
        occurredAt: new Date(new Date().getTime() - (20 - i) * 4 * 60 * 60 * 1000),
      },
    });
    await prisma.refreshToken.create({
      data: {
        userId: activeUsers[(i + 3) % activeUsers.length]!,
        tokenHash: `pilot-refresh-token-hash-${i + 1}-${rt()}`,
        expiresAt: at("2027-01-15T00:00:00.000Z"),
      },
    });
    await prisma.deviceToken.create({
      data: {
        userId: activeUsers[(i + 5) % activeUsers.length]!,
        token: `fcm-pilot-token-${i + 1}-${rt()}`,
        platform: pick(["android", "ios", "web"], i),
      },
    });
    await prisma.emailVerification.create({
      data: {
        email: i % 2 === 0 ? LEARNERS[i % LEARNERS.length]!.email : `pending.teacher${i}@zentra.test`,
        purpose: i % 3 === 0 ? "password_reset" : "teacher_signup",
        codeHash: `argon2-pilot-${i + 1}`,
        attempts: i % 4,
        expiresAt: new Date(new Date().getTime() + 10 * 60 * 1000),
        consumedAt: i % 3 === 0 ? null : new Date(new Date().getTime() - 60 * 60 * 1000),
      },
    });
  }

  for (const [ai, s] of learnerSections.entries()) {
    for (const [ri, r] of rosters.slice(ai * 3, ai * 3 + 4).entries()) {
      await prisma.adviserArchivedStudent.create({ data: { teacherId: s.adviserId, rosterId: r.id } });
      void ri;
    }
  }

  // ---------------------------------------------------------------- counts
  const counts: Record<string, number> = {};
  for (const [name, model] of Object.entries({
    User: prisma.user,
    LoginEvent: prisma.loginEvent,
    EmailVerification: prisma.emailVerification,
    StudentProfile: prisma.studentProfile,
    ParentProfile: prisma.parentProfile,
    ParentStudentLink: prisma.parentStudentLink,
    StaffProfile: prisma.staffProfile,
    DeviceToken: prisma.deviceToken,
    RefreshToken: prisma.refreshToken,
    SchoolYear: prisma.schoolYear,
    Term: prisma.term,
    Section: prisma.section,
    StudentRoster: prisma.studentRoster,
    TermRosterConfirmation: prisma.termRosterConfirmation,
    Subject: prisma.subject,
    TeacherSubjectAssignment: prisma.teacherSubjectAssignment,
    ScheduleConfig: prisma.scheduleConfig,
    NoClassDay: prisma.noClassDay,
    SectionTimetableEntry: prisma.sectionTimetableEntry,
    TeacherName: prisma.teacherName,
    TeacherTermGrant: prisma.teacherTermGrant,
    AdviserArchivedStudent: prisma.adviserArchivedStudent,
    GradeComponent: prisma.gradeComponent,
    Assessment: prisma.assessment,
    StudentGrade: prisma.studentGrade,
    FinalGrade: prisma.finalGrade,
    GradeFlag: prisma.gradeFlag,
    AttendanceRecord: prisma.attendanceRecord,
    AttendanceRecordLegacy: prisma.attendanceRecordLegacy,
    AnecdotalRecord: prisma.anecdotalRecord,
    AnecdotalFolder: prisma.anecdotalFolder,
    AnecdotalRecordFollowup: prisma.anecdotalRecordFollowup,
    Referral: prisma.referral,
    CounselingSession: prisma.counselingSession,
    ClinicSessionAttachment: prisma.clinicSessionAttachment,
    Intervention: prisma.intervention,
    HealthRecord: prisma.healthRecord,
    HomeVisitationRecord: prisma.homeVisitationRecord,
    AdmLearnerProfile: prisma.admLearnerProfile,
    AdmParentMeeting: prisma.admParentMeeting,
    AdmMeetingInvitee: prisma.admMeetingInvitee,
    AdmMeetingAttachment: prisma.admMeetingAttachment,
    AdmModule: prisma.admModule,
    AdmDevice: prisma.admDevice,
    AdmForm: prisma.admForm,
    AdvisoryModule: prisma.advisoryModule,
    AdvisoryModuleSubmission: prisma.advisoryModuleSubmission,
    SelfReflection: prisma.selfReflection,
    Sf10Record: prisma.sf10Record,
    Sf10RecordVersion: prisma.sf10RecordVersion,
    Sf10Submission: prisma.sf10Submission,
    AuditLog: prisma.auditLog,
    RiskSnapshot: prisma.riskSnapshot,
    ReportSnapshot: prisma.reportSnapshot,
    AdviserSf10AccessRequest: prisma.adviserSf10AccessRequest,
    Notification: prisma.notification,
  } as Record<string, { count: () => Promise<number> }>)) {
    counts[name] = await model.count();
  }

  const thin = Object.entries(counts).filter(([, n]) => n < 20);
  console.log("Pilot seed complete in", Math.round((Date.now() - t0) / 1000), "s");
  console.table(counts);
  if (thin.length > 0) {
    console.warn("Tables under 20 rows:", thin.map(([n, c]) => `${n}=${c}`).join(", "));
  } else {
    console.log("Every table has at least 20 rows.");
  }
  console.log(`
Logins
  admin@zentra.test / Admin2025!          → /login/admin
  student@zentra.test / Student2025!      parent@zentra.test / Parent2025!
  every staff role @zentra.test / Zentra2025!
  demo learners: cristina.dizon@student.zentra.test / Student2025! (20 of them)
  demo parents:  mother.dizon@parent.zentra.test / Parent2025! (20 of them)
  active school year: ${activeYear.name} — graded Trimester 1, 2 and 3`);
}

/**
 * The Supabase pooler occasionally drops a session mid-run (`P1017`). The seed
 * wipes first, so replaying the whole run is safe.
 */
async function withConnectionRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  const transient = new Set(["P1017", "P1001", "P1011", "P2024"]);
  let lastError: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      const code = (e as { code?: string }).code ?? "";
      if (!transient.has(code)) throw e;
      console.warn(`transient ${code} — retrying seed (${i + 1}/${tries})`);
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastError;
}

withConnectionRetry(main)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
