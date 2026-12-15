# AGENTS.md — BellVault Judge & Agent Quickstart

BellVault is a **Stellar Protocol 30 ("Bell")** Soroban smart contract, live **x402 HTTP 402 Payment Gateway**, and interactive Mission Control console demonstrating:

1. **CAP-0084 Muxed Contract Addresses (`W...`)** — one vault contract creates unlimited isolated virtual sub-accounts for AI agents via `u64` mux IDs (`deposit_muxed`).
2. **CAP-0087 Native Post-Quantum Signatures (FIPS 204 ML-DSA-65)** — high-privilege treasury governance (`pq_set_freeze`, `pq_update_policy`, `pq_withdraw`) verified on-chain via `env.crypto().ml_dsa_65_verify`.
3. **x402 Agent Payment Guardrails (`agent_pay`)** — per-transaction caps, rolling ledger-window caps, merchant recipient allowlists, global freeze, and SHA-256 invoice replay protection.

## Fast Verification (Zero Keys Needed)

Verify the already-deployed Stellar Testnet contract and live receipts directly against `https://soroban-testnet.stellar.org`:

```bash
npm --prefix server install
npm run verify:readonly
```

Read `deployed.json` at the repo root for the deployed Testnet `contractId`, `W...` muxed addresses, ML-DSA-65 public key, and clickable `stellar.expert` transaction hashes.

## Build & Test the Soroban Contract Locally

Requires Rust 1.84+ (`wasm32v1-none` target) and `stellar-cli` v30.0.1+:

```bash
stellar contract build
cargo test -- --nocapture
```

The test suite (`contracts/bellvault/src/test.rs`) generates real NIST FIPS 204 ML-DSA-65 keys/signatures using the `fips204` crate and tests:
- CAP-0084 muxed contract deposits (`MuxedAddress::new(contract_id, agent_id)`)
- End-to-end x402 payment settlement and receipt lookup
- Adversarial prompt-injection defenses (`ExceedsPerTxLimit`, `RecipientNotAllowed`, `ExceedsWindowLimit`, `InvoiceAlreadyPaid`, rolling window reset)
- CAP-0087 ML-DSA-65 freeze, nonce replay protection, policy update, unfreeze, and panic on a 1-byte tampered 3,309-byte signature

## Run the Live Full-Stack Demo (x402 Server + Web UI)

1. Deploy fresh Testnet accounts & contract (or use your local `.testnet-keys.local.json`):
   ```bash
   npm run deploy:testnet
   ```
2. Start the x402 Gateway & Testnet Orchestrator on `http://127.0.0.1:4020`:
   ```bash
   npm run start:server
   ```
3. Start the Mission Control UI on `http://localhost:5173`:
   ```bash
   npm --prefix web install
   npm run dev:web
   ```

## Test the Raw HTTP 402 Endpoint Directly

```bash
curl -i http://127.0.0.1:4020/api/x402/intelligence?tier=standard
```

Returns `HTTP/1.1 402 Payment Required` with `X-Payment-Protocol: x402-stellar-protocol30`, `X-Invoice-Id`, and Stellar Testnet settlement instructions.
