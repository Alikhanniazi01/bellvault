# BellVault

**Post-Quantum Muxed Agent Treasury & x402 Payment Guardrails on Stellar Protocol 30 ("Bell")**

BellVault lets teams deploy autonomous AI agents that pay for APIs and compute over HTTP `402 Payment Required` (**x402**) **without ever risking a treasury drain**—combining Stellar Protocol 30's two flagship capabilities (**CAP-0084 Muxed Contract Addresses** and **CAP-0087 Native Post-Quantum ML-DSA-65 Verification**) into one live, verifiable Soroban vault.

---

## Live Stellar Testnet Deployment (Verified on Protocol 30 "Bell")

| Artifact | Value / Verifiable Link |
| :--- | :--- |
| **Network** | Stellar Testnet (`https://soroban-testnet.stellar.org`, Protocol 30 "Bell") |
| **BellVault Contract ID** | [`CDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKJ7EK`](https://stellar.expert/explorer/testnet/contract/CDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKJ7EK) |
| **Token (Testnet XLM SAC)** | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| **PQ Governance Key (CAP-0087)** | NIST FIPS 204 **ML-DSA-65** (`1,952`-byte public key, `3,309`-byte signatures, context `BELLVAULT_P30_MLDSA65_V1`) |
| **Agent #101 (`RESEARCH`) Muxed Address** | `WDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKIAAAAAAAAAAAMWRLQ` |
| **Agent #102 (`DATA_API`) Muxed Address** | `WDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKIAAAAAAAAAAAM3AYQ` |
| **Agent #103 (`COMPUTE`) Muxed Address** | `WDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKIAAAAAAAAAAAM7QJQ` |

### Verified Testnet Transaction Hashes

| Operation | Protocol 30 Feature | Ledger | Explorer Link |
| :--- | :--- | :---: | :--- |
| Vault Init + 1,952B ML-DSA-65 Key | CAP-0087 | `#6266636` | [`3b696c22...8729161a`](https://stellar.expert/explorer/testnet/tx/3b696c221b6759f176722860aee42a0ddb2b641b3aff42203f6141718729161a) |
| Muxed Deposit: 50 XLM → Agent #101 (`W...`) | CAP-0084 | `#6266638` | [`b5047704...bceda0ca`](https://stellar.expert/explorer/testnet/tx/b5047704d41193c3e70ef3d063906ad018868e1f5f5b75d083187e88bceda0ca) |
| Muxed Deposit: 35 XLM → Agent #102 (`W...`) | CAP-0084 | `#6266640` | [`a382929d...d82bb1a1`](https://stellar.expert/explorer/testnet/tx/a382929d2dbe8f9a31ad6dae0c864f8e724c2ac1c77007130b0c10c5d82bb1a1) |
| Muxed Deposit: 60 XLM → Agent #103 (`W...`) | CAP-0084 | `#6266642` | [`a045fca3...d2427220`](https://stellar.expert/explorer/testnet/tx/a045fca36cc40cb50d3324c80b34f4814ff33a9b20c41a5b00c182aad2427220) |
| Live x402 Micropayment #1 (1.5 XLM) | x402 + Policy Caps | `#6266643` | [`845ba8d9...5501b669`](https://stellar.expert/explorer/testnet/tx/845ba8d99cf9a2e39c3b14db701fc074b4c0e632e2c07bc6c987f6de5501b669) |
| Live x402 Micropayment #2 (UI E2E, 1.5 XLM) | x402 + HTTP 402→200 | `#6266666` | [`2219f3d7...5741d1fe`](https://stellar.expert/explorer/testnet/tx/2219f3d7c1bdf1a8cf4337523603c051ad259859ff86d0f9dc50c7605741d1fe) |
| **Post-Quantum Emergency Freeze (nonce 0)** | **CAP-0087 `ml_dsa_65_verify`** | `#6266644` | [`6ef229b3...97bf6da1c`](https://stellar.expert/explorer/testnet/tx/6ef229b3bd6017b788e9926607206b885543d34dbaf75aa4a5a47aa97bf6da1c) |
| **Post-Quantum Vault Unfreeze (nonce 1)** | **CAP-0087 `ml_dsa_65_verify`** | `#6266645` | [`56996cb4...bba5ff0a`](https://stellar.expert/explorer/testnet/tx/56996cb4cc7fd9c225a029596940125d4a37a0190721d0cd35ca1d04bba5ff0a) |

Full manifest: [`deployed.json`](./deployed.json).

---

## Why BellVault Matters

Autonomous AI agents are moving from chatting to **paying for tools, market data, and compute via x402 (`HTTP 402 Payment Required`)**. Giving an agent a normal hot key creates three fatal problems:
1. **Prompt-Injection Treasury Drains:** One malicious prompt or runaway loop can empty the entire wallet in seconds.
2. **Wallet Sprawl:** Deploying a separate smart contract per agent, department, or workflow fragments liquidity and multiplies deployment overhead.
3. **Long-Term Key Risk:** Institutional treasuries need quantum-resilient root authority for emergency freezes and fund recovery.

**BellVault solves all three natively on Stellar Protocol 30 ("Bell"):**
- **One Contract, Unlimited Virtual Sub-Accounts (CAP-0084):** Depositors send funds to deterministic `W...` Muxed Contract Addresses (`MuxedAddress` with `u64` agent IDs). `BellVault::deposit_muxed` verifies the target contract ID, parses the `u64` mux ID on-chain, pools reserves in one contract, and credits each agent's isolated balance.
- **Hard On-Chain Agent Guardrails:** `BellVault::agent_pay` enforces per-transaction spend caps (`ExceedsPerTxLimit`), rolling ledger-window spend caps (`ExceedsWindowLimit`), merchant recipient allowlists (`RecipientNotAllowed`), global emergency freeze (`VaultFrozen`), per-agent pause (`AgentPaused`), and SHA-256 x402 invoice replay locks (`InvoiceAlreadyPaid`).
- **Native Post-Quantum Root Authority (CAP-0087):** `pq_set_freeze`, `pq_update_policy`, and `pq_withdraw` verify real **3,309-byte NIST FIPS 204 ML-DSA-65** signatures natively via `env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &context)` with contract-bound domain separation and monotonic nonce replay protection. Even if the vault is globally frozen, the post-quantum owner can always recover funds via `pq_withdraw`.

---

## Architecture

```mermaid
flowchart LR
    Owner["Treasury Owner\n(FIPS 204 ML-DSA-65 Key)"]
    Agent["Autonomous AI Agent\n(Caged Hot Key)"]
    Gateway["x402 API Gateway\n(HTTP 402 -> 200 OK)"]
    Vault["BellVault Soroban Contract\nProtocol 30 (C...)"]
    Sub1["CAP-0084 Muxed Sub-Account\nAgent #101 (W...WRLQ)"]
    Sub2["CAP-0084 Muxed Sub-Account\nAgent #102 (W...3AYQ)"]
    PQ["CAP-0087 Host Verifier\nenv.crypto().ml_dsa_65_verify"]

    Owner -- "deposit_muxed(W...)" --> Vault
    Vault --> Sub1
    Vault --> Sub2
    Owner -- "pq_set_freeze / pq_update_policy\n3,309B ML-DSA-65 Sig" --> PQ
    PQ --> Vault
    Agent -- "1. GET /api/x402/intelligence" --> Gateway
    Gateway -- "2. HTTP 402 + Invoice Hash" --> Agent
    Agent -- "3. agent_pay(101, merchant, 1.5 XLM, hash)" --> Vault
    Vault -- "4. Enforces Caps + Allowlist + Freeze\nSettles XLM + Stores Receipt" --> Gateway
    Agent -- "5. Retry with X-Payment-Tx" --> Gateway
    Gateway -- "6. Verifies Receipt On-Chain -> 200 OK" --> Agent
```

---

## Repository Structure

```text
bellvault/
├── contracts/bellvault/
│   ├── Cargo.toml                  # soroban-sdk 30.0.0 + fips204 0.5.1 tests
│   └── src/
│       ├── lib.rs                  # CAP-0084 deposit_muxed, x402 agent_pay, CAP-0087 ML-DSA-65 governance
│       ├── types.rs                # VaultConfig, AgentPolicy, PaymentReceipt, VaultError
│       └── test.rs                 # 5 unit & adversarial FIPS 204 security tests
├── server/
│   ├── package.json                # @stellar/stellar-sdk 17.5.0 + @noble/post-quantum 0.8.0
│   └── src/
│       ├── stellar.mjs             # Protocol 30 W... muxed encoding, ML-DSA-65 signing, Soroban RPC helpers
│       ├── deploy-and-verify.mjs   # Full automated Stellar Testnet deployment & proof generator
│       ├── verify-readonly.mjs     # Zero-key live Testnet verifier for judges
│       ├── x402-server.mjs         # Real HTTP 402 API gateway + live Mission Control backend
│       └── agent-client.mjs        # CLI autonomous x402 agent demo
├── web/                            # React 19 + TypeScript + Vite + Tailwind Mission Control Console
├── deployed.json                   # Public Testnet Contract ID, W... addresses, and verified TX hashes
├── AGENTS.md                       # Judge & agent quickstart guide
└── README.md
```

---

## How to Run

### Option 1: Verify Our Live Stellar Testnet Contract Immediately (Zero Keys Required)

```bash
npm --prefix server install
npm run verify:readonly
```

This connects directly to `https://soroban-testnet.stellar.org`, reads the live state of `CDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKJ7EK`, prints all 3 CAP-0084 `W...` virtual agent balances, and lists verified on-chain x402 payment receipts.

### Option 2: Build & Test the Soroban Protocol 30 Contract Locally

Requires **Rust 1.84+** (`rustup target add wasm32v1-none`) and **Stellar CLI 30.0.1+**:

```bash
stellar contract build
cargo test --lib -- --nocapture
```

Expected output: `5 passed; 0 failed` (covering CAP-0084 muxed deposits, x402 payment settlement, prompt-injection rejections, CAP-0087 ML-DSA-65 freeze/policy/withdraw, and host panic on a 1-byte tampered 3,309-byte ML-DSA-65 signature).

### Option 3: Run the Full Interactive App Locally (x402 Gateway + Web Console)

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
5. (Optional) Run the standalone CLI autonomous agent against the local x402 endpoint:
   ```bash
   npm run agent:demo
   ```

---

## License

MIT — see [`LICENSE`](./LICENSE).
