import { SetMetadata } from "@nestjs/common";

export const IS_SIGNED_IN_KEY = "auth:signed-in";

/**
 * Marks a route for any signed-in user, with no business (the "User" role in the API
 * spec), e.g. GET /v1/me. FirebaseAuthGuard already requires the token; this makes the
 * choice explicit, and the route-coverage test rejects routes without @Public(),
 * @SignedIn() or @Roles().
 */
export const SignedIn = () => SetMetadata(IS_SIGNED_IN_KEY, true);
