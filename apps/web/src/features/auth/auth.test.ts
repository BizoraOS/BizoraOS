import { FirebaseError } from "firebase/app";
import { describe, expect, it, vi } from "vitest";
import { authErrorMessage } from "./auth-error-message";

// redirect.ts is a client module; only its pure helper is under test here.
vi.mock("next/navigation", () => ({}));
vi.mock("@/lib/auth/auth-provider", () => ({}));
const { safeNextPath } = await import("./redirect");

describe("safeNextPath", () => {
  it("keeps paths on this site, with their query", () => {
    expect(safeNextPath("/invoices/new?customer=abc")).toBe(
      "/invoices/new?customer=abc",
    );
    expect(safeNextPath("/settings/team")).toBe("/settings/team");
  });

  it("falls back to /dashboard for anything that could leave the site", () => {
    for (const next of [
      null,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "dashboard",
    ]) {
      expect(safeNextPath(next)).toBe("/dashboard");
    }
  });

  it("never sends the user back to an auth page", () => {
    expect(safeNextPath("/login?next=/x")).toBe("/dashboard");
    expect(safeNextPath("/forgot-password")).toBe("/dashboard");
  });
});

describe("authErrorMessage", () => {
  const error = (code: string) => new FirebaseError(code, "Firebase: …");

  it("never reveals whether the email or the password was wrong", () => {
    const messages = new Set(
      [
        "auth/invalid-credential",
        "auth/wrong-password",
        "auth/user-not-found",
        "auth/invalid-login-credentials",
      ].map((code) => authErrorMessage(error(code))),
    );
    expect([...messages]).toEqual(["Email or password is incorrect."]);
  });

  it("explains rate limits and network failures", () => {
    expect(authErrorMessage(error("auth/too-many-requests"))).toBe(
      "Too many attempts. Try again in a few minutes.",
    );
    expect(authErrorMessage(error("auth/network-request-failed"))).toMatch(
      /couldn't reach the server/,
    );
  });

  it("stays quiet when the user closed the Google window", () => {
    expect(authErrorMessage(error("auth/popup-closed-by-user"))).toBeNull();
    expect(authErrorMessage(error("auth/cancelled-popup-request"))).toBeNull();
  });

  it("uses the caller's fallback for unknown codes and non-Firebase errors", () => {
    expect(authErrorMessage(error("auth/internal-error"))).toBe(
      "We couldn't sign you in. Try again in a moment.",
    );
    expect(authErrorMessage(new Error("boom"), "We couldn't send it.")).toBe(
      "We couldn't send it.",
    );
  });
});
