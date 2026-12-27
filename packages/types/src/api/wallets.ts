import { z } from "zod";
import { WalletSchema } from "../firestore/wallets.js";
import { apiResource } from "./resource.js";

/** POST /v1/wallets: creates the business's wallet managed by StellarOS. */
export const CreateWalletRequestSchema = z.strictObject({
  label: WalletSchema.shape.label,
});
export type CreateWalletRequest = z.infer<typeof CreateWalletRequestSchema>;

/** A wallet as the API returns it: public data only, never key material. */
export const WalletResourceSchema = apiResource(WalletSchema);
export type WalletResource = z.infer<typeof WalletResourceSchema>;

/** GET /v1/wallets */
export const WalletListSchema = z.object({
  data: z.array(WalletResourceSchema),
});
export type WalletList = z.infer<typeof WalletListSchema>;
