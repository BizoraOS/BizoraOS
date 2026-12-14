import { z } from "zod";
import { UserIdSchema } from "../ids.js";
import {
  ActorIdSchema,
  AddressSchema,
  AuditFieldsSchema,
  CountryCodeSchema,
  CurrencySchema,
  RoleSchema,
  SoftDeleteFieldsSchema,
} from "./common.js";

export const BusinessTypeSchema = z.enum([
  "agency",
  "freelancer",
  "consulting",
  "software",
  "ecommerce",
  "retail",
  "other",
]);
export type BusinessType = z.infer<typeof BusinessTypeSchema>;

/** Collected in onboarding to personalise the dashboard. */
export const TeamSizeSchema = z.enum(["just_me", "2_5", "6_20", "21_plus"]);
export type TeamSize = z.infer<typeof TeamSizeSchema>;

/** What the owner wants to do first, in onboarding. Orders the dashboard's next steps. */
export const BusinessGoalSchema = z.enum([
  "invoicing",
  "payments",
  "inventory",
]);
export type BusinessGoal = z.infer<typeof BusinessGoalSchema>;

/**
 * The onboarding step the owner resumes at. Step 1 (business details) has no value:
 * the business document is created when it is completed.
 */
export const OnboardingStepSchema = z.enum(["team", "payments", "done"]);
export type OnboardingStep = z.infer<typeof OnboardingStepSchema>;

/** businesses/{businessId} */
export const BusinessSchema = z.object({
  name: z.string().min(1).max(120),
  type: BusinessTypeSchema,
  legalName: z.string().max(200).nullable(),
  country: CountryCodeSchema,
  /** IANA zone, e.g. "Africa/Lagos". Drives due dates and scheduled reminders. */
  timezone: z.string().min(1).max(64),
  defaultCurrency: CurrencySchema,
  /** Cloud Storage object path, served through short-lived signed URLs. */
  logoPath: z.string().max(500).nullable(),
  address: AddressSchema.nullable(),
  taxId: z.string().max(50).nullable(),
  invoiceSettings: z.object({
    numberPrefix: z.string().regex(/^[A-Z0-9-]{1,10}$/),
    defaultDueDays: z.number().int().min(0).max(365),
    footerNote: z.string().max(500).nullable(),
  }),
  ownerUid: UserIdSchema,
  status: z.enum(["active", "suspended"]),
  kycStatus: z.enum(["not_started", "pending", "verified", "rejected"]),
  plan: z.enum(["free"]),
  teamSize: TeamSizeSchema.nullable(),
  goals: z.array(BusinessGoalSchema).max(3),
  onboardingStep: OnboardingStepSchema,
  /** Set when the owner finishes onboarding (onboardingStep becomes "done"). */
  onboardingCompletedAt: z.date().nullable(),
  ...AuditFieldsSchema.shape,
  ...SoftDeleteFieldsSchema.shape,
});
export type Business = z.infer<typeof BusinessSchema>;

/** businesses/{businessId}/members/{uid}: the source of truth for roles. */
export const MemberSchema = z.object({
  role: RoleSchema,
  email: z.email(),
  displayName: z.string().max(120).nullable(),
  invitedBy: ActorIdSchema.nullable(),
  joinedAt: z.date(),
  ...AuditFieldsSchema.shape,
  ...SoftDeleteFieldsSchema.shape,
});
export type Member = z.infer<typeof MemberSchema>;

/** businesses/{businessId}/invitations/{invitationId} */
export const InvitationSchema = z.object({
  email: z.email(),
  /** Ownership is transferred, never granted by invitation. */
  role: RoleSchema.exclude(["owner"]),
  status: z.enum(["pending", "accepted", "revoked", "expired"]),
  /** SHA-256 of the emailed token; the token itself is never stored. */
  tokenHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.date(),
  acceptedBy: UserIdSchema.nullable(),
  acceptedAt: z.date().nullable(),
  ...AuditFieldsSchema.shape,
});
export type Invitation = z.infer<typeof InvitationSchema>;
