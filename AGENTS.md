# AGENTS.md — BellVault Judge & Agent Quickstart

BellVault is a **Stellar Protocol 30 ("Bell")** Soroban smart contract, live **x402 HTTP 402 Payment Gateway**, and interactive Security Console demonstrating:

1. **CAP-0084 Muxed Contract Addresses (`W...`)** — one vault contract creates unlimited isolated virtual sub-accounts for AI agents via `u64` mux IDs (`deposit_muxed`).
2. **CAP-0087 Native Post-Quantum Signatures (FIPS 204 ML-DSA-65)** — high-privilege treasury governance (`pq_set_freeze`, `pq_update_policy`, `pq_withdraw`, `pq_rotate_key`) verified on-chain via `env.crypto().ml_dsa_65_verify`.
3. **x402 Agent Payment Guardrails (`agent_pay`)** — per-transaction caps, rolling ledger-window caps, merchant recipient allowlists, global freeze, per-agent pause, and SHA-256 invoice replay protection.

## Fast Verification (Zero Keys Needed)

Verify the already-deployed Stellar Testnet contract and live receipts directly against `https://soroban-testnet.stellar.org`:

```bash
npm --prefix server install
npm run verify:readonly
```

Read `deployed.json` at the repo root for the deployed Testnet `contractId` (`CC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAVV5`), `W...` muxed addresses, ML-DSA-65 public key, and clickable `stellar.expert` transaction hashes.

## Build & Test the Soroban Contract Locally

Requires Rust 1.84+ (`wasm32v1-none` target) and `stellar-cli` v30.0.1+:

```bash
stellar contract build
cargo test --lib -- --nocapture
```

The test suite (`contracts/bellvault/src/test.rs`, 9/9 passing) generates real NIST FIPS 204 ML-DSA-65 keys/signatures using the `fips204` crate and tests:
- CAP-0084 muxed contract deposits (`MuxedAddress::new(contract_id, agent_id)`) and missing-ID / cross-contract rejections
- End-to-end x402 payment settlement, 30-tx burst ring buffer, and rolling-window exact-ledger reset
- Adversarial prompt-injection defenses (`ExceedsPerTxLimit`, `RecipientNotAllowed`, `ExceedsWindowLimit`, `InvoiceAlreadyPaid`, `InvalidPolicyBounds`)
- CAP-0087 ML-DSA-65 freeze, nonce replay protection, policy update, frozen-vault withdrawal (`pq_withdraw`), key rotation (`pq_rotate_key`), cross-contract replay panic, and 1-byte tampered 3,309-byte signature panic

## Run the Live Full-Stack Demo & Stress Suite

1. Deploy fresh Testnet accounts & contract (or use your local `.testnet-keys.local.json`):
   ```bash
   npm run deploy:testnet
   ```
2. Start the x402 Gateway & Testnet Orchestrator on `http://127.0.0.1:4020`:
   ```bash
   npm run start:server
   ```
3. Start the Security Console UI on `http://localhost:5173`:
   ```bash
   npm --prefix web install
   npm run dev:web
   ```
4. Run the 8-check live Testnet stress & adversarial verification suite:
   ```bash
   npm run stress:test
   ```

## Test the Raw HTTP 402 Endpoint Directly

```bash
curl -i http://127.0.0.1:4020/api/x402/intelligence?tier=standard
```

Returns `HTTP/1.1 402 Payment Required` with `X-Payment-Protocol: x402-stellar-protocol30`, `X-Invoice-Id`, and Stellar Testnet settlement instructions.
