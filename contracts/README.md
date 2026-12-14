# contracts

Soroban smart contracts written in Rust, organised as a Cargo workspace (one crate
per contract). This folder is not part of the pnpm workspace.

| Crate                       | What it does                                            |
| --------------------------- | ------------------------------------------------------- |
| [hello-world](hello-world/) | `hello(to)` returns `["Hello", to]`. A toolchain check. |

## Prerequisites

- Rust (stable) with the Wasm target: `rustup target add wasm32v1-none`
- `stellar-cli` 30.0.x (`soroban-sdk` 30 refuses to build with an older CLI):
  `cargo install --locked stellar-cli@30.0.1`, or a prebuilt binary from
  [stellar/stellar-cli releases](https://github.com/stellar/stellar-cli/releases).
  Check with `stellar --version`.

Run every command below from `contracts/`.

## Build

```sh
stellar contract build
```

This writes one optimized Wasm per crate to
`target/wasm32v1-none/release/<crate>.wasm` (e.g. `hello_world.wasm`).

## Test

```sh
cargo test
```

Tests run natively against the Soroban test environment (`soroban-sdk`'s
`testutils`), with no network. Each test writes a ledger snapshot to
`<crate>/test_snapshots/`. Commit them: a diff shows an unintended change in
contract state or events.

## Deploy to testnet

```sh
# 1. A testnet identity, funded by Friendbot. The secret key stays in the CLI's
#    local config (~/.config/stellar); never commit it or use it on mainnet.
stellar keys generate alice --network testnet --fund

# 2. Upload and deploy the Wasm. The alias saves the contract id locally.
stellar contract deploy \
  --wasm target/wasm32v1-none/release/hello_world.wasm \
  --source-account alice \
  --network testnet \
  --alias hello_world

# 3. Call it. Read-only calls are simulated, not submitted; add --send=yes to submit.
stellar contract invoke --id hello_world --source-account alice --network testnet \
  -- hello --to StellarOS
# ["Hello","StellarOS"]
```

`deploy` prints the contract id (`C...`) and a Stellar Lab link. `testnet` is a
built-in network in the CLI (`stellar network ls`); it matches the testnet entry
in `@stellaros/stellar` (`packages/stellar/src/network.ts`).

Mainnet deployment is not set up yet. When it is, the deploy key will come from
Cloud KMS rather than a local identity (see AGENTS.md, Secrets).
