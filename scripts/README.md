# scripts

One-off development and operations scripts, such as seeding a local Firestore
emulator or rotating test keys.

Scripts read secrets from the environment or Secret Manager and never hardcode
them. Scripts are not part of any deployed build.

This folder is the `@stellaros/scripts` workspace. Node runs the `.ts` files
directly (type stripping), so use only erasable TypeScript syntax.

| Script    | Run         | What it does                                                                                                                                                                                          |
| --------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seed.ts` | `pnpm seed` | Fills the running emulators with one demo business (sign in as `demo@stellaros.test` / `demo-password`). Re-runnable. Refuses non-local emulator hosts and project ids that don't start with `demo-`. |
