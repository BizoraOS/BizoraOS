import { type Me, MeSchema } from "@stellaros/types";
import { apiFetch } from "./client";

/** The signed-in user's profile and businesses. The first call creates users/{uid}. */
export function getMe(signal?: AbortSignal): Promise<Me> {
  return apiFetch("/v1/me", { schema: MeSchema, ...(signal && { signal }) });
}
