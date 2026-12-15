/**
 * BellVault Automated Live Stellar Testnet & x402 Gateway Stress Test Suite
 *
 * Tests concurrency, replay resistance, policy bounds, freeze isolation,
 * tampered FIPS 204 signatures, and recovery withdrawals against the real
 * live Express x402 server + live Stellar Testnet Soroban RPC.
 */

const BASE = process.env.BELLVAULT_URL || 'http://127.0.0.1:4020';

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function postJson(path, body) {
  const t0 = Date.now();
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  return { status: res.status, data, ms: Date.now() - t0 };
}

async function run() {
  console.log('=== BellVault Live Stress & Adversarial Verification ===\n');

  // 1. Concurrent x402 challenge burst (25 parallel requests)
  const tBurst = Date.now();
  const burst = await Promise.all(
    Array.from({ length: 25 }, (_, i) =>
      fetch(`${BASE}/api/x402/intelligence?tier=${i % 2 === 0 ? 'standard' : 'deep'}`).then(
        async (r) => ({ status: r.status, body: await r.json() })
      )
    )
  );
  const uniqueInvoices = new Set(burst.map((b) => b.body.invoiceId));
  assert(
    burst.every((b) => b.status === 402),
    'All 25 concurrent requests must return HTTP 402'
  );
  assert(
    uniqueInvoices.size === 25,
    `All 25 invoices must be unique (got ${uniqueInvoices.size})`
  );
  console.log(
    `[PASS 1/8] 25 concurrent HTTP 402 challenges issued cleanly (${Date.now() - tBurst}ms)`
  );

  // 2. Forged payment proof rejected with HTTP 402
  const sampleChallenge = burst[0].body;
  const forgedRes = await fetch(`${BASE}/api/x402/intelligence`, {
    headers: {
      'X-Invoice-Id': sampleChallenge.invoiceId,
      'X-Payment-Tx': '0'.repeat(64),
    },
  });
  assert(forgedRes.status === 402, `Forged proof must return 402, got ${forgedRes.status}`);
  console.log('[PASS 2/8] Forged/unpaid x402 proof rejected with HTTP 402');

  // 3. Live end-to-end x402 flow (HTTP 402 -> Stellar Testnet settlement -> HTTP 200)
  const x402 = await postJson('/api/demo/x402-flow', { agentId: 101, tier: 'standard' });
  assert(x402.status === 200 && x402.data.ok, 'Live x402 settlement failed');
  assert(x402.data.step3HttpStatus === 200, 'Expected HTTP 200 after settlement');
  console.log(
    `[PASS 3/8] Live x402 HTTP 402 -> Testnet TX -> HTTP 200 (${x402.ms}ms, tx=${x402.data.step2Payment.txHash.slice(0, 12)}...)`
  );

  // 4. Invoice replay attack blocked on Testnet
  const replay = await postJson('/api/demo/attack', {
    agentId: 101,
    vector: 'invoice_replay',
  });
  assert(
    replay.data.blocked && replay.data.contractError?.code === 15,
    `Expected Error(Contract, #15) InvoiceAlreadyPaid, got ${JSON.stringify(replay.data)}`
  );
  console.log(
    `[PASS 4/8] Invoice replay blocked on Testnet: #15 (${replay.ms}ms)`
  );

  // 5. Over-cap drain & rogue recipient blocked on Testnet
  const [overCap, rogue] = await Promise.all([
    postJson('/api/demo/attack', { agentId: 101, vector: 'over_cap' }),
    postJson('/api/demo/attack', { agentId: 101, vector: 'rogue_recipient' }),
  ]);
  assert(
    overCap.data.blocked && overCap.data.contractError?.code === 8,
    `Expected #8 ExceedsPerTxLimit, got ${JSON.stringify(overCap.data)}`
  );
  assert(
    rogue.data.blocked && rogue.data.contractError?.code === 10,
    `Expected #10 RecipientNotAllowed, got ${JSON.stringify(rogue.data)}`
  );
  console.log(
    `[PASS 5/8] Parallel prompt-injection drains blocked on Testnet (#8 & #10)`
  );

  // 6. Invalid policy bounds rejected cleanly (per_tx > window)
  const badPolicy = await postJson('/api/demo/pq-policy', {
    agentId: 102,
    perTxLimitXlm: 99,
    windowLimitXlm: 5,
    active: true,
  });
  assert(badPolicy.status === 400, 'Expected 400 for perTxLimit > windowLimit');
  console.log('[PASS 6/8] Invalid policy bounds (per-tx > window) rejected cleanly');

  // 7. Tampered 1-byte ML-DSA-65 signature rejected by Stellar Testnet host
  const tampered = await postJson('/api/demo/pq-freeze', { frozen: true, tamper: true });
  assert(
    tampered.data.rejectedByHost === true,
    `Expected host rejection on tampered ML-DSA-65 sig: ${JSON.stringify(tampered.data)}`
  );
  console.log(
    `[PASS 7/8] 1-byte tampered 3,309B FIPS 204 ML-DSA-65 sig rejected by Testnet host (${tampered.ms}ms)`
  );

  // 8. Live PQ Freeze -> Blocked x402 -> PQ Withdraw While Frozen -> PQ Unfreeze
  const freeze = await postJson('/api/demo/pq-freeze', { frozen: true, tamper: false });
  assert(freeze.data.ok && freeze.data.frozen === true, 'PQ Freeze failed');

  const blockedFrozen = await postJson('/api/demo/attack', {
    agentId: 101,
    vector: 'while_frozen',
  });
  assert(
    blockedFrozen.data.blocked && blockedFrozen.data.contractError?.code === 3,
    `Expected #3 VaultFrozen, got ${JSON.stringify(blockedFrozen.data)}`
  );

  const withdraw = await postJson('/api/demo/pq-withdraw', { agentId: 103, amountXlm: 5 });
  assert(withdraw.data.ok, `PQ Withdraw while frozen failed: ${JSON.stringify(withdraw.data)}`);

  const unfreeze = await postJson('/api/demo/pq-freeze', { frozen: false, tamper: false });
  assert(unfreeze.data.ok && unfreeze.data.frozen === false, 'PQ Unfreeze failed');
  console.log(
    `[PASS 8/9] Live Testnet PQ Freeze (#3 blocked) -> PQ Recovery Withdraw (5 XLM) -> PQ Unfreeze succeeded`
  );

  // 9. Parallel simultaneous Testnet transactions from the SAME signer (verifies sequence mutex!)
  const [parA, parB] = await Promise.all([
    postJson('/api/demo/x402-flow', { agentId: 101, tier: 'standard' }),
    postJson('/api/demo/x402-flow', { agentId: 101, tier: 'standard' }),
  ]);
  assert(
    parA.status === 200 && parA.data.ok && parB.status === 200 && parB.data.ok,
    `Parallel same-signer Testnet x402 calls collided: A=${parA.status} B=${parB.status}`
  );
  assert(
    parA.data.step2Payment.txHash !== parB.data.step2Payment.txHash,
    'Parallel calls produced duplicate tx hashes'
  );
  console.log(
    `[PASS 9/9] Parallel same-signer Testnet x402 settlements serialized cleanly without tx_bad_seq`
  );

  console.log('\nALL 9 LIVE STRESS & ADVERSARIAL CHECKS PASSED!');
}

run().catch((err) => {
  console.error('\nSTRESS TEST FAILED:', err);
  process.exit(1);
});
