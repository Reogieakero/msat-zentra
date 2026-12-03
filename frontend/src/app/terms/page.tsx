import type { Metadata } from "next";
import { LegalPage, type LegalSection } from "@/components/legal/legal-page";

export const metadata: Metadata = {
  title: "Terms of Use — Zentra | Mati School of Arts and Trades",
  description:
    "The rules for using Zentra, the Student Information & Management System of Mati School of Arts and Trades, including account responsibilities, acceptable use and record accuracy.",
};

const SECTIONS: LegalSection[] = [
  {
    id: "acceptance",
    title: "1. Accepting these terms",
    body: (
      <>
        <p>
          Zentra is provided by <strong>Mati School of Arts and Trades (MSAT)</strong> for its
          learners, parents or guardians, and staff. By signing in or using the system, you agree to
          these Terms of Use and to the school&apos;s privacy practices described in the{" "}
          <a href="/privacy">Privacy Policy</a>. If you do not agree, do not use Zentra and
          contact the school ICT office.
        </p>
      </>
    ),
  },
  {
    id: "eligibility",
    title: "2. Accounts and eligibility",
    body: (
      <>
        <ul>
          <li>
            Accounts are issued for a specific role. Learners and parents may sign up through the
            school&apos;s registration flow; staff accounts are provisioned or self-registered and
            then approved by the system administrator.
          </li>
          <li>
            Choose a strong password, keep it private, and never share an account or let another
            person use your session.
          </li>
          <li>
            The information you give at sign-up — name, email, LRN, grade and section, contact
            number — must be accurate and your own. Impersonation or false registration is not
            allowed.
          </li>
          <li>
            You are responsible for activity under your account. Tell the school ICT office at once
            if you suspect your account is compromised.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "use",
    title: "3. Acceptable use",
    body: (
      <>
        <p>You may use Zentra only for legitimate school purposes. You must not:</p>
        <ul>
          <li>access, attempt to access, or probe records, desks or accounts outside your role;</li>
          <li>share, screenshot, copy or redistribute learner, parent or staff information without authority;</li>
          <li>alter grades, attendance, cases, records or documents except as part of your assigned duties and through the proper workflow;</li>
          <li>upload malware, attempt to disrupt the service, or use automated tools to scrape or overload the system;</li>
          <li>use the messaging, referral or record features to harass, threaten or discriminate against anyone;</li>
          <li>use another person&apos;s identity, an unapproved account, or a suspended account to enter the system.</li>
        </ul>
        <p>
          The school may monitor, log and review activity for security, audit and record-integrity
          purposes. Access that violates these rules may be suspended while it is investigated.
        </p>
      </>
    ),
  },
  {
    id: "records",
    title: "4. Records, grades and corrections",
    body: (
      <>
        <ul>
          <li>
            Teachers encode scores, attendance and anecdotal records for their assigned classes;
            advisers monitor their own section; the registry desks handle SF10 and finals records
            for their grade band.
          </li>
          <li>
            A subject teacher&apos;s locked final grade is the official mark for that term. It is
            treated as final unless corrected through the school&apos;s formal correction process.
          </li>
          <li>
            You may request a correction of a personal detail or a record you believe is wrong
            through the relevant desk — the adviser, the registry or the school ICT office. Do not
            attempt to change records by any other means.
          </li>
          <li>
            Official documents such as the SF10 follow a verification, validation and release
            workflow. Generated or uploaded files must not be edited outside that workflow.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "confidentiality",
    title: "5. Confidentiality",
    body: (
      <>
        <p>
          Information available through Zentra is confidential to the school and to the people it
          concerns. Guidance, counseling, clinic, home-visit and ADM records are restricted to the
          authorised desks. Staff must handle learner information in line with DepEd rules and the
          school&apos;s privacy practices; learners and parents must not republish records that
          belong to others.
        </p>
      </>
    ),
  },
  {
    id: "availability",
    title: "6. Availability and changes",
    body: (
      <>
        <p>
          The school works to keep Zentra available and accurate, but access may be interrupted for
          maintenance, updates, network issues or circumstances beyond its control. Features may be
          added, changed or retired as the school&apos;s processes and DepEd requirements evolve.
          Where a record must be submitted on time, do not wait until the deadline to check it.
        </p>
      </>
    ),
  },
  {
    id: "suspension",
    title: "7. Suspension and termination",
    body: (
      <>
        <p>
          Access may be suspended or removed if an account is used against these terms, if it is
          required for an investigation, or when a learner graduates or leaves, or a staff member
          changes role or leaves the school. Where possible, the school will tell you why and how to
          raise a concern about the decision.
        </p>
      </>
    ),
  },
  {
    id: "ip",
    title: "8. Ownership",
    body: (
      <>
        <p>
          Zentra, its interface and its code belong to their respective owners. Learner, academic
          and school records remain the property of the school and its learners, subject to DepEd
          and applicable law. These terms do not give you any right to copy or reuse the system
          itself.
        </p>
      </>
    ),
  },
  {
    id: "liability",
    title: "9. Responsibility",
    body: (
      <>
        <p>
          Zentra is a school tool, not a substitute for official school processes. The school is
          responsible for the records it keeps and for following DepEd rules; you are responsible
          for using the system lawfully, honestly and only for your role. To the extent permitted by
          law and school policy, the school is not liable for loss caused by misuse of an account,
          by information a user shares against these terms, or by outages outside its reasonable
          control.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "10. Changes to these terms",
    body: (
      <>
        <p>
          The school may update these terms when Zentra changes or when school or DepEd rules
          require it. The version in force is the one published here with the latest &ldquo;last
          updated&rdquo; date. Continued use after an update means you accept the revised terms.
        </p>
      </>
    ),
  },
  {
    id: "contact",
    title: "11. Contact",
    body: (
      <>
        <p>
          Questions about these terms, account issues or access concerns can be raised with the
          school ICT office or the Office of the Principal of Mati School of Arts and Trades.
        </p>
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      kind="terms"
      title="Terms of Use"
      intro="The rules for using Zentra responsibly and for keeping the school's records accurate, confidential and trustworthy."
      updated="3 December 2026"
      sections={SECTIONS}
    />
  );
}
