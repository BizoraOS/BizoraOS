import { z } from "zod";
import {
  BusinessGoalSchema,
  BusinessSchema,
  OnboardingStepSchema,
  TeamSizeSchema,
} from "../firestore/businesses.js";
import { apiResource } from "./resource.js";

/** Currencies a business can invoice in for now (PRD F1.2). */
export const InvoiceCurrencySchema = z.enum(["USD", "USDC"]);

/** POST /v1/businesses. The caller becomes the owner. */
export const CreateBusinessRequestSchema = z.strictObject({
  ...BusinessSchema.pick({
    name: true,
    type: true,
    country: true,
    timezone: true,
  }).shape,
  defaultCurrency: InvoiceCurrencySchema,
  legalName: BusinessSchema.shape.legalName.optional(),
  address: BusinessSchema.shape.address.optional(),
  taxId: BusinessSchema.shape.taxId.optional(),
});
export type CreateBusinessRequest = z.infer<typeof CreateBusinessRequestSchema>;

/**
 * PATCH /v1/businesses/current/onboarding: saves progress so the owner resumes where
 * they stopped. "done" also sets onboardingCompletedAt.
 */
export const UpdateOnboardingRequestSchema = z.strictObject({
  step: OnboardingStepSchema,
  teamSize: TeamSizeSchema.optional(),
  goals: z.array(BusinessGoalSchema).max(3).optional(),
});
export type UpdateOnboardingRequest = z.infer<
  typeof UpdateOnboardingRequestSchema
>;

export const BusinessResourceSchema = apiResource(BusinessSchema);
export type BusinessResource = z.infer<typeof BusinessResourceSchema>;

/** 1 MB, per the API spec (POST /v1/settings/logo-upload). */
export const MAX_LOGO_BYTES = 1024 * 1024;
export const LogoContentTypeSchema = z.enum([
  "image/png",
  "image/jpeg",
  "image/svg+xml",
]);

/** POST /v1/settings/logo-upload */
export const LogoUploadRequestSchema = z.strictObject({
  contentType: LogoContentTypeSchema,
  sizeBytes: z.number().int().positive(),
});
export type LogoUploadRequest = z.infer<typeof LogoUploadRequestSchema>;

export const LogoUploadResponseSchema = z.object({
  /** Signed URL: PUT the file here with `headers`. */
  uploadUrl: z.url(),
  /** Send these headers with the PUT, exactly as given (the URL is signed with them). */
  headers: z.record(z.string(), z.string()),
  /** Pass to PUT /v1/settings/logo once the upload succeeded. */
  path: z.string(),
  expiresAt: z.iso.datetime(),
});
export type LogoUploadResponse = z.infer<typeof LogoUploadResponseSchema>;

/** PUT /v1/settings/logo */
export const SetLogoRequestSchema = z.strictObject({ path: z.string().min(1) });
export type SetLogoRequest = z.infer<typeof SetLogoRequestSchema>;
