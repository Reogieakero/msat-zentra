import "dotenv/config";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildLocalPayload } from "../src/services/sf10/records.service.js";

async function main() {
  const p = path.join(os.homedir(), "OneDrive", "Desktop", "SF10", "JHS", "JHS_109000000200_Balcita.xlsx");
  const buffer = await readFile(p);
  const local = await buildLocalPayload({
    buffer,
    originalname: path.basename(p),
    mimetype: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  console.log("LEARNER", local.learner);
  console.log("SUBJECTS", local.subjects.length);
  for (const s of local.subjects) {
    console.log(`${s.gradeLevel} | ${s.rawName} | Q=${JSON.stringify(s.quarters)} | R=${s.rating} | ${s.remarks}`);
  }
}
main();
