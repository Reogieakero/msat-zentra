"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FilterTabs, type FilterTabOption } from "@/components/ui/filter-tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/components/ui/sonner";
import {
  useAccountFormOptions,
  useCreateAccount,
  type CreateAccountPayload,
  type CreateAccountRole,
  type CreatedAccount,
} from "@/services/admin/accounts.service";
import styles from "./create.module.css";

type RoleOption = {
  value: CreateAccountRole;
  label: string;
  hint: string;
  tone: FilterTabOption<CreateAccountRole>["tone"];
};

/**
 * Every account the console can provision, in desk order. Each role carries its
 * own dot colour so the tab strip reads like the role legend used elsewhere.
 */
const ROLES: readonly RoleOption[] = [
  {
    value: "registrar",
    label: "Registrar",
    hint: "Grades 11–12 — SF10 vault, finals and student records.",
    tone: "amber",
  },
  {
    value: "record_keeper",
    label: "Record Keeper",
    hint: "Grades 7–10 — SF10 vault, finals and student records.",
    tone: "blue",
  },
  {
    value: "nurse",
    label: "Nurse",
    hint: "Clinic matters, health records and ADM consultations.",
    tone: "red",
  },
  {
    value: "guidance_counselor",
    label: "Guidance",
    hint: "Referrals, interventions, anecdotal records and ADM cases.",
    tone: "green",
  },
  {
    value: "adm_coordinator",
    label: "Coordinator",
    hint: "Alternative Delivery Mode cases, meetings and certifications.",
    tone: "teal",
  },
  {
    value: "principal",
    label: "Principal",
    hint: "School-wide boards, reports and ADM approval.",
    tone: "violet",
  },
  {
    value: "subject_teacher",
    label: "Subject Teacher",
    hint: "Grading, attendance and anecdotal records for assigned classes.",
    tone: "orange",
  },
  {
    value: "adviser",
    label: "Adviser",
    hint: "A section's roster, advisories, interventions and SF10 access.",
    tone: "pink",
  },
  {
    value: "student",
    label: "Student",
    hint: "Learner account tied to an LRN and grade level.",
    tone: "cyan",
  },
  {
    value: "parent",
    label: "Parent",
    hint: "Guardian account, optionally linked to their children's LRNs.",
    tone: "lime",
  },
];

const STAFF_ROLES = new Set<CreateAccountRole>([
  "registrar",
  "record_keeper",
  "nurse",
  "guidance_counselor",
  "adm_coordinator",
  "principal",
  "subject_teacher",
  "adviser",
]);

const GRADE_LEVELS = ["G7", "G8", "G9", "G10", "G11", "G12"] as const;

const EMPTY_FORM = {
  fullName: "",
  suffix: "",
  email: "",
  password: "",
  contactNumber: "",
  employeeId: "",
  department: "",
  lrn: "",
  gradeLevel: "",
  sectionId: "",
  birthdate: "",
  gender: "",
  address: "",
  occupation: "",
  childLrns: "",
};

type FormState = typeof EMPTY_FORM;

