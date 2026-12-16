import { expect, test } from "@playwright/test";
import { TEST_PASSWORD, uniqueEmail, verificationLink } from "./emulator";

test("sign up, verify, onboard, reach the dashboard and sign out", async ({
  page,
}) => {
  const email = uniqueEmail("owner");

  await test.step("sign up", async () => {
    await page.goto("/signup");
    await page.getByLabel("Full name").fill("Orbit Owner");
    await page.getByLabel("Work email").fill(email);
    await page.getByLabel("Password", { exact: true }).fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
    await page.getByRole("checkbox", { name: /I agree/ }).click();
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page).toHaveURL(/\/verify-email$/);
    await expect(
      page.getByRole("heading", { name: "Check your inbox" }),
    ).toBeVisible();
  });

  await test.step("verify with the emulator's link", async () => {
    // The Auth emulator verifies the address, then continues to /verify-email, which
    // notices and moves on to onboarding.
    await page.goto(await verificationLink(email));
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  await test.step("without a business, the dashboard sends you to onboarding", async () => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  await test.step("onboard", async () => {
    await page.getByLabel("Business name").fill("Orbit Studio");
    await page.getByRole("combobox", { name: "Type of business" }).click();
    await page.getByRole("option", { name: "Agency or studio" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(
      page.getByRole("heading", { name: "How will you use StellarOS?" }),
    ).toBeVisible();
    await page.getByRole("combobox", { name: /How many people/ }).click();
    await page.getByRole("option", { name: "2–5 people" }).click();
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(
      page.getByRole("heading", { name: "Get paid in USDC" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Skip for now" }).click();

    await expect(
      page.getByRole("heading", { name: "Orbit Studio is ready" }),
    ).toBeVisible();
  });

  await test.step("reach the dashboard", async () => {
    await page.getByRole("link", { name: "Go to dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await expect(page.getByText("Orbit Studio")).toBeVisible();
    await expect(page.getByText("Owner", { exact: true })).toBeVisible();
  });

  await test.step("sign out", async () => {
    // The user menu sits in the sidebar footer, labelled with the user's name.
    await page.getByRole("button", { name: /Orbit Owner/ }).click();
    await page.getByRole("menuitem", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?returnTo=%2Fdashboard$/);
  });
});

test("signed-out visitors are sent to /login with returnTo", async ({
  page,
}) => {
  await page.goto("/invoices/new?customer=abc");
  await expect(page).toHaveURL(
    /\/login\?returnTo=%2Finvoices%2Fnew%3Fcustomer%3Dabc$/,
  );
});

test("unknown pages show the 404 page", async ({ page }) => {
  const response = await page.goto("/this-page-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "We couldn't find that page" }),
  ).toBeVisible();
});
