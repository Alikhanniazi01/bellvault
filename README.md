# BellVault

**Post-Quantum Muxed Agent Treasury & x402 Payment Guardrails on Stellar Protocol 30 ("Bell")**

BellVault lets teams deploy autonomous AI agents that pay for APIs and compute over HTTP `402 Payment Required` (**x402**) **without ever risking a treasury drain**—combining Stellar Protocol 30's two flagship capabilities (**CAP-0084 Muxed Contract Addresses** and **CAP-0087 Native Post-Quantum ML-DSA-65 Verification**) into one live, verifiable Soroban vault.

![BellVault Mission Control Console](./docs/bellvault-console.png)

---

## Live Stellar Testnet Deployment (Verified on Protocol 30 "Bell")

| Artifact | Value / Verifiable Link |
| :--- | :--- |
| **Network** | Stellar Testnet (`https://soroban-testnet.stellar.org`, Protocol 30 "Bell") |
| **BellVault Contract ID** | [`CBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCYAC`](https://stellar.expert/explorer/testnet/contract/CBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCYAC) |
| **Token (Testnet XLM SAC)** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| **PQ Governance Key (CAP-0087)** | NIST FIPS 204 **ML-DSA-65** (`1,952`-byte public key, `3,309`-byte signatures, context `BELLVAULT_P30_MLDSA65_V1`) |
| **Agent #101 (`RESEARCH`) Muxed Address** | `WBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCAAAAAAAAAAAMUIJK` |
| **Agent #102 (`DATA_API`) Muxed Address** | `WBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCAAAAAAAAAAAMZZ2K` |
| **Agent #103 (`COMPUTE`) Muxed Address** | `WBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCAAAAAAAAAAAM5JLK` |

### Verified Testnet Transaction Hashes

| Operation | Protocol 30 Feature | Ledger | Explorer Link |
| :--- | :--- | :---: | :--- |
| Vault Init + 1,952B ML-DSA-65 Key | CAP-0087 | `#6267262` | [`65b3fe7f...3795bc5`](https://stellar.expert/explorer/testnet/tx/65b3fe7f8f77a223faca022c90836bde5eba6e7710f5ee099cf82a84a3795bc5) |
| Muxed Deposit: 50 XLM → Agent #101 (`W...`) | CAP-0084 | `#6267264` | [`bdaf9295...9ae06737`](https://stellar.expert/explorer/testnet/tx/bdaf929595d0182976817fb5d099838b027f2cf8bfbb4bc629ce52269ae06737) |
| Muxed Deposit: 35 XLM → Agent #102 (`W...`) | CAP-0084 | `#6267266` | [`8b138522...ded5405e`](https://stellar.expert/explorer/testnet/tx/8b138522cf7304aedc66cf563d4a354a4c2f6a959112dab31cfbc21aded5405e) |
| Muxed Deposit: 60 XLM → Agent #103 (`W...`) | CAP-0084 | `#6267268` | [`efecdb9f...b477a1f`](https://stellar.expert/explorer/testnet/tx/efecdb9f44e76220309fccafb083361b44792afee163aa3e2876f08d3b477a1f) |
| Live x402 Micropayment #1 (1.5 XLM) | x402 + Policy Caps | `#6267269` | [`8943e22a...16e53714`](https://stellar.expert/explorer/testnet/tx/8943e22a56b4da17b6c461eb673b5b29c6305a690dda791f1271830616e53714) |
| Live x402 Micropayment #3 (UI E2E, 1.5 XLM) | x402 + HTTP 402→200 | `#6267298` | [`48fff1f1...de194fc0`](https://stellar.expert/explorer/testnet/tx/48fff1f1e4addd8263d0aadcc4c2887e1592c655e4eb7f5eabc5d240de194fc0) |
| **Post-Quantum Emergency Freeze (nonce 0)** | **CAP-0087 `ml_dsa_65_verify`** | `#6267270` | [`75bd1480...70ad5090`](https://stellar.expert/explorer/testnet/tx/75bd1480be4855c35fe7ba3e0bb9f3d3a2bbc96292e4ab021aa862a970ad5090) |
| **Post-Quantum Vault Unfreeze (nonce 1)** | **CAP-0087 `ml_dsa_65_verify`** | `#6267271` | [`9f9b6391...351b017`](https://stellar.expert/explorer/testnet/tx/9f9b63911137c2df5825de80ba30a53063a503356e2e6bfa26c876d15351b017) |

Full manifest: [`deployed.json`](./deployed.json).

---

## Why BellVault Matters

Autonomous AI agents are moving from chatting to **paying for tools, market data, and compute via x402 (`HTTP 402 Payment Required`)**. Giving an agent a normal hot key creates three fatal problems:
1. **Prompt-Injection Treasury Drains:** One malicious prompt or runaway loop can empty the entire wallet in seconds.
2. **Wallet Sprawl:** Deploying a separate smart contract per agent, department, or workflow fragments liquidity and multiplies deployment overhead.
3. **Long-Term Key Risk:** Institutional treasuries need quantum-resilient root authority for emergency freezes, key rotation, and fund recovery.

**BellVault solves all three natively on Stellar Protocol 30 ("Bell"):**
- **One Contract, Unlimited Virtual Sub-Accounts (CAP-0084):** Depositors send funds to deterministic `W...` Muxed Contract Addresses (`MuxedAddress` with `u64` agent IDs). `BellVault::deposit_muxed` verifies the target contract ID, parses the `u64` mux ID on-chain, pools reserves in one contract, and credits each agent's isolated balance.
- **Hard On-Chain Agent Guardrails:** `BellVault::agent_pay` enforces per-transaction spend caps (`ExceedsPerTxLimit`), rolling ledger-window spend caps (`ExceedsWindowLimit`), merchant recipient allowlists (`RecipientNotAllowed`), global emergency freeze (`VaultFrozen`), per-agent pause (`AgentPaused`), and SHA-256 x402 invoice replay locks (`InvoiceAlreadyPaid`), with checked arithmetic and Checks-Effects-Interactions ordering.
- **Native Post-Quantum Root Authority (CAP-0087):** `pq_set_freeze`, `pq_update_policy`, `pq_withdraw`, and `pq_rotate_key` verify real **3,309-byte NIST FIPS 204 ML-DSA-65** signatures natively via `env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &context)` with contract-bound domain separation and monotonic nonce replay protection. Even if the vault is globally frozen, the post-quantum owner can always recover funds via `pq_withdraw` or rotate the root key via `pq_rotate_key`.

---

## Architecture

```mermaid
flowchart LR
    Owner["Treasury Owner\n(FIPS 204 ML-DSA-65 Key)"]
    Agent["Autonomous AI Agent\n(Caged Hot Key)"]
    Gateway["x402 API Gateway\n(HTTP 402 -> 200 OK)"]
    Vault["BellVault Soroban Contract\nProtocol 30 (C...)"]
    Sub1["CAP-0084 Muxed Sub-Account\nAgent #101 (W...UIJK)"]
    Sub2["CAP-0084 Muxed Sub-Account\nAgent #102 (W...ZZ2K)"]
    PQ["CAP-0087 Host Verifier\nenv.crypto().ml_dsa_65_verify"]

    Owner -- "deposit_muxed(W...)" --> Vault
    Vault --> Sub1
    Vault --> Sub2
    Owner -- "pq_set_freeze / pq_update_policy / pq_withdraw\n3,309B ML-DSA-65 Sig" --> PQ
    PQ --> Vault
    Agent -- "1. GET /api/x402/intelligence" --> Gateway
    Gateway -- "2. HTTP 402 + Invoice Hash" --> Agent
    Agent -- "3. agent_pay(101, merchant, 1.5 XLM, hash)" --> Vault
    Vault -- "4. Enforces Caps + Allowlist + Freeze\nSettles XLM + Stores Receipt" --> Gateway
    Agent -- "5. Retry with X-Payment-Tx" --> Gateway
    Gateway -- "6. Verifies Receipt On-Chain -> 200 OK" --> Agent
```

---

## Stress Testing & Adversarial Verification

BellVault includes both a **9-test Rust/Soroban security suite** and an **8-check live Stellar Testnet stress & adversarial suite** (`npm run stress:test`):

1. **9/9 Soroban Contract Tests (`cargo test --lib`):** Covers CAP-0084 muxed validation (`MissingMuxId`, `InvalidMuxedTarget`), rolling-window exact-ledger reset boundary, invoice replay locks, 30 consecutive burst x402 payments (ring-buffer cap at 25), `per_tx_limit <= window_limit` (`InvalidPolicyBounds`), `pq_rotate_key`, frozen-vault `pq_withdraw`, cross-contract signature replay panic, and 1-byte tampered ML-DSA-65 signature panic.
2. **8/8 Live Stellar Testnet Stress Checks (`npm run stress:test`):**
   - **25 concurrent HTTP 402 challenges** issued cleanly in `139ms` (25/25 unique invoices)
   - **Forged payment proof** rejected with `HTTP 402`
   - **End-to-end live x402 flow** (`HTTP 402` → Stellar Testnet `agent_pay` → `HTTP 200 OK`)
   - **Live invoice replay attack** rejected on Testnet (`Error(Contract, #15)`)
   - **Parallel prompt-injection drain tests** rejected on Testnet (`Error(Contract, #8)` & `#10`)
   - **Invalid policy bounds** rejected cleanly (`per-tx > window`)
   - **1-byte tampered 3,309-byte FIPS 204 ML-DSA-65 signature** rejected by Stellar Testnet validators
   - **Live PQ Freeze (`Error(Contract, #3)`) → PQ Recovery Withdraw (`5 XLM`) → PQ Unfreeze** verified on Testnet.

---

## How to Run

### Option 1: Verify Our Live Stellar Testnet Contract Immediately (Zero Keys Required)

```bash
npm --prefix server install
npm run verify:readonly
```

Reads live state directly from `https://soroban-testnet.stellar.org` for `CBGEUVGNC2HNKNVBQHYPFOGU7TBUZTKK6INF5BOH3MY25B6SSCQBCYAC`.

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
4. In a second terminal, start the Mission Control web UI (`http://localhost:5173`):
   ```bash
   npm run dev:web
   ```
5. (Optional) Run the live Testnet stress & adversarial suite or autonomous CLI agent:
   ```bash
   npm run stress:test
   npm run agent:demo
   ```

---

## License

MIT — see [`LICENSE`](./LICENSE).
