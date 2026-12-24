import { z } from "zod";
import { StellarPublicKeySchema } from "../firestore/common.js";
import { WalletSchema } from "../firestore/wallets.js";
import { apiResource } from "./resource.js";

const LabelSchema = WalletSchema.shape.label;

/** POST /v1/wallets: a managed (custodial) wallet. */
export const CreateWalletRequestSchema = z.strictObject({
  label: LabelSchema.default("Main USDC wallet"),
});
export type CreateWalletRequest = z.input<typeof CreateWalletRequestSchema>;

/** POST /v1/wallets/connect/challenge: step 1 of connecting a wallet such as Freighter. */
export const ConnectChallengeRequestSchema = z.strictObject({
  publicKey: StellarPublicKeySchema,
});
export type ConnectChallengeRequest = z.infer<
  typeof ConnectChallengeRequestSchema
>;

export const ConnectChallengeResponseSchema = z.object({
  /** Unsigned transaction XDR. It can never be submitted (sequence 0). */
  challengeXdr: z.string().min(1),
  /** Sign with this passphrase, so the wallet signs for the right network. */
  networkPassphrase: z.string().min(1),
  expiresAt: z.iso.datetime(),
});
export type ConnectChallengeResponse = z.infer<
  typeof ConnectChallengeResponseSchema
>;

/** POST /v1/wallets/connect: step 2, the challenge signed by the wallet. */
export const ConnectWalletRequestSchema = z.strictObject({
  signedChallengeXdr: z.string().min(1).max(4096),
  label: LabelSchema.default("Freighter wallet"),
});
export type ConnectWalletRequest = z.input<typeof ConnectWalletRequestSchema>;

/** A wallet as the API returns it: public data only, never key material. */
export const WalletResourceSchema = apiResource(WalletSchema);
export type WalletResource = z.infer<typeof WalletResourceSchema>;

export const WalletListSchema = z.object({
  data: z.array(WalletResourceSchema),
});
export type WalletList = z.infer<typeof WalletListSchema>;
