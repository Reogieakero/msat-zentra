import jwt from "jsonwebtoken";
import { getEnv } from "../config/env.js";

export interface JwtAccessPayload {
  sub: string;
  role: string;
  gradeBand?: "7-10" | "11-12" | null;
  type: "access";
}

export interface JwtRefreshPayload {
  sub: string;
  type: "refresh";
}

/**
 * Identity proof for the second half of a mobile student sign-up. The account
 * exists but is still `pending`, so it cannot log in yet — this short-lived
 * token is what lets the app post the remaining details (LRN, contact number)
 * without a session. It is the password-based equivalent of the Supabase access
 * token the web Google sign-up step carries.
 */
export interface JwtSignupPayload {
  sub: string;
  type: "signup";
}

/**
 * Proof that a teacher sign-up's email was verified by a code. It carries the
 * email (there is no `User` row yet) and only authorises the details step that
 * creates the pending account. Single-use in practice: once the account exists
 * the email is taken, so a replay cannot create a second one.
 */
export type EmailProofPurpose = "teacher_signup" | "password_reset";

export interface JwtEmailProofPayload {
  sub: string;
  email: string;
  purpose: EmailProofPurpose;
  type: "email_proof";
}

export const SIGNUP_TOKEN_TTL_SECONDS = 30 * 60;

export const EMAIL_PROOF_TTL_SECONDS = 30 * 60;

export function signAccess(payload: Omit<JwtAccessPayload, "type">): string {
  const env = getEnv();
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL,
  } as jwt.SignOptions);
}

export function signRefresh(payload: Omit<JwtRefreshPayload, "type">): string {
  const env = getEnv();
  return jwt.sign({ ...payload, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL,
  } as jwt.SignOptions);
}

// Supabase Realtime/PostgREST read the JWT `role` claim as the Postgres role and
// require "authenticated"; the app's access token uses `role` for the app role,
// so realtime gets its own short-lived token. Only takes effect once the
// Supabase project's JWT secret is set to match JWT_ACCESS_SECRET.
export const REALTIME_TOKEN_TTL_SECONDS = 15 * 60;

export function signRealtimeToken(userId: string, appRole?: string): string {
  const env = getEnv();
  return jwt.sign(
    {
      sub: userId,
      role: "authenticated",
      aud: "authenticated",
      type: "realtime",
      // `role` has to stay "authenticated" for Supabase Realtime, so the Zentra
      // role rides a separate claim that zentra_role() prefers (RLS policies on
      // Section / Intervention / CounselingSession key off it).
      ...(appRole ? { app_role: appRole } : {}),
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: REALTIME_TOKEN_TTL_SECONDS },
  );
}

export function verifyAccess(token: string): JwtAccessPayload {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtAccessPayload;
  if (decoded.type !== "access") throw new Error("Invalid token type");
  return decoded;
}

export function verifyRefresh(token: string): JwtRefreshPayload {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET) as JwtRefreshPayload;
  if (decoded.type !== "refresh") throw new Error("Invalid token type");
  return decoded;
}

export function signSignupToken(userId: string): string {
  const env = getEnv();
  return jwt.sign({ sub: userId, type: "signup" }, env.JWT_ACCESS_SECRET, {
    expiresIn: SIGNUP_TOKEN_TTL_SECONDS,
  } as jwt.SignOptions);
}

export function verifySignupToken(token: string): JwtSignupPayload {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtSignupPayload;
  if (decoded.type !== "signup") throw new Error("Invalid token type");
  return decoded;
}

export function signEmailProofToken(email: string, purpose: EmailProofPurpose): string {
  const env = getEnv();
  return jwt.sign({ sub: email, email, purpose, type: "email_proof" }, env.JWT_ACCESS_SECRET, {
    expiresIn: EMAIL_PROOF_TTL_SECONDS,
  } as jwt.SignOptions);
}

export function verifyEmailProofToken(
  token: string,
  expectedPurpose: EmailProofPurpose,
): JwtEmailProofPayload {
  const env = getEnv();
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtEmailProofPayload;
  if (
    decoded.type !== "email_proof" ||
    !decoded.email ||
    decoded.purpose !== expectedPurpose
  ) {
    throw new Error("Invalid token type");
  }
  return decoded;
}
