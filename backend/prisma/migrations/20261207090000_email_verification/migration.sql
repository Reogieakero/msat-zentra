-- Teacher sign-up email verification codes (see EmailVerification in schema.prisma).
-- Additive only: no existing table is touched.

CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailVerification_email_purpose_createdAt_idx"
    ON "EmailVerification"("email", "purpose", "createdAt");

CREATE INDEX "EmailVerification_expiresAt_idx"
    ON "EmailVerification"("expiresAt");
