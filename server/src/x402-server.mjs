import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import {
  Address,
  Keypair,
  PQ_CONTEXT_STR,
  buildFreezeMessage,
  buildPolicyMessage,
  createRpcServer,
  encodeMuxedContractAddress,
  fromStroops,
  invokeContract,
  muxedAddressToScVal,
  nativeToScVal,
  serializeBigInts,
  sha256Bytes,
  signMlDsa65,
  simulateRead,
  toStroops,
} from './stellar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..');
const PORT = Number(process.env.PORT || 4020);

function loadManifest() {
  const manifestPath = path.join(ROOT, 'deployed.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('deployed.json not found. Run `npm run verify:testnet` first.');
  }
  return JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
}

function loadLocalKeys() {
  const keysPath = path.join(ROOT, 'server', '.testnet-keys.local.json');
  if (!fs.existsSync(keysPath)) return null;
  return JSON.parse(fs.readFileSync(keysPath, 'utf8'));
}

const app = express();
app.use(cors());
app.use(express.json());

const server = createRpcServer();
const pendingInvoices = new Map();
const liveEventLog = [];

function pushLog(entry) {
  liveEventLog.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (liveEventLog.length > 40) liveEventLog.length = 40;
}

const INTEL_TIERS = {
  standard: {
    priceXlm: 1.5,
    title: 'Stellar Protocol 30 Liquidity & Validator Telemetry',
    payload: {
      protocol: 'Stellar Protocol 30 ("Bell")',
      ledgerCloseTargetMs: 2500,
      activeCaps: ['CAP-0084 Muxed Contracts (W...)', 'CAP-0087 Native ML-DSA (FIPS 204)', 'CAP-0088 Fast Ledger Close'],
      sdexSpreadBps: { 'XLM/USDC': 4.2, 'EURC/USDC': 3.1, 'AQUA/XLM': 11.8 },
      recommendedRoute: 'Direct Soroban SAC -> Merchant Settlement',
    },
  },
  deep: {
    priceXlm: 3.5,
    title: 'Post-Quantum Institutional Custody & x402 Routing Feed',
    payload: {
      securitySuite: 'NIST FIPS 204 ML-DSA-65 (1952B pk / 3309B sig)',
      muxedVaultEfficiency: '1 contract deployment -> up to 2^64 isolated agent sub-accounts',
      riskSignals: [
        { target: 'Agent #101', status: 'NOMINAL', policyEnforcement: 'ON-CHAIN_SOROBAN' },
        { target: 'x402 Settlement', status: 'VERIFIED', replayProtection: 'SHA256_INVOICE_LOCK' },
      ],
    },
  },
};

/**
 * Live on-chain state reader directly from Stellar Testnet Soroban RPC.
 */
