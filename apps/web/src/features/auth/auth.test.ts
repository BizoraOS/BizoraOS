import { FirebaseError } from "firebase/app";
import { describe, expect, it, vi } from "vitest";
import { authErrorMessage } from "./auth-error-message";
import { passwordStrength } from "./password-strength";
import {
  RESEND_COOLDOWN_SECONDS,
  resendCooldownLeft,
} from "./verification-cooldown";

// redirect.ts is a client module; only its pure helper is under test here.
vi.mock("next/navigation", () => ({}));
vi.mock("@/lib/auth/auth-provider", () => ({}));
const { safeReturnTo } = await import("./redirect");

describe("safeReturnTo", () => {
  it("keeps paths on this site, with their query", () => {
    expect(safeReturnTo("/invoices/new?customer=abc")).toBe(
      "/invoices/new?customer=abc",
    );
    expect(safeReturnTo("/settings/team")).toBe("/settings/team");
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
      expect(safeReturnTo(next)).toBe("/dashboard");
    }
  });

  it("never sends the user back to an auth page", () => {
    for (const next of [
      "/login?returnTo=/x",
      "/forgot-password",
      "/signup",
      "/verify-email",
      "/signup/",
    ]) {
      expect(safeReturnTo(next)).toBe("/dashboard");
    }
    // Only exact auth pages, not paths that merely start with the same letters.
    expect(safeReturnTo("/signups-report")).toBe("/signups-report");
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

describe("passwordStrength", () => {
  it("scores length first, then variety", () => {
    expect(passwordStrength("Ab1!")).toBe(0); // too short
    expect(passwordStrength("lowercase")).toBe(1);
    expect(passwordStrength("lowercase7")).toBe(2);
    expect(passwordStrength("Lowercase7!x")).toBe(4);
    expect(passwordStrength("correct horse battery")).toBe(4);
  });

  it("marks down predictable runs", () => {
    expect(passwordStrength("password1234")).toBeLessThan(
      passwordStrength("password1934"),
    );
    expect(passwordStrength("aaaaaaaaaaaa")).toBeLessThanOrEqual(1);
  });
});

describe("resendCooldownLeft", () => {
  const sentAt = 1_000_000;

  it("counts down from 30 seconds after the last email", () => {
    expect(resendCooldownLeft(null)).toBe(0);
    expect(resendCooldownLeft(sentAt, sentAt)).toBe(RESEND_COOLDOWN_SECONDS);
    expect(resendCooldownLeft(sentAt, sentAt + 10_500)).toBe(20);
    expect(resendCooldownLeft(sentAt, sentAt + 30_000)).toBe(0);
  });

  it("never exceeds the cooldown, even if the clock went backwards", () => {
    expect(resendCooldownLeft(sentAt, sentAt - 60_000)).toBe(
      RESEND_COOLDOWN_SECONDS,
    );
  });
});
