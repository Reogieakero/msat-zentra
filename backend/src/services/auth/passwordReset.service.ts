import argon2 from "argon2";
import { prisma } from "../../lib/prisma.js";
import { AppError } from "../../lib/errors.js";
import { writeAudit } from "../../lib/audit.js";
import { readEmailProofToken } from "./emailVerification.service.js";

/**
 * Finish a "forgot password" flow. The caller proves ownership of the email
 * with the proof token minted after the 6-digit code was accepted; the token is
 * scoped to password reset, so a teacher sign-up proof cannot be replayed here.
 *
 * Every existing refresh token is revoked: a reset must also kick out any device
 * still holding the old password's session.
 */
export async function resetPasswordWithProof(proofToken: string, newPassword: string) {
  const email = readEmailProofToken(proofToken, "password_reset");

  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true, email: true },
  });
  if (!user) {
    throw new AppError(
      401,
      "INVALID_EMAIL_PROOF",
      "Your email verification expired. Start the reset again.",
    );
  }

  const passwordHash = await argon2.hash(newPassword);

  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash } }),
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
  ]);

  await writeAudit({
    userId: user.id,
    actionType: "update",
    sourceTable: "users",
    sourceId: user.id,
    reason: "Password reset via emailed code",
  });

  return { email: user.email };
}
