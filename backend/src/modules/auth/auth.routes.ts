import { Router } from "express";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../lib/errors.js";
import { REALTIME_TOKEN_TTL_SECONDS, signRealtimeToken, verifyAccess, verifyRefresh } from "../../lib/jwt.js";
import {
  clearRefreshCookie,
  getRefreshCookie,
  isSecureContext,
  setRefreshCookie,
} from "../../lib/cookies.js";
import {
  changePasswordSchema,
  googleCompleteSchema,
  googleCompleteStaffSchema,
  googleExchangeSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordResetSchema,
  passwordResetVerifySchema,
  registerSchema,
  teacherSignupCompleteSchema,
  teacherSignupStartSchema,
  teacherSignupVerifySchema,
} from "./auth.schemas.js";
import {
  changePassword,
  login,
  refreshTokens,
  register,
} from "../../services/auth/session.service.js";
import {
  completeGoogleSignup,
  completeGoogleStaffSignup,
  exchangeGoogleSession,
  type GooglePortalRole,
} from "../../services/auth/google.service.js";
import {
  readEmailProofToken,
  startPasswordReset,
  startTeacherSignup,
  verifyPasswordResetCode,
  verifyTeacherSignup,
} from "../../services/auth/emailVerification.service.js";
import { resetPasswordWithProof } from "../../services/auth/passwordReset.service.js";
import { clearPresence, clientIp, recordLogout } from "../../services/presence.service.js";

const router = Router();

router.post("/register/:kind", validate("body", registerSchema), async (req, res, next) => {
  try {
    const { email, password, fullName, suffix, role, contactNumber, lrn, employeeId, department } =
      req.body as {
        email: string;
        password: string;
        fullName: string;
        suffix?: string;
        role: "student" | "parent" | "subject_teacher" | "adviser";
        contactNumber?: string;
        lrn?: string;
        employeeId?: string;
        department?: string;
      };
    const user = await register({
      email,
      password,
      fullName,
      suffix,
      role,
      contactNumber,
      lrn,
      employeeId,
      department,
    });
    res.status(201).json(user);
  } catch (e) {
    next(e);
  }
});

