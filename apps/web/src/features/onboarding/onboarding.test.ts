import type { BusinessResource } from "@stellaros/types";
import { describe, expect, it, vi } from "vitest";

// done-step.tsx imports next/link; only its pure helper is under test here.
vi.mock("next/link", () => ({ default: () => null }));
const { nextSteps } = await import("./done-step");

const business = (
  overrides: Pick<BusinessResource, "goals" | "teamSize">,
): BusinessResource => overrides as BusinessResource;

const keys = (b: BusinessResource) => nextSteps(b).map((step) => step.key);

describe("nextSteps", () => {
  it("puts the owner's goals first, keeping the default order otherwise", () => {
    expect(keys(business({ goals: ["payments"], teamSize: "2_5" }))).toEqual([
      "wallet",
      "invoice",
      "team",
    ]);
    expect(keys(business({ goals: ["invoicing"], teamSize: "2_5" }))).toEqual([
      "invoice",
      "wallet",
      "team",
    ]);
  });

  it("skips inviting a team for a team of one, and inventory unless asked for", () => {
    expect(
      keys(business({ goals: ["inventory"], teamSize: "just_me" })),
    ).toEqual(["inventory", "invoice", "wallet"]);
  });
});
