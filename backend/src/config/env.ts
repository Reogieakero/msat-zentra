import { z } from "zod";
import { logger } from "../lib/pino.js";

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(1),
  JWT_REFRESH_SECRET: z.string().min(1),
  JWT_ACCESS_TTL: z.string().default("60m"),
  JWT_REFRESH_TTL: z.string().default("7d"),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  MOBILE_ORIGIN: z.string().default("msat-zentra://app"),
  STORAGE_BUCKET: z.string().default("zentra-docs"),
  SF10_STORAGE_BUCKET: z.string().min(1).optional(),
  REFERRAL_STORAGE_BUCKET: z.string().min(1).optional(),
  CLINIC_STORAGE_BUCKET: z.string().min(1).optional(),
  OCR_WORKER_URL: z.string().optional(),
  // soffice binary used to turn the SF10 XLSX template into a PDF with Excel's
  // own layout. Optional: when unset the usual install paths (and PATH) are
  // probed, and a missing binary falls back to the built-in renderer.
  SF10_SOFFICE_PATH: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  CACHE_TTL_SECONDS: z.coerce.number().default(60),
  CACHE_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  GRADE_FLAG_ESCALATION_DAYS: z.coerce.number().default(7),
  // Proxy hops to trust for req.ip (presence geolocation). Defaults to 1 in
  // production so a reverse proxy's X-Forwarded-For is honoured.
  TRUST_PROXY: z.string().min(1).optional(),
  // Base64 32-byte key for AES-256-GCM contact-number encryption.
  CONTACT_ENCRYPTION_KEY: z.string().min(1).optional(),
  // Gmail SMTP for sign-up verification codes. APP_PASSWORD is a Google
  // "App password" (16 chars, no spaces) — never the account password. When
  // unset, the code is logged instead of mailed in development, and the
  // sign-up endpoint answers 503 in production.
  GMAIL_USER: z.string().email().optional(),
  APP_PASSWORD: z.string().min(1).optional(),
  // Which transport mails the sign-up / password-reset codes:
  //  - "supabase" (default): Supabase Auth sends via the project's custom SMTP,
  //    so the API host never opens an SMTP socket. Required where outbound SMTP
  //    is blocked (Render's free plan blocks 25/465/587).
  //  - "smtp": the backend sends through Gmail with nodemailer (lib/mailer.ts),
  //    and logs the code instead when GMAIL_USER/APP_PASSWORD are unset.
  AUTH_EMAIL_PROVIDER: z.enum(["supabase", "smtp"]).default("supabase"),
  // Firebase service-account JSON (raw or base64). Absent => push is a no-op,
  // so local development and CI need no Firebase project.
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().min(1).optional(),
  // Refresh-cookie SameSite policy. Leave unset (Lax) when the web app and this
  // API share a registrable domain; set "none" when they are on unrelated hosts
  // (e.g. *.vercel.app + *.onrender.com), which forces the cookie Secure.
  COOKIE_SAMESITE: z.enum(["lax", "none"]).optional(),
}).superRefine((value, ctx) => {
  // Never ship to production with plaintext contact numbers.
  if (value.NODE_ENV === "production" && !value.CONTACT_ENCRYPTION_KEY) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["CONTACT_ENCRYPTION_KEY"],
      message: "CONTACT_ENCRYPTION_KEY is required in production",
    });
  }
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    logger.error({ fieldErrors: parsed.error.flatten().fieldErrors }, "Invalid environment variables");
    throw new Error("Environment validation failed");
  }
  cached = parsed.data;
  return cached;
}
