import { describe, it, expect } from "vitest";
import { createAccountSchema } from "../src/modules/admin/accounts.schemas.js";

const base = {
  email: "staff@matischool.edu.ph",
  password: "Sup3rSecret!",
  fullName: "Maria Santos",
};

describe("administrator create-account contract", () => {
  it("accepts a staff desk account without an employee ID (auto-minted later)", () => {
    const parsed = createAccountSchema.safeParse({ ...base, role: "registrar" });
    expect(parsed.success).toBe(true);
  });

  it("rejects the administrator role — it is never created from the console", () => {
    const parsed = createAccountSchema.safeParse({ ...base, role: "admin" });
    expect(parsed.success).toBe(false);
  });

  it("requires an LRN and grade level for a student account", () => {
    const missingLrn = createAccountSchema.safeParse({ ...base, role: "student", gradeLevel: "G7" });
    expect(missingLrn.success).toBe(false);
    const missingGrade = createAccountSchema.safeParse({ ...base, role: "student", lrn: "100200300400" });
    expect(missingGrade.success).toBe(false);
    const complete = createAccountSchema.safeParse({
      ...base,
      role: "student",
      lrn: "100200300400",
      gradeLevel: "G7",
    });
    expect(complete.success).toBe(true);
  });

  it("accepts a parent account with optional child LRNs", () => {
    const parsed = createAccountSchema.safeParse({
      ...base,
      role: "parent",
      childLrns: ["100200300400", "100200300401"],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a malformed Philippine contact number", () => {
    const parsed = createAccountSchema.safeParse({
      ...base,
      role: "nurse",
      contactNumber: "12345",
    });
    expect(parsed.success).toBe(false);
  });

  it("requires an 8-character minimum password", () => {
    const parsed = createAccountSchema.safeParse({ ...base, password: "short", role: "principal" });
    expect(parsed.success).toBe(false);
  });
});
