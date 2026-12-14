import {
  type BusinessResource,
  BusinessResourceSchema,
  type CreateBusinessRequest,
  LogoUploadResponseSchema,
  type UpdateOnboardingRequest,
} from "@stellaros/types";
import { ApiClientError, apiFetch } from "./client";

export function createBusiness(
  input: CreateBusinessRequest,
): Promise<BusinessResource> {
  return apiFetch("/v1/businesses", {
    method: "POST",
    body: input,
    schema: BusinessResourceSchema,
  });
}

export function getCurrentBusiness(
  businessId: string,
): Promise<BusinessResource> {
  return apiFetch("/v1/businesses/current", {
    businessId,
    schema: BusinessResourceSchema,
  });
}

export function updateOnboarding(
  businessId: string,
  input: UpdateOnboardingRequest,
): Promise<BusinessResource> {
  return apiFetch("/v1/businesses/current/onboarding", {
    method: "PATCH",
    businessId,
    body: input,
    schema: BusinessResourceSchema,
  });
}

/**
 * Uploads a logo straight to Cloud Storage through a signed URL, then saves it on the
 * business. The file never passes through the API.
 */
export async function uploadLogo(
  businessId: string,
  file: File,
): Promise<BusinessResource> {
  const ticket = await apiFetch("/v1/settings/logo-upload", {
    method: "POST",
    businessId,
    body: { contentType: file.type, sizeBytes: file.size },
    schema: LogoUploadResponseSchema,
  });

  let response: Response;
  try {
    response = await fetch(ticket.uploadUrl, {
      method: "PUT",
      headers: ticket.headers,
      body: file,
    });
  } catch {
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and try again.",
    );
  }
  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      "UPLOAD_FAILED",
      "We couldn't upload the logo.",
    );
  }

  return apiFetch("/v1/settings/logo", {
    method: "PUT",
    businessId,
    body: { path: ticket.path },
    schema: BusinessResourceSchema,
  });
}
