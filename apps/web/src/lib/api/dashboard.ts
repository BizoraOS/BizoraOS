import {
  type DashboardSummary,
  DashboardSummarySchema,
} from "@stellaros/types";
import { apiFetch } from "./client";

/** GET /v1/dashboard/summary for the active business (cached by the API for 60 s). */
export function getDashboardSummary(
  businessId: string,
  signal?: AbortSignal,
): Promise<DashboardSummary> {
  return apiFetch("/v1/dashboard/summary", {
    businessId,
    schema: DashboardSummarySchema,
    signal,
  });
}
