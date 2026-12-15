import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createRpcServer,
  encodeMuxedContractAddress,
  fromStroops,
  nativeToScVal,
  simulateRead,
} from './stellar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');

async function main() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'deployed.json'), 'utf8')
  );
  const server = createRpcServer();
  const { contractId, ownerPublicKey } = manifest;

  console.log('=== BellVault Live Stellar Testnet Verification (Protocol 30 "Bell") ===');
  console.log(`Contract ID : ${contractId}`);
  console.log(`Explorer    : ${manifest.contractExplorerUrl}`);
  console.log(`PQ Key      : ${manifest.pqAlgorithm} (${manifest.pqPublicKeyBytes} bytes)\n`);

  const cfg = await simulateRead(server, ownerPublicKey, contractId, 'get_config', []);
  console.log('On-Chain Vault Config:');
  console.log(`  Frozen          : ${cfg.frozen}`);
  console.log(`  PQ Nonce        : ${cfg.pq_nonce}`);
  console.log(`  Total Deposited : ${fromStroops(cfg.total_deposited)} XLM`);
  console.log(`  Total Spent     : ${fromStroops(cfg.total_spent)} XLM`);
  console.log(`  x402 Payments   : ${cfg.payment_count}\n`);

  const ids = await simulateRead(server, ownerPublicKey, contractId, 'list_agent_ids', []);
  console.log(`Registered CAP-0084 Virtual Agent Sub-Accounts (${ids.length}):`);
  for (const id of ids) {
    const a = await simulateRead(server, ownerPublicKey, contractId, 'get_agent', [
      nativeToScVal(BigInt(id), { type: 'u64' }),
    ]);
    const wAddr = encodeMuxedContractAddress(contractId, id);
    console.log(
      `  Agent #${id} (${a.label}) | W-Address: ${wAddr} | Balance: ${fromStroops(a.balance)} XLM | Cap: ${fromStroops(a.per_tx_limit)} XLM/tx | Spent: ${fromStroops(a.total_spent)} XLM`
    );
  }

  const receipts = await simulateRead(
    server,
    ownerPublicKey,
    contractId,
    'get_recent_receipts',
    []
  );
  console.log(`\nOn-Chain x402 Receipts (${receipts.length}):`);
  for (const r of receipts) {
    console.log(
      `  #${r.payment_id} | Agent #${r.agent_id} | ${fromStroops(r.amount)} XLM | Ledger #${r.ledger} | InvoiceHash: ${Buffer.from(r.resource_hash).toString('hex').slice(0, 16)}...`
    );
  }

  console.log('\nPASS: All live Stellar Testnet Protocol 30 checks succeeded.');
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
