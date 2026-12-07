import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import { getEnv } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./pino.js";

/**
 * Transactional mail for the school's own Gmail account.
 *
 * Gmail rewrites (or refuses) a From that is not the authenticated account, so
 * the sender is always GMAIL_USER. Gmail also caps a free account at roughly
 * 500 recipients/day — enough for teacher sign-ups, not for bulk school mail.
 */
let transport: Transporter | null = null;

function getTransport(): Transporter | null {
  const env = getEnv();
  if (!env.GMAIL_USER || !env.APP_PASSWORD) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: env.GMAIL_USER, pass: env.APP_PASSWORD },
      // Never let a stuck SMTP handshake hold a signup request open; the route
      // answers with a clear "try again" instead.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transport;
}

export type VerificationEmailPurpose = "teacher_signup" | "password_reset";

export interface VerificationEmailInput {
  to: string;
  code: string;
  expiresInMinutes: number;
  purpose: VerificationEmailPurpose;
}

export async function sendVerificationCodeEmail({
  to,
  code,
  expiresInMinutes,
  purpose,
}: VerificationEmailInput): Promise<void> {
  const env = getEnv();
  const mailer = getTransport();

  if (!mailer) {
    // Local development without SMTP credentials: the developer still needs the
    // code, so it goes to the server log. Production refuses instead of
    // pretending the mail was sent.
    if (env.NODE_ENV === "production") {
      throw new AppError(
        503,
        "MAIL_NOT_CONFIGURED",
        "Email delivery is not configured. Contact the school administrator.",
      );
    }
    logger.warn(
      { to, code, expiresInMinutes },
      "GMAIL_USER/APP_PASSWORD unset — verification code logged instead of emailed",
    );
    return;
  }

  const isReset = purpose === "password_reset";
  const subject = isReset ? "Reset your Zentra password" : "Your Zentra verification code";
  const lead = isReset
    ? "Your Zentra password reset code is"
    : "Your Zentra teacher sign-up verification code is";
  const heading = isReset ? "Reset your password" : "Verify your teacher email";
  const instruction = isReset
    ? "Enter this code on the password reset page to choose a new password."
    : "Enter this code on the sign-up page to continue.";
  const text = [
    `${lead} ${code}.`,
    "",
    `It expires in ${expiresInMinutes} minutes. If you did not ask for this code, you can ignore this email.`,
    "",
    "Mati School of Arts and Trades — Zentra",
  ].join("\n");
  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#f6f4ef;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" style="max-width:440px;background:#ffffff;border:1px solid #e7e2d8;border-radius:10px;padding:28px;">
            <tr>
              <td>
                <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#b45309;">Zentra</p>
                <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;font-weight:600;">${heading}</h1>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#57534e;">
                  ${instruction} It expires in ${expiresInMinutes} minutes.
                </p>
                <p style="margin:0 0 18px;padding:14px 18px;border-radius:8px;background:#fffbeb;border:1px solid #fde68a;font-size:28px;font-weight:700;letter-spacing:0.28em;text-align:center;color:#422006;">
                  ${code}
                </p>
                <p style="margin:0;font-size:12px;line-height:1.6;color:#78716c;">
                  If you did not ask for this code, you can ignore this email.
                </p>
              </td>
            </tr>
          </table>
          <p style="margin:14px 0 0;font-size:11px;color:#a8a29e;">Mati School of Arts and Trades — Zentra</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  try {
    await mailer.sendMail({
      from: `"Zentra" <${env.GMAIL_USER}>`,
      to,
      subject,
      text,
      html,
    });
  } catch (err) {
    logger.error({ err, to }, "verification email failed");
    throw new AppError(
      502,
      "MAIL_SEND_FAILED",
      "We could not send the verification email. Try again in a moment.",
    );
  }
}
