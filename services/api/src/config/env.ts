import { StellarNetworkSchema } from "@stellaros/stellar";
import { z } from "zod";

/** Comma-separated origins, e.g. "http://localhost:3000,https://app.example.com". */
const originList = z
  .string()
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  )
  .pipe(z.array(z.url()).min(1));

/** "host:port", as the Firebase emulator variables expect. */
const emulatorHost = z
  .string()
  .regex(/^[\w.-]+:\d{2,5}$/, "Expected host:port");

/**
 * Environment variables for services/api. Keep in sync with .env.example.
 * Variables without a default are required: startup fails if any is missing or invalid.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: z.coerce.number().int().min(1).max(65535),
    CORS_ORIGINS: originList,
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
    THROTTLE_TTL_MS: z.coerce.number().int().positive().default(60_000),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),

    // Firebase Admin (docs/architecture/firebase.md)
    FIREBASE_PROJECT_ID: z.string().min(1),
    FIREBASE_STORAGE_BUCKET: z.string().min(1),
    /** Local development only. Cloud Run uses Application Default Credentials. */
    FIREBASE_SERVICE_ACCOUNT_PATH: z.string().min(1).optional(),
    /** Read directly by the Admin SDK when set; never allowed in production. */
    FIREBASE_AUTH_EMULATOR_HOST: emulatorHost.optional(),
    FIRESTORE_EMULATOR_HOST: emulatorHost.optional(),
    FIREBASE_STORAGE_EMULATOR_HOST: emulatorHost.optional(),

    // Google Cloud (docs/architecture/google-cloud.md). Credentials always come from
    // Application Default Credentials, never from a variable.
    GCP_PROJECT_ID: z.string().min(1),
    /** Vertex AI region for Gemini; "global" routes to any available region. */
    VERTEX_AI_LOCATION: z.string().min(1).default("global"),
    /** Location and key ring created by scripts/gcp-setup.sh. */
    KMS_LOCATION: z.string().min(1).default("us-central1"),
    KMS_KEY_RING: z.string().min(1).default("stellaros"),

    // Stellar (packages/stellar). Selects Horizon, RPC, passphrase and the USDC issuer.
    STELLAR_NETWORK: StellarNetworkSchema.default("testnet"),
    /** How often the payment watcher polls Horizon, in ms; 0 turns it off. */
    PAYMENT_WATCHER_INTERVAL_MS: z.coerce.number().int().min(0).default(5_000),
    /**
     * Testnet only (ADR 0008). Base64 of 32 random bytes that wraps wallet data keys
     * instead of Cloud KMS. Unset means wallets use Cloud KMS.
     */
    WALLET_MASTER_KEY: z
      .base64()
      .refine((value) => Buffer.from(value, "base64").length === 32, {
        error: "Expected base64 of exactly 32 bytes",
      })
      .optional(),
  })
  .refine(
    (env) =>
      env.STELLAR_NETWORK !== "mainnet" || env.WALLET_MASTER_KEY === undefined,
    {
      error:
        "WALLET_MASTER_KEY is for testnet only; mainnet wallets must use Cloud KMS",
      path: ["WALLET_MASTER_KEY"],
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== "production" ||
      env.FIREBASE_SERVICE_ACCOUNT_PATH === undefined,
    {
      error:
        "FIREBASE_SERVICE_ACCOUNT_PATH is for local development only; production uses Application Default Credentials",
      path: ["FIREBASE_SERVICE_ACCOUNT_PATH"],
    },
  )
  .refine(
    (env) =>
      env.NODE_ENV !== "production" ||
      (env.FIREBASE_AUTH_EMULATOR_HOST === undefined &&
        env.FIRESTORE_EMULATOR_HOST === undefined &&
        env.FIREBASE_STORAGE_EMULATOR_HOST === undefined),
    {
      error: "Firebase emulator hosts must not be set in production",
      path: ["FIRESTORE_EMULATOR_HOST"],
    },
  );

export type AppConfig = z.infer<typeof envSchema>;

/** Injection token for the validated AppConfig. */
export const APP_CONFIG = Symbol("APP_CONFIG");

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(
      `Invalid environment variables in services/api:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
