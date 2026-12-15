import { expect, test } from "@playwright/test";
import { api, createUser, uniqueEmail } from "./emulator";

/**
 * The API is the source of truth for access: a signed-in user who isn't a member of a
 * business gets 403 NOT_A_MEMBER on every business-scoped endpoint, whatever the UI
 * shows. Runs against the API directly, with tokens from the Auth emulator.
 */
test("a non-member can't call another business's API", async () => {
  const ownerToken = await createUser(uniqueEmail("tenant-a"));
  const strangerToken = await createUser(uniqueEmail("tenant-b"));

  // The owner creates a business.
  const created = await api("/v1/businesses", {
    token: ownerToken,
    method: "POST",
    body: {
      name: "Tenant A Ltd",
      type: "agency",
      country: "NG",
      timezone: "Africa/Lagos",
      defaultCurrency: "USDC",
    },
  });
  expect(created.status).toBe(201);
  const businessId = (created.body as { id: string }).id;

  // The owner can read it.
  const own = await api("/v1/businesses/current", {
    token: ownerToken,
    businessId,
  });
  expect(own.status).toBe(200);

  // Someone else can't read, change or upload to it.
  const attempts = [
    api("/v1/businesses/current", { token: strangerToken, businessId }),
    api("/v1/businesses/current/onboarding", {
      token: strangerToken,
      businessId,
      method: "PATCH",
      body: { step: "done" },
    }),
    api("/v1/settings/logo-upload", {
      token: strangerToken,
      businessId,
      method: "POST",
      body: { contentType: "image/png", sizeBytes: 100 },
    }),
  ];
  for (const attempt of await Promise.all(attempts)) {
    expect(attempt.status).toBe(403);
    expect(attempt.body).toMatchObject({ error: { code: "NOT_A_MEMBER" } });
  }

  // Their own /v1/me doesn't list it.
  const me = await api("/v1/me", { token: strangerToken });
  expect(me.status).toBe(200);
  expect(me.body).toMatchObject({ memberships: [] });

  // And without a token there's nothing at all.
  const anonymous = await api("/v1/businesses/current", { businessId });
  expect(anonymous.status).toBe(401);
  expect(anonymous.body).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
});
