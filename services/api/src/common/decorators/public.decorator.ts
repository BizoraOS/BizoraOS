import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "auth:public";

/** Opts a route out of FirebaseAuthGuard: no ID token required (e.g. /health). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
