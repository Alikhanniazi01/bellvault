# DoraHacks Submission Copy — Stellar Hacks: Full Orbit

Use this ready-to-paste package to submit **BellVault** to **Stellar Hacks: Full Orbit** (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit`) before **December 29, 2026 (20:00 UTC / Dec 30, 01:00 AM PKT)**.

---

## 1. BUIDL Name
`BellVault`

## 2. Short Tagline (One-Liner)
`Post-Quantum (CAP-0087 ML-DSA-65) Muxed Agent Treasury (CAP-0084) & x402 Payment Guardrails on Stellar Protocol 30`

## 3. Problem & Solution Description (Copy/Paste into DoraHacks BUIDL Description)

### The Problem
Autonomous AI agents are rapidly adopting **x402 (`HTTP 402 Payment Required`)** to pay for APIs, data feeds, and compute programmatically. Giving an AI agent a raw wallet key creates three immediate production failures:
1. **Prompt-injection & runaway drains:** One manipulated prompt or retry loop can empty an entire treasury in seconds.
2. **Contract sprawl:** Deploying a separate smart wallet contract for every agent or department fragments liquidity and adds operational overhead.
3. **Quantum-vulnerable root keys:** Long-lived institutional treasuries need post-quantum emergency control.

### What BellVault Builds on Stellar Protocol 30 ("Bell")
BellVault combines Stellar Protocol 30's two headline upgrades with real x402 payment rails into a live, end-to-end deployed system on Stellar Testnet:

1. **CAP-0084 Muxed Contract Sub-Accounts (`W...` Strkeys):** One single `BellVault` Soroban contract (`soroban-sdk 30.0.0`) hosts unlimited isolated virtual agent budgets mapped by `u64` mux IDs. Depositors fund agents via their canonical `W...` muxed contract addresses (`deposit_muxed`), keeping liquidity pooled in one contract with isolated per-agent accounting.
2. **On-Chain Policy Guardrails for x402 Agents (`agent_pay`):** Every agent hot key is mathematically caged on-chain by per-transaction spend caps (`ExceedsPerTxLimit`), rolling ledger-window spend caps (`ExceedsWindowLimit`), merchant recipient allowlists (`RecipientNotAllowed`), global emergency freeze (`VaultFrozen`), and SHA-256 invoice replay protection (`InvoiceAlreadyPaid`).
3. **CAP-0087 Native Post-Quantum Governance (NIST FIPS 204 ML-DSA-65):** Emergency vault freezes (`pq_set_freeze`), policy updates (`pq_update_policy`), and frozen-vault fund recovery (`pq_withdraw`) require a real **3,309-byte ML-DSA-65 signature** verified natively by Stellar Protocol 30 validators via `env.crypto().ml_dsa_65_verify(&pk, &msg, &sig, &context)` with contract-bound domain separation and monotonic nonce replay protection.
4. **Live End-to-End x402 Gateway + Interactive Mission Console:** Includes a genuine Express HTTP `402 Payment Required` API (`/api/x402/intelligence`), an autonomous CLI agent (`npm run agent:demo`), and a React/TypeScript Mission Control Console that executes live Stellar Testnet x402 settlements, simulates prompt-injection drain attacks (showing real Soroban `Error(Contract, #8)` reverts), and tests both valid and 1-byte tampered ML-DSA-65 signatures live against Testnet.

### Live Stellar Testnet Verification
- **Contract ID:** `CDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKJ7EK`
- **Contract Explorer:** https://stellar.expert/explorer/testnet/contract/CDXBDPJDVE3A4ZG4WA6YA5JLCJFH3222M7OOURKRWBRF47VHHSSKJ7EK
- **CAP-0084 Muxed Deposit TX (`W...` Agent #101, 50 XLM):** https://stellar.expert/explorer/testnet/tx/b5047704d41193c3e70ef3d063906ad018868e1f5f5b75d083187e88bceda0ca
- **Live x402 Settlement TX #1 (1.5 XLM):** https://stellar.expert/explorer/testnet/tx/845ba8d99cf9a2e39c3b14db701fc074b4c0e632e2c07bc6c987f6de5501b669
- **Live x402 Settlement TX #2 (UI End-to-End, 1.5 XLM):** https://stellar.expert/explorer/testnet/tx/2219f3d7c1bdf1a8cf4337523603c051ad259859ff86d0f9dc50c7605741d1fe
- **CAP-0087 ML-DSA-65 Post-Quantum Freeze TX (3,309B FIPS 204 sig verified on-chain):** https://stellar.expert/explorer/testnet/tx/6ef229b3bd6017b788e9926607206b885543d34dbaf75aa4a5a47aa97bf6da1c
- **CAP-0087 ML-DSA-65 Post-Quantum Unfreeze TX:** https://stellar.expert/explorer/testnet/tx/56996cb4cc7fd9c225a029596940125d4a37a0190721d0cd35ca1d04bba5ff0a

### Judge Quick Verification (Zero Keys Needed)
```bash
npm --prefix server install
npm run verify:readonly
```
And for contract unit + FIPS 204 security tests (`5/5` passing):
```bash
stellar contract build
cargo test --lib -- --nocapture
```

## 4. Tech Stack Tags
`Stellar`, `Soroban`, `Protocol 30`, `Rust`, `Post-Quantum`, `ML-DSA`, `CAP-0087`, `CAP-0084`, `x402`, `AI Agents`, `TypeScript`, `React`

---

## 5. Step-by-Step Submission Checklist for You (Takes ~5 Minutes)

1. **Create a public GitHub repo** named `bellvault` at https://github.com/new (empty, do NOT add README/LICENSE since they are already committed locally).
2. **Push the local repo** from PowerShell:
   ```powershell
   cd C:\Users\arsla\.gemini\antigravity\scratch\bellvault
   git remote add origin https://github.com/<YOUR-GITHUB-USERNAME>/bellvault.git
   git push -u origin main
   ```
   *(Verified: `server/.testnet-keys.local.json` is gitignored so zero private keys are pushed.)*
3. **Create a free DoraHacks account** at https://dorahacks.io and register for **Stellar Hacks: Full Orbit** (`https://dorahacks.io/hackathon/stellar-hacks-full-orbit`).
4. **Click "Submit BUIDL"** and paste:
   - Your public GitHub URL (`https://github.com/<YOUR-GITHUB-USERNAME>/bellvault`)
   - The BUIDL Name, Tagline, and Description from Sections 1–3 above
   - Optional: Upload `docs/bellvault-console.png` (captured live UI screenshot) as the BUIDL cover image!
5. **If we place in the Top 10 (\$400–\$3,000 in XLM):**
   - Complete Didit ID verification + IRS Form W-8BEN (non-U.S. individual) within 14 days
   - Provide your Stellar XLM wallet address (e.g., Freighter / Lobstr / Binance XLM deposit address + memo) to receive the XLM payout.
