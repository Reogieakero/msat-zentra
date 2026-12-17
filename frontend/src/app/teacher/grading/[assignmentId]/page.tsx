import { redirect } from "next/navigation";

/**
 * The grading workspace moved onto the class record page (`/record/<slug>`).
 * Old workspace URLs land back on the gradebook card list instead of showing
 * the retired intermediate workspace.
 */
export default function ClassWorkspacePage() {
  redirect("/teacher/grading");
}
