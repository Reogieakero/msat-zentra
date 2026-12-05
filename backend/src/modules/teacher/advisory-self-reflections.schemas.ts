import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";

export const adviserSelfReflectionsQuerySchema = paginationQuerySchema().extend({
  sectionId: z.string().trim().max(64).optional(),
  status: z.enum(["submitted", "unsubmitted"]).optional(),
});