function splitLrns(value: string): string[] {
  return value
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Administrator account provisioning, laid out as the centered vertical card
 * used by the teacher sign-up completion screen. Accounts land active because
 * the administrator is the approver (self sign-ups still queue on Pending).
 */
export default function AdminCreateAccountPage() {
  const formOptions = useAccountFormOptions();
  const createAccount = useCreateAccount();

  const [role, setRole] = React.useState<CreateAccountRole>("registrar");
  const [form, setForm] = React.useState<FormState>(EMPTY_FORM);
  const [error, setError] = React.useState<string | null>(null);
  const [created, setCreated] = React.useState<CreatedAccount | null>(null);

  const roleInfo = ROLES.find((item) => item.value === role);
  const isStaff = STAFF_ROLES.has(role);
  const isStudent = role === "student";
  const isParent = role === "parent";

  const gradeSections = form.gradeLevel
    ? (formOptions.data?.sections ?? []).filter((section) => section.gradeLevel === form.gradeLevel)
    : [];

  const update = (key: keyof FormState, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  function resetForm() {
    setForm(EMPTY_FORM);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (form.fullName.trim().length < 2) {
      setError("Enter the account holder's full name.");
      return;
    }
    if (!form.email.trim()) {
      setError("Enter the email address the account will sign in with.");
      return;
    }
    if (form.password.length < 8) {
      setError("The initial password must be at least 8 characters.");
      return;
    }
    if (isStudent && !form.lrn.trim()) {
      setError("Enter the learner's LRN.");
      return;
    }
    if (isStudent && !form.gradeLevel) {
      setError("Pick the learner's grade level.");
      return;
    }

    const payload: CreateAccountPayload = {
      role,
      email: form.email.trim(),
      password: form.password,
      fullName: form.fullName.trim(),
      suffix: form.suffix.trim() || undefined,
      contactNumber: form.contactNumber.trim() || undefined,
    };

    if (isStaff) {
      payload.employeeId = form.employeeId.trim() || undefined;
      payload.department = form.department.trim() || undefined;
      payload.isAdviser = role === "adviser";
    }
    if (isStudent) {
      payload.lrn = form.lrn.trim();
      payload.gradeLevel = form.gradeLevel;
      payload.sectionId = form.sectionId || undefined;
      payload.birthdate = form.birthdate || undefined;
      payload.gender = form.gender.trim() || undefined;
      payload.address = form.address.trim() || undefined;
    }
    if (isParent) {
      payload.address = form.address.trim() || undefined;
      payload.occupation = form.occupation.trim() || undefined;
      const lrns = splitLrns(form.childLrns);
      payload.childLrns = lrns.length > 0 ? lrns : undefined;
    }

    try {
      const result = await createAccount.mutateAsync(payload);
      setCreated(result);
      setForm(EMPTY_FORM);
      toast.success({
        title: "Account created",
        description: `${result.fullName} can sign in once you share the password.`,
      });
    } catch (err) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Could not create the account.";
      setError(message);
    }
  }

  return (
    <section className={styles.page}>
      <div className={styles.card}>
        <div className={styles.cardTop} aria-hidden />

        <header className={styles.header}>
          <p className={styles.eyebrow}>
            <span className={styles.eyebrowIcon}>
              <UserPlus size={13} aria-hidden />
            </span>
            Zentra · Administrator
          </p>
          <h1 className={styles.title}>{created ? "Account created" : "Create account"}</h1>
          <p className={styles.subtitle}>
            {created
              ? "The new account is active and can sign in with the email and password you set."
              : "Provision a staff desk, teacher, student or parent account. New accounts are active immediately."}
          </p>
        </header>

        {created ? (
          <div className={styles.success}>
            <span className={styles.successIcon}>
              <CheckCircle2 size={20} aria-hidden />
            </span>
            <p className={styles.successTitle}>{created.fullName}</p>
            <p className={styles.successBody}>
              {created.email}
              <br />
              <span className={styles.successRole}>{created.role.replace(/_/g, " ")}</span> · {created.status}
            </p>
            <div className={styles.successActions}>
              <Button type="button" onClick={() => setCreated(null)}>
                Create another
              </Button>
              <Button asChild variant="outline">
                <Link href="/admin/users">View accounts</Link>
              </Button>
            </div>
          </div>
        ) : (
          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.field}>
              <p className={styles.sectionLabel}>Role</p>
              <div className={styles.roles}>
                <FilterTabs
                  label="Account role"
                  variant="tags"
                  value={role}
                  onChange={(next) => {
                    setRole(next);
                    setError(null);
                  }}
                  options={ROLES.map((item) => ({
                    value: item.value,
                    label: item.label,
                    tone: item.tone,
                  }))}
                />
              </div>
              {roleInfo ? <p className={styles.hint}>{roleInfo.hint}</p> : null}
            </div>

            <div className={styles.field}>
              <Label htmlFor="fullName">Full name</Label>
              <Input
                id="fullName"
                value={form.fullName}
                onChange={(e) => update("fullName", e.target.value)}
                placeholder="Juan Dela Cruz"
                autoComplete="off"
                required
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="suffix">Suffix (optional)</Label>
              <Select
                value={form.suffix || "none"}
                onValueChange={(value) => update("suffix", value === "none" ? "" : value)}
              >
                <SelectTrigger id="suffix" className="h-8 w-full text-sm">
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {["Jr.", "Sr.", "II", "III", "IV", "V"].map((suffix) => (
                    <SelectItem key={suffix} value={suffix}>
                      {suffix}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className={styles.field}>
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                placeholder="name@matischool.edu.ph"
                autoComplete="off"
                required
              />
            </div>

            <div className={styles.field}>
              <Label htmlFor="password">Initial password</Label>
              <Input
                id="password"
                type="text"
                value={form.password}
                onChange={(e) => update("password", e.target.value)}
                placeholder="At least 8 characters"
                autoComplete="new-password"
                required
              />
              <p className={styles.hint}>Share this with the account holder out-of-band.</p>
            </div>

            <div className={styles.field}>
              <Label htmlFor="contactNumber">Contact number (optional)</Label>
              <Input
                id="contactNumber"
                type="tel"
                value={form.contactNumber}
                onChange={(e) => update("contactNumber", e.target.value)}
                placeholder="09XXXXXXXXX"
                autoComplete="off"
              />
            </div>

            {isStaff ? (
              <>
                <div className={styles.field}>
                  <Label htmlFor="employeeId">Employee ID (optional)</Label>
                  <Input
                    id="employeeId"
                    value={form.employeeId}
                    onChange={(e) => update("employeeId", e.target.value)}
                    placeholder="e.g. EMP-001"
                    autoComplete="off"
                  />
                  <p className={styles.hint}>Blank mints a placeholder the staff member can keep.</p>
                </div>
                <div className={styles.field}>
                  <Label htmlFor="department">Department / teaching area (optional)</Label>
                  <Input
                    id="department"
                    value={form.department}
                    onChange={(e) => update("department", e.target.value)}
                    placeholder="e.g. Mathematics"
                    autoComplete="off"
                  />
                </div>
              </>
            ) : null}

            {isStudent ? (
              <>
                <div className={styles.field}>
                  <Label htmlFor="lrn">LRN</Label>
                  <Input
                    id="lrn"
                    value={form.lrn}
                    onChange={(e) => update("lrn", e.target.value)}
                    placeholder="12-digit LRN"
                    inputMode="numeric"
                    autoComplete="off"
                    required
                  />
                </div>
                <div className={styles.field}>
                  <Label htmlFor="gradeLevel">Grade level</Label>
                  <Select
                    value={form.gradeLevel || "none"}
                    onValueChange={(value) => {
                      update("gradeLevel", value === "none" ? "" : value);
                      update("sectionId", "");
                    }}
                  >
                    <SelectTrigger id="gradeLevel" className="h-8 w-full text-sm">
                      <SelectValue placeholder="Choose a grade" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Choose a grade</SelectItem>
                      {GRADE_LEVELS.map((grade) => (
                        <SelectItem key={grade} value={grade}>
                          Grade {grade.slice(1)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className={styles.field}>
                  <Label htmlFor="section">Section (optional)</Label>
                  <Select
                    value={form.sectionId || "none"}
                    onValueChange={(value) => update("sectionId", value === "none" ? "" : value)}
                    disabled={!form.gradeLevel}
                  >
                    <SelectTrigger id="section" className="h-8 w-full text-sm">
                      <SelectValue placeholder={form.gradeLevel ? "No section yet" : "Pick a grade first"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No section yet</SelectItem>
                      {gradeSections.map((section) => (
                        <SelectItem key={section.id} value={section.id}>
                          {section.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className={styles.hint}>
                    {formOptions.isPending
                      ? "Loading sections…"
                      : "Only sections of the active school year are listed."}
                  </p>
                </div>
                <div className={styles.field}>
                  <Label htmlFor="birthdate">Birthdate (optional)</Label>
                  <Input
                    id="birthdate"
                    type="date"
                    value={form.birthdate}
                    onChange={(e) => update("birthdate", e.target.value)}
                  />
                </div>
                <div className={styles.field}>
                  <Label htmlFor="gender">Gender (optional)</Label>
                  <Input
                    id="gender"
                    value={form.gender}
                    onChange={(e) => update("gender", e.target.value)}
                    placeholder="e.g. Female"
                    autoComplete="off"
                  />
                </div>
                <div className={styles.field}>
                  <Label htmlFor="address">Address (optional)</Label>
                  <Input
                    id="address"
                    value={form.address}
                    onChange={(e) => update("address", e.target.value)}
                    placeholder="House, street, barangay, city"
                    autoComplete="off"
                  />
                </div>
              </>
            ) : null}

            {isParent ? (
              <>
                <div className={styles.field}>
                  <Label htmlFor="occupation">Occupation (optional)</Label>
                  <Input
                    id="occupation"
                    value={form.occupation}
                    onChange={(e) => update("occupation", e.target.value)}
                    placeholder="e.g. Vendor"
                    autoComplete="off"
                  />
                </div>
                <div className={styles.field}>
                  <Label htmlFor="childLrns">Child LRNs (optional)</Label>
                  <Input
                    id="childLrns"
                    value={form.childLrns}
                    onChange={(e) => update("childLrns", e.target.value)}
                    placeholder="100200300400, 100200300401"
                    autoComplete="off"
                  />
                  <p className={styles.hint}>
                    Separate multiple LRNs with commas. Each LRN must already have a student account.
                  </p>
                </div>
                <div className={styles.field}>
                  <Label htmlFor="parentAddress">Address (optional)</Label>
                  <Input
                    id="parentAddress"
                    value={form.address}
                    onChange={(e) => update("address", e.target.value)}
                    placeholder="House, street, barangay, city"
                    autoComplete="off"
                  />
                </div>
              </>
            ) : null}

            {error ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}

            <div className={styles.actions}>
              <Button type="submit" className="w-full" disabled={createAccount.isPending}>
                {createAccount.isPending ? "Creating…" : "Create account"}
              </Button>
              <button type="button" className={styles.clearBtn} onClick={resetForm}>
                Clear form
              </button>
            </div>
          </form>
        )}

        <p className={styles.footerNote}>
          Accounts created here are active immediately. Pending self-registrations stay on{" "}
          <Link href="/admin/users/pending">Pending Approvals</Link>.
        </p>
      </div>
    </section>
  );
}
