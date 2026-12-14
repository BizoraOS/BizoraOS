import { z } from "zod";
import { OnboardingStepSchema } from "../firestore/businesses.js";
import { RoleSchema } from "../firestore/common.js";
import { UserSchema } from "../firestore/users.js";
import { BusinessIdSchema } from "../ids.js";
import { apiResource } from "./resource.js";

export const MembershipSummarySchema = z.object({
  businessId: BusinessIdSchema,
  name: z.string(),
  role: RoleSchema,
  /** "done" once the owner finished onboarding; the web resumes it otherwise. */
  onboardingStep: OnboardingStepSchema,
});
export type MembershipSummary = z.infer<typeof MembershipSummarySchema>;

/** GET /v1/me */
export const MeSchema = z.object({
  user: apiResource(UserSchema),
  memberships: z.array(MembershipSummarySchema),
});
export type Me = z.infer<typeof MeSchema>;
