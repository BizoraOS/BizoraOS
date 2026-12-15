/*
 * Helpers for talking to the Firebase emulators (project "demo-stellaros") and the API
 * directly from tests. Ports match infra/firebase.json.
 */
import { z } from "zod";

export const WEB_URL = "http://localhost:3000";
/** IPv4 on purpose: Node resolves "localhost" to ::1 first, and the API listens on IPv4. */
export const API_URL = "http://127.0.0.1:3001";

const PROJECT = "demo-stellaros";
const AUTH = "http://127.0.0.1:9099";
const FIRESTORE = "http://127.0.0.1:8080";
/** The emulator accepts any API key; this one matches apps/web/.env.example. */
const API_KEY = "demo-api-key";

/** Emulator-only test password; never a real one. */
export const TEST_PASSWORD = "Orbit-e2e-Passw0rd!";

/** A fresh address per run, so runs never collide in the emulator. */
export function uniqueEmail(label: string): string {
  return `e2e-${label}-${String(Date.now())}-${String(Math.floor(Math.random() * 1e6))}@stellaros.test`;
}

export async function emulatorsRunning(): Promise<boolean> {
  try {
    const [auth, firestore] = await Promise.all([
      fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/config`),
      fetch(FIRESTORE),
    ]);
    return auth.ok && firestore.ok;
  } catch {
    return false;
  }
}

const OobCodesSchema = z.object({
  oobCodes: z.array(
    z.object({ email: z.string(), requestType: z.string(), oobLink: z.url() }),
  ),
});

/** The newest email-verification link the Auth emulator "sent" to `email`. */
export async function verificationLink(email: string): Promise<string> {
  const response = await fetch(
    `${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`,
  );
  const { oobCodes } = OobCodesSchema.parse(await response.json());
  const link = oobCodes
    .filter(
      (code) => code.email === email && code.requestType === "VERIFY_EMAIL",
    )
    .at(-1)?.oobLink;
  if (link === undefined) throw new Error(`No verification email for ${email}`);
  return link;
}

const SignUpSchema = z.object({ idToken: z.string(), localId: z.string() });

/** Creates an email/password user in the Auth emulator; returns an ID token. */
export async function createUser(email: string): Promise<string> {
  const response = await fetch(
    `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: TEST_PASSWORD,
        returnSecureToken: true,
      }),
    },
  );
  if (!response.ok) throw new Error(`signUp failed: ${await response.text()}`);
  return SignUpSchema.parse(await response.json()).idToken;
}

/** Calls the API as a user. Returns the status and parsed JSON body. */
export async function api(
  path: string,
  {
    token,
    businessId,
    method = "GET",
    body,
  }: {
    token?: string;
    businessId?: string;
    method?: string;
    body?: unknown;
  } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = {};
  if (token !== undefined) headers.Authorization = `Bearer ${token}`;
  if (businessId !== undefined) headers["X-Business-Id"] = businessId;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text === "" ? null : (JSON.parse(text) as unknown),
  };
}
