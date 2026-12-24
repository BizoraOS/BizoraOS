import {
  type ActivityPage,
  ActivityPageSchema,
  type ListActivityQuery,
} from "@stellaros/types";
import { apiFetch } from "./client";

/** GET /v1/activity: one page, newest first. Owners and admins only. */
export function listActivity(
  businessId: string,
  query: Partial<ListActivityQuery>,
  signal?: AbortSignal,
): Promise<ActivityPage> {
  const params = new URLSearchParams();
  if (query.type !== undefined) params.set("type", query.type);
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.cursor !== undefined) params.set("cursor", query.cursor);
  const search = params.size > 0 ? `?${params.toString()}` : "";
  return apiFetch(`/v1/activity${search}`, {
    businessId,
    schema: ActivityPageSchema,
    ...(signal !== undefined && { signal }),
  });
}
