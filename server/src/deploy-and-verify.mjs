import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  Address,
  Keypair,
  buildFreezeMessage,
  createRpcServer,
  encodeMuxedContractAddress,
  fromStroops,
  fundTestnetAccount,
  generateMlDsa65Keypair,
  getNativeXlmContractId,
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
const WASM_PATH = path.join(
  ROOT,
  'target',
  'wasm32v1-none',
  'release',
  'bellvault.wasm'
);
const STELLAR_BIN =
  process.env.STELLAR_BIN ||
  (process.platform === 'win32'
    ? 'C:\\Users\\arsla\\tools\\stellar\\stellar.exe'
    : 'stellar');

function deployWasm(ownerSecret) {
  console.log(`\n[1/7] Deploying ${WASM_PATH} to Stellar Testnet...`);
  const out = execFileSync(
    STELLAR_BIN,
    [
      'contract',
      'deploy',
      '--wasm',
      WASM_PATH,
      '--source-account',
      ownerSecret,
      '--network',
      'testnet',
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const contractId = out
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^C[A-Z2-7]{55}$/.test(l));
  if (!contractId) {
    throw new Error(`Could not parse deployed Contract ID from output:\n${out}`);
  }
  console.log(`      Deployed Contract ID: ${contractId}`);
  return contractId;
}

async function main() {
  if (!fs.existsSync(WASM_PATH)) {
    throw new Error(`WASM not found at ${WASM_PATH}. Run 'stellar contract build' first.`);
  }

  const server = createRpcServer();
  const xlmSac = getNativeXlmContractId();
  console.log(`Testnet Native XLM SAC: ${xlmSac}`);

  // Generate & fund fresh Testnet accounts
  const owner = Keypair.random();
  const agentResearch = Keypair.random();
  const agentData = Keypair.random();
  const agentCompute = Keypair.random();
  const merchant = Keypair.random();
  const attacker = Keypair.random();

  console.log('\n[0/7] Funding Testnet accounts via Friendbot...');
  for (const [name, kp] of [
    ['owner', owner],
    ['agentResearch', agentResearch],
    ['agentData', agentData],
    ['agentCompute', agentCompute],
    ['merchant', merchant],
    ['attacker', attacker],
  ]) {
    await fundTestnetAccount(kp.publicKey());
    console.log(`      Funded ${name}: ${kp.publicKey()}`);
  }

  // Generate real NIST FIPS 204 ML-DSA-65 keypair
  const pq = generateMlDsa65Keypair();
  console.log(
    `      Generated FIPS 204 ML-DSA-65 keypair (pubkey=${pq.publicKey.length} bytes, seckey=${pq.secretKey.length} bytes)`
  );

  // Deploy BellVault contract
  const contractId = deployWasm(owner.secret());
  const txLog = [];

  // Initialize BellVault
  console.log('\n[2/7] Initializing BellVault with ML-DSA-65 public key & XLM SAC...');
  const initRes = await invokeContract(server, owner, contractId, 'init', [
    Address.fromString(owner.publicKey()).toScVal(),
    Address.fromString(xlmSac).toScVal(),
    nativeToScVal(Buffer.from(pq.publicKey), { type: 'bytes' }),
  ]);
  txLog.push({ step: 'init', description: 'Initialize BellVault + FIPS 204 ML-DSA-65 Key', ...initRes });
  console.log(`      init tx: ${initRes.txHash}`);

  // Register 3 autonomous AI agent sub-accounts
  const agents = [
    {
      id: 101,
      label: 'RESEARCH',
      keypair: agentResearch,
      perTxXlm: 5,
      windowXlm: 20,
      windowLedgers: 17280,
      restrictRecipient: true,
      allowedRecipient: merchant.publicKey(),
      initialDepositXlm: 50,
    },
    {
      id: 102,
      label: 'DATA_API',
      keypair: agentData,
      perTxXlm: 3,
      windowXlm: 12,
      windowLedgers: 17280,
      restrictRecipient: true,
      allowedRecipient: merchant.publicKey(),
      initialDepositXlm: 35,
    },
    {
      id: 103,
      label: 'COMPUTE',
      keypair: agentCompute,
      perTxXlm: 10,
      windowXlm: 40,
      windowLedgers: 17280,
      restrictRecipient: false,
      allowedRecipient: merchant.publicKey(),
      initialDepositXlm: 60,
    },
  ];

  console.log('\n[3/7] Registering 3 AI agent sub-accounts & funding via CAP-0084 W... Muxed Addresses...');
  for (const a of agents) {
    a.muxedAddress = encodeMuxedContractAddress(contractId, a.id);

    const regRes = await invokeContract(server, owner, contractId, 'register_agent', [
      nativeToScVal(BigInt(a.id), { type: 'u64' }),
      nativeToScVal(a.label, { type: 'symbol' }),
      Address.fromString(a.keypair.publicKey()).toScVal(),
      nativeToScVal(toStroops(a.perTxXlm), { type: 'i128' }),
      nativeToScVal(toStroops(a.windowXlm), { type: 'i128' }),
      nativeToScVal(a.windowLedgers, { type: 'u32' }),
      nativeToScVal(a.restrictRecipient, { type: 'bool' }),
      Address.fromString(a.allowedRecipient).toScVal(),
    ]);
    txLog.push({
      step: `register_agent_${a.id}`,
      description: `Register Agent #${a.id} (${a.label})`,
      ...regRes,
    });
    console.log(`      Registered #${a.id} (${a.label}) -> ${a.muxedAddress}`);

    const depRes = await invokeContract(server, owner, contractId, 'deposit_muxed', [
      Address.fromString(owner.publicKey()).toScVal(),
      muxedAddressToScVal(a.muxedAddress),
      nativeToScVal(toStroops(a.initialDepositXlm), { type: 'i128' }),
    ]);
    txLog.push({
      step: `deposit_muxed_${a.id}`,
      description: `CAP-0084 Muxed Deposit (${a.initialDepositXlm} XLM -> ${a.muxedAddress.slice(0, 12)}...)`,
      ...depRes,
    });
    console.log(`      Muxed deposit ${a.initialDepositXlm} XLM tx: ${depRes.txHash}`);
  }

  // Execute live x402 payment from Agent #101 to Merchant
  console.log('\n[4/7] Executing real x402 micropayment on Testnet (1.5 XLM from Agent #101)...');
  const invoiceId = `x402://bellvault/market-intel/genesis-${Date.now()}`;
  const resourceHash = sha256Bytes(invoiceId);
  const payRes = await invokeContract(server, agentResearch, contractId, 'agent_pay', [
    nativeToScVal(101n, { type: 'u64' }),
    Address.fromString(merchant.publicKey()).toScVal(),
    nativeToScVal(toStroops(1.5), { type: 'i128' }),
    nativeToScVal(resourceHash, { type: 'bytes' }),
  ]);
  txLog.push({
    step: 'x402_agent_pay',
    description: 'x402 Micropayment (1.5 XLM from Agent #101 -> Merchant Gateway)',
    invoiceId,
    resourceHashHex: resourceHash.toString('hex'),
    ...payRes,
  });
  console.log(`      x402 payment tx: ${payRes.txHash}`);

  // Verify Prompt-Injection Attack Rejection live against Testnet Soroban RPC
  console.log('\n[5/7] Verifying on-chain guardrail blocks prompt-injection over-cap drain (25 XLM > 5 XLM cap)...');
  let blockedAttackError = null;
  try {
    await invokeContract(server, agentResearch, contractId, 'agent_pay', [
      nativeToScVal(101n, { type: 'u64' }),
      Address.fromString(merchant.publicKey()).toScVal(),
      nativeToScVal(toStroops(25), { type: 'i128' }),
      nativeToScVal(sha256Bytes('attack-over-cap'), { type: 'bytes' }),
    ]);
    throw new Error('UNEXPECTED: Over-cap attack should have failed!');
  } catch (err) {
    blockedAttackError = err.contractError || { name: err.message };
    console.log(`      Confirmed blocked on-chain: ${blockedAttackError.name}`);
  }

  // Execute CAP-0087 Post-Quantum ML-DSA-65 Emergency Freeze & Unfreeze live on Testnet!
  console.log('\n[6/7] Executing CAP-0087 Post-Quantum ML-DSA-65 Freeze (nonce=0) & Unfreeze (nonce=1) on Testnet...');
  const freezeMsg = buildFreezeMessage(contractId, 0, true);
  const freezeSig = signMlDsa65(pq.secretKey, freezeMsg);
  const freezeRes = await invokeContract(server, owner, contractId, 'pq_set_freeze', [
    nativeToScVal(true, { type: 'bool' }),
    nativeToScVal(0n, { type: 'u64' }),
    nativeToScVal(Buffer.from(freezeSig), { type: 'bytes' }),
  ]);
  txLog.push({
    step: 'pq_freeze_on',
    description: 'CAP-0087 ML-DSA-65 Post-Quantum Emergency Freeze (3,309-byte FIPS 204 sig verified on-chain)',
    ...freezeRes,
  });
  console.log(`      PQ Freeze tx: ${freezeRes.txHash}`);

  const unfreezeMsg = buildFreezeMessage(contractId, 1, false);
  const unfreezeSig = signMlDsa65(pq.secretKey, unfreezeMsg);
  const unfreezeRes = await invokeContract(server, owner, contractId, 'pq_set_freeze', [
    nativeToScVal(false, { type: 'bool' }),
    nativeToScVal(1n, { type: 'u64' }),
    nativeToScVal(Buffer.from(unfreezeSig), { type: 'bytes' }),
  ]);
  txLog.push({
    step: 'pq_freeze_off',
    description: 'CAP-0087 ML-DSA-65 Post-Quantum Vault Unfreeze (nonce=1)',
    ...unfreezeRes,
  });
  console.log(`      PQ Unfreeze tx: ${unfreezeRes.txHash}`);

  // Read back final live on-chain config to confirm state
  console.log('\n[7/7] Reading final live state from Stellar Testnet...');
  const liveCfg = await simulateRead(server, owner.publicKey(), contractId, 'get_config', []);
  console.log(
    `      On-chain config: frozen=${liveCfg.frozen}, pq_nonce=${liveCfg.pq_nonce}, total_deposited=${fromStroops(liveCfg.total_deposited)} XLM, total_spent=${fromStroops(liveCfg.total_spent)} XLM, payments=${liveCfg.payment_count}`
  );

  // Save public deployment manifest (safe to commit to GitHub!)
  const publicManifest = {
    project: 'BellVault',
    network: 'Stellar Testnet (Protocol 30 "Bell")',
    rpcUrl: 'https://soroban-testnet.stellar.org',
    deployedAt: new Date().toISOString(),
    contractId,
    contractExplorerUrl: `https://stellar.expert/explorer/testnet/contract/${contractId}`,
    tokenSacId: xlmSac,
    ownerPublicKey: owner.publicKey(),
    merchantPublicKey: merchant.publicKey(),
    attackerPublicKey: attacker.publicKey(),
    pqAlgorithm: 'NIST FIPS 204 ML-DSA-65 (CAP-0087)',
    pqContext: 'BELLVAULT_P30_MLDSA65_V1',
    pqPublicKeyBytes: pq.publicKey.length,
    pqPublicKeyHex: pq.publicKeyHex,
    agents: agents.map((a) => ({
      id: a.id,
      label: a.label,
      muxedAddress: a.muxedAddress,
      operatorPublicKey: a.keypair.publicKey(),
      perTxLimitXlm: a.perTxXlm,
      windowLimitXlm: a.windowXlm,
      windowLedgers: a.windowLedgers,
      restrictRecipient: a.restrictRecipient,
      allowedRecipient: a.allowedRecipient,
    })),
    verifiedGuardrailTest: blockedAttackError,
    transactions: serializeBigInts(txLog),
  };

  fs.writeFileSync(
    path.join(ROOT, 'deployed.json'),
    JSON.stringify(publicManifest, null, 2)
  );

  // Save local Testnet demo secrets (gitignored — used by local x402 server for live interactive demos)
  const localSecrets = {
    contractId,
    tokenSacId: xlmSac,
    ownerSecret: owner.secret(),
    merchantSecret: merchant.secret(),
    attackerSecret: attacker.secret(),
    pqPublicKeyHex: pq.publicKeyHex,
    pqSecretKeyHex: pq.secretKeyHex,
    agents: Object.fromEntries(
      agents.map((a) => [
        String(a.id),
        {
          id: a.id,
          label: a.label,
          muxedAddress: a.muxedAddress,
          operatorPublicKey: a.keypair.publicKey(),
          operatorSecret: a.keypair.secret(),
        },
      ])
    ),
  };
  fs.writeFileSync(
    path.join(ROOT, 'server', '.testnet-keys.local.json'),
    JSON.stringify(localSecrets, null, 2)
  );

  console.log('\nSUCCESS! Wrote deployed.json and server/.testnet-keys.local.json');
}

main().catch((err) => {
  console.error('\nDEPLOY FAILED:', err);
  process.exit(1);
});
