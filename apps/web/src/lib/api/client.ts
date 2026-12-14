import { ApiErrorSchema } from "@stellaros/types";
import type { z } from "zod";
import { env } from "@/lib/env";
import { auth } from "@/lib/firebase";

/**
 * Every failed API call, in the API's standard error shape
 * ({ error: { code, message, details, requestId } }). Failures that never reached the
 * API, or did not return that shape, get a code of their own: NETWORK_ERROR,
 * HTTP_<status> or INVALID_RESPONSE.
 */
export class ApiClientError extends Error {
  override readonly name = "ApiClientError";

  constructor(
    /** HTTP status, or 0 when the request never got a response. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId: string | null = null,
  ) {
    super(message);
  }
}

export interface ApiRequestOptions<S extends z.ZodType> {
  /** Validates the response body; use z.undefined() for 204 responses. */
  schema: S;
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as X-Business-Id on business-scoped endpoints. */
  businessId?: string;
  /** Required by money-related POSTs (docs/api/api-spec.md, Idempotency). */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

/**
 * Calls services/api with the signed-in user's ID token. On a 401 it refreshes the
 * token once and retries, which covers a token that expired or a role change that is
 * not in the cached token yet. Browser only: the token lives in the Firebase client.
 *
 *   const me = await apiFetch("/v1/me", { schema: MeSchema });
 */
export async function apiFetch<S extends z.ZodType>(
  path: `/${string}`,
  options: ApiRequestOptions<S>,
): Promise<z.output<S>> {
  let response = await send(path, options, false);
  if (response.status === 401 && auth.currentUser !== null) {
    const error = await toApiClientError(response);
    // A fresh token does not make a sign-in recent; the user must re-authenticate.
    if (error.code === "RECENT_LOGIN_REQUIRED") throw error;
    response = await send(path, options, true);
  }
  if (!response.ok) {
    throw await toApiClientError(response);
  }

  const data: unknown =
    response.status === 204 ? undefined : await readJson(response);
  const parsed = options.schema.safeParse(data);
  if (!parsed.success) {
    throw new ApiClientError(
      response.status,
      "INVALID_RESPONSE",
      "The API returned an unexpected response",
      parsed.error.issues,
      response.headers.get("X-Request-Id"),
    );
  }
  return parsed.data;
}

async function send(
  path: string,
  options: ApiRequestOptions<z.ZodType>,
  forceRefresh: boolean,
): Promise<Response> {
  const headers = new Headers({ Accept: "application/json" });
  const token = await auth.currentUser?.getIdToken(forceRefresh);
  if (token !== undefined) headers.set("Authorization", `Bearer ${token}`);
  if (options.businessId !== undefined) {
    headers.set("X-Business-Id", options.businessId);
  }
  if (options.idempotencyKey !== undefined) {
    headers.set("Idempotency-Key", options.idempotencyKey);
  }
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  try {
    return await fetch(`${env.NEXT_PUBLIC_API_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Could not reach the server. Check your connection and try again.",
    );
  }
}

async function toApiClientError(response: Response): Promise<ApiClientError> {
  const requestId = response.headers.get("X-Request-Id");
  const body = ApiErrorSchema.safeParse(await readJson(response));
  if (body.success) {
    const { code, message, details, requestId: id } = body.data.error;
    return new ApiClientError(response.status, code, message, details, id);
  }
  return new ApiClientError(
    response.status,
    `HTTP_${String(response.status)}`,
    response.statusText || "Request failed",
    undefined,
    requestId,
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return undefined;
  }
}
