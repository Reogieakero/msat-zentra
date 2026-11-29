import { Router } from "express";
import { validate } from "../../middleware/validate.js";
import { AppError } from "../../lib/errors.js";
import { SIGNUP_TOKEN_TTL_SECONDS, signSignupToken, verifyAccess, verifyRefresh, verifySignupToken } from "../../lib/jwt.js";
import {
  googleCompleteSchema,
  googleExchangeSchema,
  mobileCompleteSignupSchema,
  mobileLoginSchema,
  mobileLogoutSchema,
  mobileRefreshSchema,
  mobileRegisterSchema,
} from "./auth.schemas.js";
import {
  completeStudentSignup,
  login,
  refreshTokens,
  register,
} from "../../services/auth/session.service.js";
import {
  completeGoogleSignup,
  exchangeGoogleSession,
  type GooglePortalRole,
} from "../../services/auth/google.service.js";
import { clearPresence, clientIp, recordLogout } from "../../services/presence.service.js";

/**
 * Auth for the native mobile app. Same rules and services as the web
 * `/api/auth/*` routes, but the refresh token is returned in the JSON body
 * instead of an httpOnly cookie — a native client cannot hold cookies.
 *
 * Mounted at `/api/mobile/auth` behind the same `authLimiter`.
 */
const router = Router();

// Step 1 of a student sign-up: create the pending account and hand back a
// short-lived signup token that proves ownership for the details step.
router.post("/register", validate("body", mobileRegisterSchema), async (req, res, next) => {
  try {
    const { email, password, fullName, suffix, contactNumber } = req.body as {
      email: string;
      password: string;
      fullName: string;
      suffix?: string;
      contactNumber?: string;
    };
    const user = await register({
      email,
      password,
      fullName,
      suffix,
      // Mobile self-registration is student-only, by design.
      role: "student",
      contactNumber,
      deferNotify: true,
    });
    res.status(201).json({
      status: "needsDetails",
      signupToken: signSignupToken(user.id),
      expiresIn: SIGNUP_TOKEN_TTL_SECONDS,
    });
  } catch (e) {
    next(e);
  }
});

// Step 2: attach the LRN (and contact number). The account is only announced
// to the administrator here, so a half-finished sign-up never reaches the desk.
router.post(
  "/register/complete",
  validate("body", mobileCompleteSignupSchema),
  async (req, res, next) => {
    try {
      const { signupToken, lrn, contactNumber } = req.body as {
        signupToken: string;
        lrn: string;
        contactNumber?: string;
      };
      let payload: { sub: string };
      try {
        payload = verifySignupToken(signupToken);
      } catch {
        throw new AppError(401, "INVALID_SIGNUP_TOKEN", "This sign-up is no longer valid. Start again.");
      }
      res.json(await completeStudentSignup(payload.sub, { lrn, contactNumber }));
    } catch (e) {
      next(e);
    }
  },
);

router.post("/login", validate("body", mobileLoginSchema), async (req, res, next) => {
  try {
    const { email, password, role } = req.body as {
      email: string;
      password: string;
      role?: "student" | "staff" | "parent";
    };
    const { accessToken, refreshToken, role: userRole } = await login({
      email,
      password,
      role,
      ip: clientIp(req),
    });
    res.json({ accessToken, refreshToken, role: userRole });
  } catch (e) {
    next(e);
  }
});

// Google sign-in/sign-up: the app completes OAuth with Supabase, then posts the
// Supabase access token here. Same service as the web; an active result carries
// the refresh token in the body rather than a cookie.
router.post("/google/exchange", validate("body", googleExchangeSchema), async (req, res, next) => {
  try {
    const { supabaseAccessToken, role, intent } = req.body as {
      supabaseAccessToken: string;
      role?: GooglePortalRole;
      intent: "login" | "signup";
    };
    res.json(
      await exchangeGoogleSession(supabaseAccessToken, role ?? null, intent, clientIp(req)),
    );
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

// Mobile refresh: rotate both tokens from the refresh token the client stored.
router.post("/refresh", validate("body", mobileRefreshSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body as { refreshToken: string };
    const rotated = await refreshTokens(refreshToken, clientIp(req));
    res.json(rotated);
  } catch (e) {
    next(e);
  }
});

// Mobile logout: drop the user from the presence globe. The tokens are
// stateless, so the client simply discards them.
router.post("/logout", validate("body", mobileLogoutSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body as { refreshToken?: string };
    let userId: string | null = null;
    if (refreshToken) {
      try {
        userId = verifyRefresh(refreshToken).sub;
      } catch {
        // Expired/invalid refresh token — fall back to the access token.
      }
    }
    if (!userId) {
      const header = req.headers.authorization;
      if (header?.startsWith("Bearer ")) {
        try {
          userId = verifyAccess(header.slice(7)).sub;
        } catch {
          // Nothing identifiable left; still report a clean logout.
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

export default router;
