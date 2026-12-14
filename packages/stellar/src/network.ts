import { Horizon, Networks, rpc } from "@stellar/stellar-sdk";
import { z } from "zod";

export const StellarNetworkSchema = z.enum(["testnet", "mainnet"]);
export type StellarNetwork = z.infer<typeof StellarNetworkSchema>;

export interface NetworkConfig {
  network: StellarNetwork;
  horizonUrl: string;
  sorobanRpcUrl: string;
  networkPassphrase: string;
  /** Only testnet has a Friendbot faucet. */
  friendbotUrl: string | null;
}

/**
 * Free public endpoints with no SLA. The Stellar Development Foundation runs every
 * one except the mainnet RPC, because SDF runs no public mainnet RPC. Production
 * should override sorobanRpcUrl (and ideally horizonUrl) with a paid provider:
 *   { ...getNetworkConfig("mainnet"), sorobanRpcUrl: "https://..." }
 * https://developers.stellar.org/docs/data/apis/rpc/providers
 */
export const NETWORKS: Readonly<Record<StellarNetwork, NetworkConfig>> = {
  testnet: {
    network: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    sorobanRpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
    friendbotUrl: "https://friendbot.stellar.org",
  },
  mainnet: {
    network: "mainnet",
    horizonUrl: "https://horizon.stellar.org",
    sorobanRpcUrl: "https://mainnet.sorobanrpc.com",
    networkPassphrase: Networks.PUBLIC,
    friendbotUrl: null,
  },
};

/**
 * Network config for an env value such as STELLAR_NETWORK. Pass the app's validated
 * env value (this package never reads process.env). Missing means testnet; anything
 * else that is not "testnet" or "mainnet" throws.
 */
export function getNetworkConfig(network?: string): NetworkConfig {
  return NETWORKS[StellarNetworkSchema.default("testnet").parse(network)];
}

export function createHorizonServer(config: NetworkConfig): Horizon.Server {
  return new Horizon.Server(config.horizonUrl);
}

export function createRpcServer(config: NetworkConfig): rpc.Server {
  return new rpc.Server(config.sorobanRpcUrl);
}
