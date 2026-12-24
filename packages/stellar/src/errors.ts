export type StellarErrorCode =
  | "INVALID_AMOUNT"
  | "INVALID_RESPONSE"
  | "ACCOUNT_NOT_FOUND"
  | "FRIENDBOT_UNAVAILABLE"
  | "FRIENDBOT_FAILED"
  | "SIMULATION_FAILED"
  | "SUBMISSION_FAILED"
  | "TRANSACTION_FAILED"
  | "TRANSACTION_TIMEOUT"
  | "CHALLENGE_INVALID"
  | "CHALLENGE_EXPIRED"
  | "SIGNATURE_INVALID";

/**
 * Every error this package throws. `code` is stable for callers to branch on;
 * `details` carries what the network said (result codes, XDR), never secrets.
 */
export class StellarError extends Error {
  override readonly name = "StellarError";

  constructor(
    readonly code: StellarErrorCode,
    message: string,
    readonly details?: Readonly<Record<string, unknown>>,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}