// Teacher sign-up with email + password (the Google flow stays available).
// Step 1 mails a 6-digit code; step 2 proves the email; step 3 creates the
// pending account for the administrator to approve.
router.post(
  "/register/teacher/start",
  validate("body", teacherSignupStartSchema),
  async (req, res, next) => {
    try {
      const { email } = req.body as { email: string };
      const result = await startTeacherSignup(email);
      res.status(202).json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/register/teacher/verify",
  validate("body", teacherSignupVerifySchema),
  async (req, res, next) => {
    try {
      const { email, code } = req.body as { email: string; code: string };
      const result = await verifyTeacherSignup(email, code);
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/register/teacher/complete",
  validate("body", teacherSignupCompleteSchema),
  async (req, res, next) => {
    try {
      const { proofToken, password, fullName, suffix, contactNumber, employeeId, department } =
        req.body as {
          proofToken: string;
          password: string;
          fullName: string;
          suffix?: string;
          contactNumber?: string;
          employeeId?: string;
          department?: string;
        };
      const email = readEmailProofToken(proofToken, "teacher_signup");
      const user = await register({
        email,
        password,
        fullName,
        suffix,
        role: "subject_teacher",
        contactNumber,
        employeeId,
        department,
      });
      res.status(201).json(user);
    } catch (e) {
      next(e);
    }
  },
);

// Forgot password, in three requests: mail a code, prove the email, then set a
// new password. The first step answers the same way whether or not the address
// has an account, so it cannot be used to probe for registered emails.
router.post("/password/forgot", validate("body", forgotPasswordSchema), async (req, res, next) => {
  try {
    const { email } = req.body as { email: string };
    const result = await startPasswordReset(email);
    res.status(202).json(result);
  } catch (e) {
    next(e);
  }
});

router.post(
  "/password/verify",
  validate("body", passwordResetVerifySchema),
  async (req, res, next) => {
    try {
      const { email, code } = req.body as { email: string; code: string };
      const result = await verifyPasswordResetCode(email, code);
      res.json(result);
    } catch (e) {
      next(e);
    }
  },
);

router.post("/password/reset", validate("body", passwordResetSchema), async (req, res, next) => {
  try {
    const { proofToken, password } = req.body as { proofToken: string; password: string };
    await resetPasswordWithProof(proofToken, password);
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

router.post("/login", validate("body", loginSchema), async (req, res, next) => {
  try {
    const { email, password, role, remember } = req.body as {
      email: string;
      password: string;
      role?: "student" | "staff" | "parent" | "admin";
      remember: boolean;
    };
    const { accessToken, refreshToken, role: userRole } = await login({
      email,
      password,
      role,
      ip: clientIp(req),
    });

    setRefreshCookie(res, refreshToken, {
      secure: isSecureContext(),
      persistent: remember,
    });
    res.json({ accessToken, role: userRole });
  } catch (e) {
    next(e);
  }
});

// Google sign-in/sign-up: the browser completes OAuth with Supabase Auth, then
// exchanges the Supabase access token for the app's own session here.
router.post("/google/exchange", validate("body", googleExchangeSchema), async (req, res, next) => {
  try {
    const { supabaseAccessToken, role, intent } = req.body as {
      supabaseAccessToken: string;
      role?: GooglePortalRole;
      intent: "login" | "signup";
    };
    const result = await exchangeGoogleSession(
      supabaseAccessToken,
      role ?? null,
      intent,
      clientIp(req),
    );
    if (result.status === "active") {
      setRefreshCookie(res, result.refreshToken, { secure: isSecureContext() });
      res.json({ accessToken: result.accessToken, role: result.role });
      return;
    }
    res.json(result);
  } catch (e) {
    next(e);
  }
});

router.post("/google/complete", validate("body", googleCompleteSchema), async (req, res, next) => {
  try {
    const { supabaseAccessToken, lrn, contactNumber } = req.body as {
      supabaseAccessToken: string;
      lrn: string;
      contactNumber?: string;
    };
    res.json(await completeGoogleSignup(supabaseAccessToken, { lrn, contactNumber }));
  } catch (e) {
    next(e);
  }
});

router.post(
  "/google/complete-staff",
  validate("body", googleCompleteStaffSchema),
  async (req, res, next) => {
    try {
      const { supabaseAccessToken, fullName, suffix, contactNumber, employeeId, department } =
        req.body as {
          supabaseAccessToken: string;
          fullName: string;
          suffix?: string;
          contactNumber?: string;
          employeeId?: string;
          department?: string;
        };
      res.json(
        await completeGoogleStaffSignup(supabaseAccessToken, {
          fullName,
          suffix,
          contactNumber,
          employeeId,
          department,
        }),
      );
    } catch (e) {
      next(e);
    }
  },
);

router.post(
  "/change-password",
  requireAuth,
  validate("body", changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body as {
        currentPassword: string;
        newPassword: string;
      };
      res.json(await changePassword(req.user!.id, currentPassword, newPassword));
    } catch (e) {
      next(e);
    }
  }
);

router.post("/refresh", async (req, res, next) => {
  try {
    const stored = getRefreshCookie(req);
    if (!stored) throw new AppError(401, "INVALID_REFRESH", "Invalid refresh token");
    const { accessToken, refreshToken } = await refreshTokens(stored.token, clientIp(req));

    // Keep the lifetime the person chose: a session-only cookie must not turn
    // persistent just because the tab rotated its token.
    setRefreshCookie(res, refreshToken, {
      secure: isSecureContext(),
      persistent: stored.persistent,
    });
    res.json({ accessToken });
  } catch (e) {
    next(e);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    clearRefreshCookie(res, { secure: isSecureContext() });
    // Remove the user from the admin presence globe right away instead of
    // waiting for the 5-minute activity window to lapse. The refresh cookie
    // identifies them even when the access token has already expired.
    let userId: string | null = null;
    const refresh = getRefreshCookie(req);
    if (refresh) {
      try {
        userId = verifyRefresh(refresh.token).sub;
      } catch {
        // Expired/invalid refresh cookie — try the access token below.
      }
    }
    if (!userId) {
      const header = req.headers.authorization;
      if (header?.startsWith("Bearer ")) {
        try {
          userId = verifyAccess(header.slice(7)).sub;
        } catch {
          // Nothing identifiable left; the cookie is still cleared.
        }
      }
    }
    if (userId) {
      clearPresence(userId);
      void recordLogout(userId, clientIp(req));
    }
    res.json({ loggedOut: true });
  } catch (e) {
    next(e);
  }
});

// Short-lived Supabase-format token for authenticated realtime subscriptions.
// The app's own access token can't be reused for Supabase Realtime because its
// `role` claim carries the app role, not "authenticated".
router.get("/realtime-token", requireAuth, (req, res, next) => {
  try {
    res.json({
      token: signRealtimeToken(req.user!.id, req.user!.role),
      expiresIn: REALTIME_TOKEN_TTL_SECONDS,
    });
  } catch (e) {
    next(e);
  }
});

export default router;
