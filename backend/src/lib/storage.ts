import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnv } from "../config/env.js";
import { AppError } from "./errors.js";
import { logger } from "./pino.js";

let client: SupabaseClient | null = null;

function getClient(): SupabaseClient {
  if (client) return client;
  const env = getEnv();
  client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_ANON_KEY);
  return client;
}

export function getSf10Bucket(): string {
  const env = getEnv();
  return env.SF10_STORAGE_BUCKET ?? env.STORAGE_BUCKET;
}

export function getReferralBucket(): string {
  const env = getEnv();
  return env.REFERRAL_STORAGE_BUCKET ?? env.CLINIC_STORAGE_BUCKET ?? env.STORAGE_BUCKET;
}

async function ensureBucketExists(bucket: string): Promise<void> {
  const c = getClient();
  const { data, error } = await c.storage.listBuckets();
  if (!error && data?.some((b) => b.name === bucket)) return;

  const { error: createError } = await c.storage.createBucket(bucket, { public: true });
  if (createError && !/already exists|duplicate/i.test(createError.message)) {
    logger.error({ bucket, message: createError.message }, '[storage] auto-create bucket failed');
  }
}

function isBucketNotFound(message: string): boolean {
  return /bucket not found|bucketnotfound|no such bucket|does not exist/i.test(message);
}

export async function uploadFile(
  buffer: Buffer,
  path: string,
  contentType: string,
  bucket?: string,
): Promise<string> {
  const c = getClient();
  const targetBucket = bucket ?? getEnv().STORAGE_BUCKET;

  let { error } = await c.storage
    .from(targetBucket)
    .upload(path, buffer, { contentType, upsert: true });

  if (error && isBucketNotFound(error.message)) {

    logger.warn({ bucket: targetBucket, path }, '[storage] bucket not found — creating it and retrying');
    await ensureBucketExists(targetBucket);
    ({ error } = await c.storage
      .from(targetBucket)
      .upload(path, buffer, { contentType, upsert: true }));
  }

  if (error) {
    logger.error({ bucket: targetBucket, path, message: error.message }, '[storage] upload failed');
    throw new AppError(
      502,
      "STORAGE_ERROR",
      `File upload failed (bucket "${targetBucket}"): ${error.message}. ` +
        `Create the "${targetBucket}" bucket in Supabase Dashboard > Storage (public) and retry.`,
    );
  }
  const { data } = c.storage.from(targetBucket).getPublicUrl(path);
  return data.publicUrl;
}

export function sf10ObjectPath(studentId: string, ext: string): string {
  const safeExt = ext.replace(/[^a-z0-9]/gi, "").toLowerCase() || "pdf";
  return `sf10/${studentId}-${Date.now()}.${safeExt}`;
}

export function clinicSessionObjectPath(sessionId: string, originalName: string): string {
  const ext = (originalName.split(".").pop() ?? "jpg").replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
  return `clinic/${sessionId}-${Date.now()}.${ext}`;
}

export function admMeetingObjectPath(meetingId: string, originalName: string): string {
  const ext = (originalName.split(".").pop() ?? "jpg").replace(/[^a-z0-9]/gi, "").toLowerCase() || "jpg";
  return `adm-meetings/${meetingId}-${Date.now()}.${ext}`;
}

/** Answered-module upload (PDF/Word) for the advisory modules desk. */
export function advisorySubmissionObjectPath(moduleId: string, originalName: string): string {
  const ext = (originalName.split(".").pop() ?? "pdf").replace(/[^a-z0-9]/gi, "").toLowerCase() || "pdf";
  return `advisory-submissions/${moduleId}-${Date.now()}.${ext}`;
}

/** A learner's self-reflection attachment (PDF/Word/photo). */
export function selfReflectionObjectPath(studentId: string, originalName: string): string {
  const ext = (originalName.split(".").pop() ?? "pdf").replace(/[^a-z0-9]/gi, "").toLowerCase() || "pdf";
  return `self-reflections/${studentId}-${Date.now()}.${ext}`;
}

/** The adviser's own module handout (PDF/Word) uploaded at release time. */
export function advisoryModuleObjectPath(originalName: string): string {
  const ext = (originalName.split(".").pop() ?? "pdf").replace(/[^a-z0-9]/gi, "").toLowerCase() || "pdf";
  const base = originalName
    .replace(/\.[^.]+$/, "")
    .normalize("NFKD")
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "module";
  return `advisory-modules/${Date.now()}-${base}.${ext}`;
}