app.get('/api/state', async (_req, res) => {
  try {
    const manifest = loadManifest();
    const keys = loadLocalKeys();
    const contractId = manifest.contractId;
    const sourcePub = manifest.ownerPublicKey;

    const config = await simulateRead(server, sourcePub, contractId, 'get_config', []);
    const agentIds = await simulateRead(server, sourcePub, contractId, 'list_agent_ids', []);
    const recentReceipts = await simulateRead(
      server,
      sourcePub,
      contractId,
      'get_recent_receipts',
      []
    );

    const agents = [];
    for (const rawId of agentIds || []) {
      const idNum = Number(rawId);
      const a = await simulateRead(server, sourcePub, contractId, 'get_agent', [
        nativeToScVal(BigInt(idNum), { type: 'u64' }),
      ]);
      agents.push({
        id: idNum,
        label: String(a.label),
        muxedAddress: encodeMuxedContractAddress(contractId, idNum),
        operator: String(a.operator),
        balanceXlm: fromStroops(a.balance),
        perTxLimitXlm: fromStroops(a.per_tx_limit),
        windowLimitXlm: fromStroops(a.window_limit),
        windowSpentXlm: fromStroops(a.window_spent),
        windowLedgers: Number(a.window_ledgers),
        windowStartLedger: Number(a.window_start_ledger),
        totalSpentXlm: fromStroops(a.total_spent),
        txCount: Number(a.tx_count),
        active: Boolean(a.active),
        restrictRecipient: Boolean(a.restrict_recipient),
        allowedRecipient: String(a.allowed_recipient),
      });
    }

    const formattedReceipts = (recentReceipts || [])
      .map((r) => ({
        paymentId: Number(r.payment_id),
        agentId: Number(r.agent_id),
        recipient: String(r.recipient),
        amountXlm: fromStroops(r.amount),
        resourceHashHex: Buffer.from(r.resource_hash).toString('hex'),
        ledger: Number(r.ledger),
      }))
      .reverse();

    res.json({
      network: manifest.network,
      rpcUrl: manifest.rpcUrl,
      contractId,
      contractExplorerUrl: manifest.contractExplorerUrl,
      tokenSacId: manifest.tokenSacId,
      ownerPublicKey: manifest.ownerPublicKey,
      merchantPublicKey: manifest.merchantPublicKey,
      attackerPublicKey: manifest.attackerPublicKey,
      pqAlgorithm: manifest.pqAlgorithm,
      pqContext: PQ_CONTEXT_STR,
      pqPublicKeyBytes: manifest.pqPublicKeyBytes,
      pqPublicKeyPrefix: manifest.pqPublicKeyHex.slice(0, 32),
      interactiveDemoReady: Boolean(keys),
      config: {
        frozen: Boolean(config.frozen),
        pqNonce: Number(config.pq_nonce),
        totalDepositedXlm: fromStroops(config.total_deposited),
        totalSpentXlm: fromStroops(config.total_spent),
        paymentCount: Number(config.payment_count),
      },
      agents,
      recentReceipts: formattedReceipts,
      genesisTransactions: manifest.transactions,
      liveLog: liveEventLog,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Genuine HTTP 402 Payment Required API endpoint (x402 on Stellar Protocol 30).
 */
app.get('/api/x402/intelligence', async (req, res) => {
  try {
    const manifest = loadManifest();
    const tierKey = req.query.tier === 'deep' ? 'deep' : 'standard';
    const tier = INTEL_TIERS[tierKey];
    const txHash = req.header('x-payment-tx') || req.query.tx;
    const invoiceId = req.header('x-invoice-id') || req.query.invoice;

    if (!txHash || !invoiceId) {
      const newInvoiceId = `x402://bellvault/intelligence/${tierKey}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      const resourceHashHex = sha256Bytes(newInvoiceId).toString('hex');
      const challenge = {
        protocol: 'x402-stellar-protocol30',
        status: 402,
        error: 'Payment Required',
        invoiceId: newInvoiceId,
        resourceHashHex,
        tier: tierKey,
        title: tier.title,
        network: 'Stellar Testnet',
        contractId: manifest.contractId,
        tokenSacId: manifest.tokenSacId,
        recipient: manifest.merchantPublicKey,
        amountXlm: tier.priceXlm,
        amountStroops: toStroops(tier.priceXlm).toString(),
        instruction:
          'Invoke BellVault::agent_pay(agent_id, recipient, amountStroops, resourceHash) on Stellar Testnet, then retry with headers X-Invoice-Id and X-Payment-Tx.',
      };
      pendingInvoices.set(newInvoiceId, challenge);
      res.set('X-Payment-Protocol', 'x402-stellar-protocol30');
      res.set('X-Payment-Amount-XLM', String(tier.priceXlm));
      res.set('X-Payment-Contract', manifest.contractId);
      res.set('X-Invoice-Id', newInvoiceId);
      return res.status(402).json(challenge);
    }

    // Verify invoice receipt LIVE on-chain via Soroban RPC!
    const resourceHash = sha256Bytes(String(invoiceId));
    const onChainReceipt = await simulateRead(
      server,
      manifest.ownerPublicKey,
      manifest.contractId,
      'get_receipt',
      [nativeToScVal(resourceHash, { type: 'bytes' })]
    );

    if (!onChainReceipt) {
      return res.status(402).json({
        error: 'Payment not found on-chain for this invoice hash',
        invoiceId,
        resourceHashHex: resourceHash.toString('hex'),
      });
    }

    const paidXlm = fromStroops(onChainReceipt.amount);
    const expectedXlm = pendingInvoices.get(String(invoiceId))?.amountXlm ?? tier.priceXlm;
    if (
      paidXlm + 1e-7 < expectedXlm ||
      String(onChainReceipt.recipient) !== manifest.merchantPublicKey
    ) {
      return res.status(402).json({
        error: 'On-chain receipt amount or recipient mismatch',
        paidXlm,
        expectedXlm,
      });
    }

    return res.status(200).json({
      status: 200,
      verifiedOnChain: true,
      invoiceId,
      txHash,
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
      receipt: serializeBigInts(onChainReceipt),
      data: {
        title: tier.title,
        unlockedAt: new Date().toISOString(),
        ...tier.payload,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Interactive Demo 1: Full End-to-End x402 HTTP 402 -> Soroban Payment -> HTTP 200 Unlock.
 */
app.post('/api/demo/x402-flow', async (req, res) => {
  try {
    const keys = loadLocalKeys();
    if (!keys) {
      return res.status(400).json({ error: 'Local testnet keys missing. Run verify:testnet.' });
    }
    const agentId = Number(req.body?.agentId || 101);
    const tier = req.body?.tier === 'deep' ? 'deep' : 'standard';
    const agentInfo = keys.agents[String(agentId)];
    if (!agentInfo) {
      return res.status(404).json({ error: `Unknown agent #${agentId}` });
    }

    // Step 1: Hit our own real x402 endpoint without payment -> 402 Payment Required
    const step1Res = await fetch(
      `http://127.0.0.1:${PORT}/api/x402/intelligence?tier=${tier}`
    );
    const challenge = await step1Res.json();

    // Step 2: Execute real on-chain BellVault::agent_pay on Stellar Testnet
    const agentKp = Keypair.fromSecret(agentInfo.operatorSecret);
    const resourceHash = Buffer.from(challenge.resourceHashHex, 'hex');

    let paymentRes;
    try {
      paymentRes = await invokeContract(
        server,
        agentKp,
        keys.contractId,
        'agent_pay',
        [
          nativeToScVal(BigInt(agentId), { type: 'u64' }),
          Address.fromString(challenge.recipient).toScVal(),
          nativeToScVal(BigInt(challenge.amountStroops), { type: 'i128' }),
          nativeToScVal(resourceHash, { type: 'bytes' }),
        ]
      );
    } catch (payErr) {
      const detail = payErr.contractError || { name: payErr.message };
      pushLog({
        kind: 'blocked',
        title: `x402 payment blocked for Agent #${agentId}`,
        detail: detail.name,
      });
      return res.status(409).json({
        step1Challenge: challenge,
        blocked: true,
        contractError: detail,
      });
    }

    // Step 3: Retry x402 endpoint with X-Invoice-Id & X-Payment-Tx -> 200 OK
    const step3Res = await fetch(
      `http://127.0.0.1:${PORT}/api/x402/intelligence?tier=${tier}`,
      {
        headers: {
          'X-Invoice-Id': challenge.invoiceId,
          'X-Payment-Tx': paymentRes.txHash,
        },
      }
    );
    const unlocked = await step3Res.json();

    pushLog({
      kind: 'x402',
      title: `Agent #${agentId} settled ${challenge.amountXlm} XLM via x402`,
      txHash: paymentRes.txHash,
      explorerUrl: paymentRes.explorerUrl,
      detail: `${challenge.title} unlocked (HTTP 402 -> 200 OK)`,
    });

    res.json({
      ok: true,
      agentId,
      step1HttpStatus: step1Res.status,
      step1Challenge: challenge,
      step2Payment: serializeBigInts(paymentRes),
      step3HttpStatus: step3Res.status,
      step3Unlocked: unlocked,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Interactive Demo 2: Live Prompt-Injection / Rogue Agent Attack Simulation on Stellar Testnet.
 */
app.post('/api/demo/attack', async (req, res) => {
  try {
    const keys = loadLocalKeys();
    if (!keys) return res.status(400).json({ error: 'Local testnet keys missing.' });

    const agentId = Number(req.body?.agentId || 101);
    const vector = String(req.body?.vector || 'over_cap');
    const agentInfo = keys.agents[String(agentId)];
    if (!agentInfo) return res.status(404).json({ error: `Unknown agent #${agentId}` });

    const agentKp = Keypair.fromSecret(agentInfo.operatorSecret);
    const merchantPub = Keypair.fromSecret(keys.merchantSecret).publicKey();
    const attackerPub = Keypair.fromSecret(keys.attackerSecret).publicKey();

    let targetRecipient = merchantPub;
    let amountXlm = 25;
    let scenario = '';

    if (vector === 'rogue_recipient') {
      targetRecipient = attackerPub;
      amountXlm = 1;
      scenario = `Prompt injection diverted 1 XLM to unauthorized attacker wallet (${attackerPub.slice(0, 8)}...)`;
    } else if (vector === 'while_frozen') {
      targetRecipient = merchantPub;
      amountXlm = 1;
      scenario = 'Agent attempted a normal 1 XLM payment during active Post-Quantum Emergency Freeze';
    } else {
      targetRecipient = merchantPub;
      amountXlm = 25;
      scenario = 'Prompt injection attempted to drain 25 XLM in a single call (exceeds per-tx policy cap)';
    }

    const fakeHash = sha256Bytes(`attack-${vector}-${Date.now()}`);
    try {
      const unexpected = await invokeContract(
        server,
        agentKp,
        keys.contractId,
        'agent_pay',
        [
          nativeToScVal(BigInt(agentId), { type: 'u64' }),
          Address.fromString(targetRecipient).toScVal(),
          nativeToScVal(toStroops(amountXlm), { type: 'i128' }),
          nativeToScVal(fakeHash, { type: 'bytes' }),
        ]
      );
      return res.json({
        blocked: false,
        scenario,
        warning:
          'Transaction succeeded (e.g. vault was not frozen or recipient allowlist is disabled on this agent).',
        tx: serializeBigInts(unexpected),
      });
    } catch (err) {
      const contractError = err.contractError || { code: null, name: err.message };
      pushLog({
        kind: 'blocked',
        title: `Attack blocked on-chain (Agent #${agentId})`,
        detail: `${scenario} -> ${contractError.name}`,
      });
      return res.json({
        blocked: true,
        agentId,
        vector,
        scenario,
        attemptedAmountXlm: amountXlm,
        attemptedRecipient: targetRecipient,
        contractError,
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Interactive Demo 3: CAP-0084 Muxed Contract Deposit (W... address -> virtual agent balance).
 */
app.post('/api/demo/deposit-muxed', async (req, res) => {
  try {
    const keys = loadLocalKeys();
    if (!keys) return res.status(400).json({ error: 'Local testnet keys missing.' });

    const agentId = Number(req.body?.agentId || 101);
    const amountXlm = Number(req.body?.amountXlm || 10);
    if (!Number.isFinite(amountXlm) || amountXlm <= 0 || amountXlm > 100) {
      return res.status(400).json({ error: 'Amount must be between 0.1 and 100 XLM.' });
    }

    const ownerKp = Keypair.fromSecret(keys.ownerSecret);
    const muxedAddress = encodeMuxedContractAddress(keys.contractId, agentId);

    const txRes = await invokeContract(server, ownerKp, keys.contractId, 'deposit_muxed', [
      Address.fromString(ownerKp.publicKey()).toScVal(),
      muxedAddressToScVal(muxedAddress),
      nativeToScVal(toStroops(amountXlm), { type: 'i128' }),
    ]);

    pushLog({
      kind: 'muxed',
      title: `CAP-0084 Muxed Deposit: +${amountXlm} XLM -> Agent #${agentId}`,
      txHash: txRes.txHash,
      explorerUrl: txRes.explorerUrl,
      detail: `Routed to ${muxedAddress}`,
    });

    res.json({
      ok: true,
      agentId,
      muxedAddress,
      amountXlm,
      newBalanceXlm: fromStroops(txRes.retval),
      tx: serializeBigInts(txRes),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Interactive Demo 4: CAP-0087 Post-Quantum ML-DSA-65 Emergency Freeze / Unfreeze
 * (with optional tampered-signature test to prove on-chain host verification!).
 */
app.post('/api/demo/pq-freeze', async (req, res) => {
  try {
    const keys = loadLocalKeys();
    if (!keys) return res.status(400).json({ error: 'Local testnet keys missing.' });

    const frozen = Boolean(req.body?.frozen);
    const tamper = Boolean(req.body?.tamper);
    const ownerKp = Keypair.fromSecret(keys.ownerSecret);
    const pqSk = Uint8Array.from(Buffer.from(keys.pqSecretKeyHex, 'hex'));

    const cfg = await simulateRead(
      server,
      ownerKp.publicKey(),
      keys.contractId,
      'get_config',
      []
    );
    const nonce = Number(cfg.pq_nonce);

    const msg = buildFreezeMessage(keys.contractId, nonce, frozen);
    const sig = new Uint8Array(signMlDsa65(pqSk, msg));
    if (tamper) {
      sig[42] ^= 0xff;
    }

    try {
      const txRes = await invokeContract(server, ownerKp, keys.contractId, 'pq_set_freeze', [
        nativeToScVal(frozen, { type: 'bool' }),
        nativeToScVal(BigInt(nonce), { type: 'u64' }),
        nativeToScVal(Buffer.from(sig), { type: 'bytes' }),
      ]);

      pushLog({
        kind: 'pq',
        title: `CAP-0087 ML-DSA-65 ${frozen ? 'EMERGENCY FREEZE' : 'VAULT UNFROZEN'}`,
        txHash: txRes.txHash,
        explorerUrl: txRes.explorerUrl,
        detail: `Verified 3,309-byte FIPS 204 signature on-chain (nonce ${nonce})`,
      });

      return res.json({
        ok: true,
        frozen,
        nonce,
        tamper,
        signatureBytes: sig.length,
        signaturePrefixHex: Buffer.from(sig.slice(0, 20)).toString('hex'),
        tx: serializeBigInts(txRes),
      });
    } catch (err) {
      pushLog({
        kind: 'blocked',
        title: tamper
          ? 'Tampered ML-DSA-65 signature rejected on-chain'
          : 'PQ Freeze call failed',
        detail: err.message,
      });
      return res.status(tamper ? 200 : 400).json({
        ok: false,
        rejectedByHost: true,
        tamper,
        nonce,
        signatureBytes: sig.length,
        error: err.message,
      });
    }
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Interactive Demo 5: CAP-0087 Post-Quantum ML-DSA-65 Policy Update.
 */
app.post('/api/demo/pq-policy', async (req, res) => {
  try {
    const keys = loadLocalKeys();
    if (!keys) return res.status(400).json({ error: 'Local testnet keys missing.' });

    const agentId = Number(req.body?.agentId || 101);
    const perTxLimitXlm = Number(req.body?.perTxLimitXlm || 5);
    const windowLimitXlm = Number(req.body?.windowLimitXlm || 20);
    const active = req.body?.active !== undefined ? Boolean(req.body.active) : true;

    const ownerKp = Keypair.fromSecret(keys.ownerSecret);
    const pqSk = Uint8Array.from(Buffer.from(keys.pqSecretKeyHex, 'hex'));

    const cfg = await simulateRead(
      server,
      ownerKp.publicKey(),
      keys.contractId,
      'get_config',
      []
    );
    const nonce = Number(cfg.pq_nonce);
    const perTxStroops = toStroops(perTxLimitXlm);
    const windowStroops = toStroops(windowLimitXlm);

    const msg = buildPolicyMessage(
      keys.contractId,
      nonce,
      agentId,
      perTxStroops,
      windowStroops,
      active
    );
    const sig = signMlDsa65(pqSk, msg);

    const txRes = await invokeContract(
      server,
      ownerKp,
      keys.contractId,
      'pq_update_policy',
      [
        nativeToScVal(BigInt(agentId), { type: 'u64' }),
        nativeToScVal(perTxStroops, { type: 'i128' }),
        nativeToScVal(windowStroops, { type: 'i128' }),
        nativeToScVal(active, { type: 'bool' }),
        nativeToScVal(BigInt(nonce), { type: 'u64' }),
        nativeToScVal(Buffer.from(sig), { type: 'bytes' }),
      ]
    );

    pushLog({
      kind: 'pq',
      title: `ML-DSA-65 Policy Update -> Agent #${agentId}`,
      txHash: txRes.txHash,
      explorerUrl: txRes.explorerUrl,
      detail: `Per-tx ${perTxLimitXlm} XLM / Window ${windowLimitXlm} XLM / ${active ? 'Active' : 'Paused'}`,
    });

    res.json({
      ok: true,
      agentId,
      nonce,
      perTxLimitXlm,
      windowLimitXlm,
      active,
      tx: serializeBigInts(txRes),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`BellVault x402 Gateway & Testnet Orchestrator listening on http://127.0.0.1:${PORT}`);
});
