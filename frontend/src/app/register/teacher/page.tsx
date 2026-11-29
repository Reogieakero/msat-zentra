import { redirect } from "next/navigation";

/** The Google-only teacher sign-up lives on /register now. */
export default function TeacherRegisterPage() {
  redirect("/register");
}
