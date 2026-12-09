import { getEnv } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./pino.js";

/**
 * Email OTP delivery through Supabase Auth.
 *
 * The API runs on hosts that block outbound SMTP (Render's free plan blocks
 * ports 25/465/587), so Gmail SMTP — what `lib/mailer.ts` speaks — times out
 * there. Supabase Auth sends the message from its own infrastructure instead:
 * the project's custom SMTP carries it, and the "Magic link or OTP" template
 * renders the `{{ .Token }}` code in Zentra's own styling.
 *
 * Supabase owns the code: it generates the 6 digits, expires them (default one
 * hour), throttles resends and validates them. This module only triggers the
 * send and asks Supabase to verify the token; the caller still mints its own
 * purpose-scoped proof token afterwards, so a sign-up proof can never reset a
 * password.
 */
const REQUEST_TIMEOUT_MS = 12_000;

function authHeaders(): Record<string, string> {
  const env = getEnv();
  // The anon key is enough for /otp and /verify; the service-role key would
  // also work but is not needed here, so it stays out of this path.
  return {
    apikey: env.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${env.SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
  };
}

function authBase(): string {
  return `${getEnv().SUPABASE_URL.replace(/\/+$/, "")}/auth/v1`;
}

export function supabaseEmailEnabled(): boolean {
  return getEnv().AUTH_EMAIL_PROVIDER === "supabase";
}

async function postAuth(path: string, body: unknown): Promise<Response> {
  try {
    return await fetch(`${authBase()}${path}`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    logger.error({ err, path }, "supabase auth request failed");
    throw new AppError(
      502,
      "MAIL_SEND_FAILED",
      "We could not send the verification email. Try again in a moment.",
    );
  }
}

async function readError(res: Response): Promise<{ code?: string; message?: string }> {
  try {
    return (await res.json()) as { code?: string; message?: string };
  } catch {
    return {};
  }
}

/** Ask Supabase to mail a one-time code to `email`. */
export async function sendSignInOtp(email: string): Promise<void> {
  const res = await postAuth("/otp", { email, create_user: true });

  if (res.ok) return;

  const body = await readError(res);
  if (res.status === 429) {
    throw new AppError(
      429,
      "TOO_MANY_CODES",
      "Too many verification emails were requested for this address. Try again in an hour.",
    );
  }
  logger.error({ status: res.status, body }, "supabase otp send failed");
  throw new AppError(
    502,
    "MAIL_SEND_FAILED",
    "We could not send the verification email. Try again in a moment.",
  );
}

export type OtpVerifyResult = "ok" | "invalid" | "expired";

/** Ask Supabase whether `token` is the live code for `email`. */
export async function verifySignInOtp(email: string, token: string): Promise<OtpVerifyResult> {
  const res = await postAuth("/verify", { type: "email", email, token });

  if (res.ok) return "ok";

  const body = await readError(res);
  const text = `${body.code ?? ""} ${body.message ?? ""}`.toLowerCase();
  if (res.status === 403 || res.status === 401) {
    return text.includes("expired") ? "expired" : "invalid";
  }
  if (res.status === 429) {
    throw new AppError(
      429,
      "CODE_ATTEMPTS_EXCEEDED",
      "Too many incorrect attempts. Request a new code.",
    );
  }
  logger.error({ status: res.status, body }, "supabase otp verify failed");
  throw new AppError(
    502,
    "MAIL_SEND_FAILED",
    "We could not check that code right now. Try again in a moment.",
  );
}
