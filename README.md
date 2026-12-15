# BellVault

**Post-Quantum Muxed Agent Treasury & x402 Payment Guardrails on Stellar Protocol 30 ("Bell")**

BellVault lets teams deploy autonomous AI agents that pay for APIs and compute over HTTP `402 Payment Required` (**x402**) **without ever risking a treasury drain**—combining Stellar Protocol 30's two flagship capabilities (**CAP-0084 Muxed Contract Addresses** and **CAP-0087 Native Post-Quantum ML-DSA-65 Verification**) into one live, verifiable Soroban vault.

![BellVault Console](./docs/bellvault-console.png)

---

## Live Stellar Testnet Deployment (Verified on Protocol 30 "Bell")

| Artifact | Value / Verifiable Link |
| :--- | :--- |
| **Network** | Stellar Testnet (`https://soroban-testnet.stellar.org`, Protocol 30 "Bell") |
| **BellVault Contract ID** | [`CC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAVV5`](https://stellar.expert/explorer/testnet/contract/CC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAVV5) |
| **Token (Testnet XLM SAC)** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| **PQ Governance Key (CAP-0087)** | NIST FIPS 204 **ML-DSA-65** (`1,952`-byte public key, `3,309`-byte signatures, context `BELLVAULT_P30_MLDSA65_V1`) |
| **Agent #101 (`RESEARCH`) Muxed Address** | `WC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAAAAAAAAAAAAMUTQ6` |
| **Agent #102 (`DATA_API`) Muxed Address** | `WC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAAAAAAAAAAAAMZCD6` |
| **Agent #103 (`COMPUTE`) Muxed Address** | `WC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAAAAAAAAAAAAM5SS6` |

### Verified Testnet Transaction Hashes

| Operation | Protocol 30 Feature | Ledger | Explorer Link |
| :--- | :--- | :---: | :--- |
| Vault Init + 1,952B ML-DSA-65 Key | CAP-0087 | `#6267440` | [`ba32b60f...e8211b6f1`](https://stellar.expert/explorer/testnet/tx/ba32b60fe54f06d4adcfbd22cce5a047c33562407524787be373d41e8211b6f1) |
| Muxed Deposit: 50 XLM → Agent #101 (`W...`) | CAP-0084 | `#6267442` | [`d2559a76...405563d47`](https://stellar.expert/explorer/testnet/tx/d2559a76beba2e2ce135f436da34bb0fc89031dc669bc29c460e3db405563d47) |
| Muxed Deposit: 35 XLM → Agent #102 (`W...`) | CAP-0084 | `#6267444` | [`ddf33602...6df7b87a26`](https://stellar.expert/explorer/testnet/tx/ddf3360275cbcedb5999a742689f5bf57ce5f64c24c4d5dff4fa8c6df7b87a26) |
| Muxed Deposit: 60 XLM → Agent #103 (`W...`) | CAP-0084 | `#6267446` | [`32affea2...9dce86a9c`](https://stellar.expert/explorer/testnet/tx/32affea26cbb7ef2a44e9fad83fe435638ea5f28292c302526669a39dce86a9c) |
| Live x402 Micropayment #1 (1.5 XLM) | x402 + Policy Caps | `#6267447` | [`96bbabb3...9af232560`](https://stellar.expert/explorer/testnet/tx/96bbabb3f92e8a642341a807403c2425e706946c651b601e277fed99af232560) |
| Live x402 Micropayment (UI E2E, 1.5 XLM) | x402 + HTTP 402→200 | `#6267719` | [`6cdb6993...007c758cf`](https://stellar.expert/explorer/testnet/tx/6cdb69939ea580e41487dce9849c647086154a767a4406e43cce78a007c758cf) |
| **Post-Quantum Emergency Freeze (nonce 0)** | **CAP-0087 `ml_dsa_65_verify`** | `#6267448` | [`6f08755c...928672c0`](https://stellar.expert/explorer/testnet/tx/6f08755c34073a0e35e056f7b5861bc2b54e526e4b4afabeddeacf6f928672c0) |
| **Post-Quantum Vault Unfreeze (nonce 1)** | **CAP-0087 `ml_dsa_65_verify`** | `#6267449` | [`eb7b9f00...6235b8a2`](https://stellar.expert/explorer/testnet/tx/eb7b9f00f1a4c5fbdc9c949f35c78552c9a6823aaf681164a87841506235b8a2) |

Full manifest: [`deployed.json`](./deployed.json).

---

## Security Hardening & Stress Testing

BellVault is built with **zero Rust compiler warnings** (`#[contractevent]`, `soroban-sdk 30.0.0`), temporary-storage **reentrancy guards** (`DataKey::Lock`), **checked arithmetic**, **Checks-Effects-Interactions** ordering, **Soroban storage TTL bumps**, and a **per-signer transaction/nonce serialization mutex** (`withAccountLock`) to prevent `tx_bad_seq` collisions under concurrent bursts:

1. **9/9 Soroban Contract Tests (`cargo test --lib`):** Covers CAP-0084 muxed validation (`MissingMuxId`, `InvalidMuxedTarget`), rolling-window exact-ledger reset boundary, invoice replay locks, 30 consecutive burst x402 payments (ring-buffer cap at 25), `per_tx_limit <= window_limit` (`InvalidPolicyBounds`), `pq_rotate_key`, frozen-vault `pq_withdraw`, cross-contract signature replay panic, and 1-byte tampered ML-DSA-65 signature panic.
2. **9/9 Live Stellar Testnet Stress & Concurrency Checks (`npm run stress:test`):**
   - **25 concurrent HTTP 402 challenges** issued cleanly in `159ms` (25/25 unique invoices)
   - **Forged payment proof** rejected with `HTTP 402`
   - **End-to-end live x402 flow** (`HTTP 402` → Stellar Testnet `agent_pay` → `HTTP 200 OK`)
   - **Live invoice replay attack** rejected on Testnet (`Error(Contract, #15)`)
   - **Parallel prompt-injection drain tests** rejected on Testnet (`Error(Contract, #8)` & `#10`)
   - **Invalid policy bounds** rejected cleanly (`per-tx > window`)
   - **1-byte tampered 3,309-byte FIPS 204 ML-DSA-65 signature** rejected by Stellar Testnet validators
   - **Live PQ Freeze (`Error(Contract, #3)`) → PQ Recovery Withdraw (`5 XLM`) → PQ Unfreeze** verified on Testnet
   - **Parallel same-signer Testnet x402 settlements** serialized cleanly without `tx_bad_seq`.

---

## How to Run

### Option 1: Verify Our Live Stellar Testnet Contract Immediately (Zero Keys Required)

```bash
npm --prefix server install
npm run verify:readonly
```

Reads live state directly from `https://soroban-testnet.stellar.org` for `CC66POYXIJFGBDFENFSK35EXHNSNAVVPI7MG4NT2ITSM43OODSUSAVV5`.

### Option 2: Build & Test the Soroban Protocol 30 Contract Locally

Requires **Rust 1.84+** (`rustup target add wasm32v1-none`) and **Stellar CLI 30.0.1+**:

```bash
stellar contract build
cargo test --lib -- --nocapture
```

### Option 3: Run the Full Interactive App & Stress Test Locally

1. Install dependencies:
   ```bash
   npm --prefix server install
   npm --prefix web install
   ```
2. Deploy your own fresh Testnet instance & generate local demo keys (funded automatically via Friendbot):
   ```bash
   npm run deploy:testnet
   ```
3. Start the x402 Gateway server (`http://127.0.0.1:4020`):
   ```bash
   npm run start:server
   ```
4. In a second terminal, start the BellVault Console (`http://localhost:5173`):
   ```bash
   npm run dev:web
   ```
5. (Optional) Run the 9-check live Testnet stress & concurrency suite or CLI agent:
   ```bash
   npm run stress:test
   npm run agent:demo
   ```

---

## License

MIT — see [`LICENSE`](./LICENSE).
