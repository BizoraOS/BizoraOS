import { emulatorsRunning, WEB_URL } from "./emulator";

/** Routes the flows visit. `next dev` compiles each on first request, which is slow. */
const WARM_UP = [
  "/signup",
  "/verify-email",
  "/onboarding",
  "/dashboard",
  "/login",
];

export default async function globalSetup(): Promise<void> {
  // Fail fast with a clear message instead of timing out inside a test.
  if (!(await emulatorsRunning())) {
    throw new Error(
      "The Firebase emulators aren't running. Start them with `pnpm emulators` " +
        "(needs Java 21+) and run the tests again.",
    );
  }
  for (const path of WARM_UP) {
    await fetch(`${WEB_URL}${path}`, { redirect: "manual" });
  }
}
