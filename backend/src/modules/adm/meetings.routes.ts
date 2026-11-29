import { Router } from "express";
import multer from "multer";
import { requireAuth, requireRole } from "../../middleware/auth.js";
import { cache, invalidateTags } from "../../lib/cache.js";
import { validate } from "../../middleware/validate.js";
import {
  meetingBookSchema,
  meetingOutcomeSchema,
  meetingRescheduleSchema,
} from "./adm.schemas.js";
import {
  addAttachments,
  bookProfileMeeting,
  bookReferralMeeting,
  listProfileMeetings,
  recordOutcome,
  removeAttachment,
  rescheduleMeeting,
  rebookMeeting,
  type MeetingFile,
} from "../../services/adm/meetings.service.js";

const router = Router();

const meetingUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only JPG, PNG, or WEBP images are allowed for meeting documentation."));
    }
  },
});

const ADM_TAG_GROUP = ["adm", "adm-overview", "adm-referrals", "adm-meetings", "adm-certifications", "adm-approvals", "adm-devices", "adm-case", "overview", "principal"];

router.post(
  "/:id/meetings",
  requireAuth,
  requireRole("adm_coordinator"),
  validate("body", meetingBookSchema),
  async (req, res, next) => {
    try {
      const meeting = await bookProfileMeeting(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.id),
        {
          meetingDatetime: req.body.meetingDatetime as string,
          venue: req.body.venue as string,
          minutesOfMeeting: req.body.minutesOfMeeting as string | undefined,
          attendanceLogbookRef: req.body.attendanceLogbookRef as string | undefined,
          inviteeIds: req.body.inviteeIds as string[] | undefined,
        },
      );
      await invalidateTags(ADM_TAG_GROUP);
      res.status(201).json(meeting);
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/referral/:referralId/meetings",
  requireAuth,
  requireRole("adm_coordinator"),
  validate("body", meetingBookSchema),
  async (req, res, next) => {
    try {
      const meeting = await bookReferralMeeting(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.referralId),
        {
          meetingDatetime: req.body.meetingDatetime as string,
          venue: req.body.venue as string,
          minutesOfMeeting: req.body.minutesOfMeeting as string | undefined,
          attendanceLogbookRef: req.body.attendanceLogbookRef as string | undefined,
          inviteeIds: req.body.inviteeIds as string[] | undefined,
        },
      );
      await invalidateTags(ADM_TAG_GROUP);
      res.status(201).json(meeting);
    } catch (e) {
      next(e);
    }
  }
);

router.patch(
  "/meetings/:meetingId/reschedule",
  requireAuth,
  // The ADM coordinator owns parent-meeting bookings; guidance files and
  // reviews those cases and moves a meeting from its own schedule calendar.
  requireRole("adm_coordinator", "guidance_counselor"),
  validate("body", meetingRescheduleSchema),
  async (req, res, next) => {
    try {
      const updated = await rescheduleMeeting(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.meetingId),
        {
          meetingDatetime: req.body.meetingDatetime as string,
          venue: req.body.venue as string,
          attendanceLogbookRef: req.body.attendanceLogbookRef as string | undefined,
          inviteeIds: req.body.inviteeIds as string[] | undefined,
        },
      );
      await invalidateTags(ADM_TAG_GROUP);
      res.json(updated);
    } catch (e) {
      next(e);
    }
  }
);

// Books a *new* meeting for the same case instead of moving an existing one —
// the path used after a meeting is recorded as not attended so the missed
// booking stays on the case record.
router.post(
  "/meetings/:meetingId/rebook",
  requireAuth,
  requireRole("adm_coordinator"),
  validate("body", meetingBookSchema),
  async (req, res, next) => {
    try {
      const meeting = await rebookMeeting(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.meetingId),
        {
          meetingDatetime: req.body.meetingDatetime as string,
          venue: req.body.venue as string,
          minutesOfMeeting: req.body.minutesOfMeeting as string | undefined,
          attendanceLogbookRef: req.body.attendanceLogbookRef as string | undefined,
          inviteeIds: req.body.inviteeIds as string[] | undefined,
        },
      );
      await invalidateTags(ADM_TAG_GROUP);
      res.status(201).json(meeting);
    } catch (e) {
      next(e);
    }
  }
);

router.post(
  "/meetings/:meetingId/attachments",
  requireAuth,
  requireRole("adm_coordinator"),
  meetingUpload.array("files", 5),
  async (req, res, next) => {
    try {
      const files = (
        req as unknown as {
          files?: Array<{ buffer: Buffer; originalname: string; mimetype: string; size: number }>;
        }
      ).files ?? [];
      const created = await addAttachments(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.meetingId),
        files as MeetingFile[],
      );
      await invalidateTags(["adm", "adm-overview", "adm-referrals", "adm-meetings", "adm-certifications", "adm-approvals", "adm-devices", "adm-case", "overview"]);
      res.status(201).json(created);
    } catch (e) {
      next(e);
    }
  }
);

router.delete(
  "/meetings/:meetingId/attachments/:attachmentId",
  requireAuth,
  requireRole("adm_coordinator"),
  async (req, res, next) => {
    try {
      const result = await removeAttachment(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.meetingId),
        String(req.params.attachmentId),
      );
      await invalidateTags(["adm", "adm-overview", "adm-referrals", "adm-meetings", "adm-certifications", "adm-approvals", "adm-devices", "adm-case", "overview"]);
      res.json(result);
    } catch (e) {
      next(e);
    }
  }
);

router.get(
  "/:id/meetings",
  requireAuth,
  requireRole("adm_coordinator", "principal"),
  cache({ tags: ["adm", "adm-meetings", "adm-case"] }),
  async (req, res, next) => {
    try {
      res.json(await listProfileMeetings(String(req.params.id)));
    } catch (e) {
      next(e);
    }
  }
);

router.patch(
  "/meetings/:meetingId",
  requireAuth,
  requireRole("adm_coordinator"),
  validate("body", meetingOutcomeSchema),
  async (req, res, next) => {
    try {
      const updated = await recordOutcome(
        { userId: req.user!.id, role: req.user!.role, termId: req.termScope?.termId ?? null },
        String(req.params.meetingId),
        {
          attended: req.body.attended as boolean,
          minutesOfMeeting: req.body.minutesOfMeeting as string | undefined,
          attendanceLogbookRef: req.body.attendanceLogbookRef as string | undefined,
          parentConfirmedAt: req.body.parentConfirmedAt as string | undefined,
          attendees: req.body.attendees as { name: string; role: string; userId?: string }[] | undefined,
        },
      );
      await invalidateTags(ADM_TAG_GROUP);
      res.json(updated);
    } catch (e) {
      next(e);
    }
  }
);

export default router;
