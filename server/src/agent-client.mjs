/**
 * Autonomous x402 Client Agent Demo for BellVault (Stellar Protocol 30)
 *
 * Demonstrates a real AI agent workflow:
 * 1. Requests a paywalled API endpoint (`GET /api/x402/intelligence`)
 * 2. Receives `HTTP 402 Payment Required` with Stellar Testnet settlement instructions
 * 3. Pays autonomously from its caged CAP-0084 muxed sub-account via `BellVault::agent_pay`
 * 4. Retries the HTTP request with `X-Payment-Tx` + `X-Invoice-Id` and receives `HTTP 200 OK`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Address,
  Keypair,
  createRpcServer,
  invokeContract,
  nativeToScVal,
} from './stellar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const BASE_URL = process.env.BELLVAULT_URL || 'http://127.0.0.1:4020';

async function main() {
  const keysPath = path.join(ROOT, 'server', '.testnet-keys.local.json');
  if (!fs.existsSync(keysPath)) {
    throw new Error('Missing server/.testnet-keys.local.json. Run `npm run deploy:testnet` first.');
  }
  const keys = JSON.parse(fs.readFileSync(keysPath, 'utf8'));
  const agentId = Number(process.argv[2] || 101);
  const tier = process.argv[3] || 'standard';
  const agentInfo = keys.agents[String(agentId)];
  if (!agentInfo) throw new Error(`Agent #${agentId} not found in local keys.`);

  console.log(`\n[Agent #${agentId} (${agentInfo.label})] Muxed Vault: ${agentInfo.muxedAddress}`);
  console.log(`[1/3] GET ${BASE_URL}/api/x402/intelligence?tier=${tier}`);

  const initial = await fetch(`${BASE_URL}/api/x402/intelligence?tier=${tier}`);
  const challenge = await initial.json();
  console.log(`      <- HTTP ${initial.status} (${challenge.error})`);
  console.log(`      Invoice : ${challenge.invoiceId}`);
  console.log(`      Price   : ${challenge.amountXlm} XLM -> ${challenge.recipient}`);

  console.log('\n[2/3] Settling invoice on Stellar Testnet via BellVault::agent_pay...');
  const server = createRpcServer();
  const agentKp = Keypair.fromSecret(agentInfo.operatorSecret);
  const payRes = await invokeContract(server, agentKp, keys.contractId, 'agent_pay', [
    nativeToScVal(BigInt(agentId), { type: 'u64' }),
    Address.fromString(challenge.recipient).toScVal(),
    nativeToScVal(BigInt(challenge.amountStroops), { type: 'i128' }),
    nativeToScVal(Buffer.from(challenge.resourceHashHex, 'hex'), { type: 'bytes' }),
  ]);
  console.log(`      Tx Hash : ${payRes.txHash}`);
  console.log(`      Explorer: ${payRes.explorerUrl}`);

  console.log('\n[3/3] Retrying request with on-chain payment proof headers...');
  const unlockedRes = await fetch(`${BASE_URL}/api/x402/intelligence?tier=${tier}`, {
    headers: {
      'X-Invoice-Id': challenge.invoiceId,
      'X-Payment-Tx': payRes.txHash,
    },
  });
  const unlocked = await unlockedRes.json();
  console.log(`      <- HTTP ${unlockedRes.status} OK`);
  console.log(JSON.stringify(unlocked.data, null, 2));
}

main().catch((err) => {
  console.error('\nAgent call failed:', err.message);
  process.exit(1);
});
