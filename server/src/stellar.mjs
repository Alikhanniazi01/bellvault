import crypto from 'node:crypto';
import {
  Address,
  Asset,
  Contract,
  Keypair,
  Networks,
  StrKey,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from '@stellar/stellar-sdk';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

export const TESTNET_RPC_URL =
  process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const PQ_CONTEXT_STR = 'BELLVAULT_P30_MLDSA65_V1';
export const PQ_CONTEXT_BYTES = new TextEncoder().encode(PQ_CONTEXT_STR);
export const XLM_DECIMALS = 10_000_000n;

export const ERROR_CODES = {
  1: 'AlreadyInitialized',
  2: 'NotInitialized',
  3: 'VaultFrozen — Global post-quantum emergency freeze is active',
  4: 'AgentNotFound',
  5: 'AgentPaused — Agent sub-account kill switch is active',
  6: 'InvalidAmount',
  7: 'InsufficientAgentBalance — Virtual sub-account balance too low',
  8: 'ExceedsPerTxLimit — Blocked by on-chain per-transaction spend cap',
  9: 'ExceedsWindowLimit — Blocked by rolling ledger-window spend cap',
  10: 'RecipientNotAllowed — Blocked by merchant allowlist guardrail',
  11: 'InvalidMuxedTarget — Muxed W-address does not belong to this vault',
  12: 'MissingMuxId — CAP-0084 muxed sub-account ID required',
  13: 'InvalidNonce — Replay protection rejected stale PQ nonce',
  14: 'AgentAlreadyExists',
  15: 'InvoiceAlreadyPaid — x402 invoice hash already settled on-chain',
  16: 'InvalidPolicyBounds — Per-tx limit cannot exceed rolling window limit',
  17: 'Overflow — Arithmetic bounds exceeded',
  18: 'Reentrancy — Concurrent reentrant contract call blocked',
};

const signerQueues = new Map();

/**
 * Serializes Stellar Testnet submissions per source account so rapid parallel
 * requests never collide on account sequence numbers (tx_bad_seq) or PQ nonces.
 */
export function withAccountLock(accountKey, taskFn) {
  const prev = signerQueues.get(accountKey) || Promise.resolve();
  const next = prev.then(taskFn, taskFn);
  const cleanup = next.catch(() => {}).finally(() => {
    if (signerQueues.get(accountKey) === cleanup) {
      signerQueues.delete(accountKey);
    }
  });
  signerQueues.set(accountKey, cleanup);
  return next;
}

export function createRpcServer() {
  return new rpc.Server(TESTNET_RPC_URL);
}

export function getNativeXlmContractId() {
  return Asset.native().contractId(NETWORK_PASSPHRASE);
}

/**
 * CAP-0084: Encodes a Protocol 30 Muxed Contract Address (W... strkey)
 * binding a 64-bit virtual sub-account ID to a single Soroban contract ID.
 */
export function encodeMuxedContractAddress(contractId, agentId) {
  const rawContractBytes = StrKey.decodeContract(contractId);
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64BE(BigInt(agentId));
  return StrKey.encodeMuxedContract(Buffer.concat([rawContractBytes, idBuf]));
}

export function muxedAddressToScVal(wAddress) {
  return Address.fromString(wAddress).toScVal();
}

export function generateMlDsa65Keypair() {
  const kp = ml_dsa65.keygen();
  return {
    publicKey: kp.publicKey,
    secretKey: kp.secretKey,
    publicKeyHex: Buffer.from(kp.publicKey).toString('hex'),
    secretKeyHex: Buffer.from(kp.secretKey).toString('hex'),
  };
}

export function signMlDsa65(secretKeyBytes, messageBytes) {
  return ml_dsa65.sign(messageBytes, secretKeyBytes, {
    context: PQ_CONTEXT_BYTES,
  });
}

export function verifyMlDsa65Local(publicKeyBytes, messageBytes, sigBytes) {
  return ml_dsa65.verify(sigBytes, messageBytes, publicKeyBytes, {
    context: PQ_CONTEXT_BYTES,
  });
}

function u64BE(val) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(val));
  return b;
}

function i128BE(val) {
  const n = BigInt(val);
  const mask = (1n << 128n) - 1n;
  const unsigned = n < 0n ? (1n << 128n) + n : n;
  const hex = (unsigned & mask).toString(16).padStart(32, '0');
  return Buffer.from(hex, 'hex');
}

function buildPqPrefix(action, contractId, nonce) {
  return Buffer.concat([
    Buffer.from(`BELLVAULT|${action}|${contractId}|`, 'utf8'),
    u64BE(nonce),
  ]);
}

export function buildFreezeMessage(contractId, nonce, frozen) {
  return Buffer.concat([
    buildPqPrefix('FREEZE', contractId, nonce),
    Buffer.from([frozen ? 1 : 0]),
  ]);
}

export function buildPolicyMessage(
  contractId,
  nonce,
  agentId,
  perTxLimit,
  windowLimit,
  active
) {
  return Buffer.concat([
    buildPqPrefix('POLICY', contractId, nonce),
    u64BE(agentId),
    i128BE(perTxLimit),
    i128BE(windowLimit),
    Buffer.from([active ? 1 : 0]),
  ]);
}

export function buildWithdrawMessage(contractId, nonce, agentId, toAddress, amount) {
  return Buffer.concat([
    buildPqPrefix('WITHDRAW', contractId, nonce),
    u64BE(agentId),
    Buffer.from(toAddress, 'utf8'),
    i128BE(amount),
  ]);
}

export function sha256Bytes(input) {
  return crypto.createHash('sha256').update(input).digest();
}

export function parseContractError(rawMsg) {
  const str = String(rawMsg || '');
  const match = str.match(/Error\(Contract,\s*#(\d+)\)/);
  if (match) {
    const code = Number(match[1]);
    return {
      code,
      name: ERROR_CODES[code] || `ContractError #${code}`,
      raw: str,
    };
  }
  return { code: null, name: str, raw: str };
}

export async function fundTestnetAccount(publicKey) {
  const res = await fetch(
    `https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`
  );
  if (!res.ok) {
    const body = await res.text();
    if (!body.includes('createAccountAlreadyExist')) {
      throw new Error(`Friendbot failed for ${publicKey}: ${res.status} ${body}`);
    }
  }
  return true;
}

export async function simulateRead(server, sourcePublicKey, contractId, method, args = []) {
  const account = await server.getAccount(sourcePublicKey);
  const contract = new Contract(contractId);
  const tx = new TransactionBuilder(account, {
    fee: '100000',
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) {
    const parsed = parseContractError(sim.error);
    const err = new Error(parsed.name);
    err.contractError = parsed;
    throw err;
  }
  if (!sim.result?.retval) return null;
  return scValToNative(sim.result.retval);
}

export async function invokeContract(
  server,
  signerKeypair,
  contractId,
  method,
  args = [],
  { extraSigners = [] } = {}
) {
  return withAccountLock(signerKeypair.publicKey(), async () => {
    const account = await server.getAccount(signerKeypair.publicKey());
    const contract = new Contract(contractId);
    const tx = new TransactionBuilder(account, {
      fee: '1000000',
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call(method, ...args))
      .setTimeout(60)
      .build();

    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim)) {
      const parsed = parseContractError(sim.error);
      const err = new Error(parsed.name);
      err.contractError = parsed;
      throw err;
    }

    const prepared = rpc.assembleTransaction(tx, sim).build();
    prepared.sign(signerKeypair, ...extraSigners);

    const sendRes = await server.sendTransaction(prepared);
    if (sendRes.status === 'ERROR') {
      throw new Error(
        `sendTransaction ERROR: ${JSON.stringify(sendRes.errorResult || sendRes)}`
      );
    }

    const txHash = sendRes.hash;
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      const getRes = await server.getTransaction(txHash);
      if (getRes.status === rpc.Api.GetTransactionStatus.SUCCESS) {
        let retval = null;
        if (getRes.returnValue) {
          retval = scValToNative(getRes.returnValue);
        }
        return {
          txHash,
          ledger: getRes.ledger,
          retval,
          explorerUrl: `https://stellar.expert/explorer/testnet/tx/${txHash}`,
        };
      }
      if (getRes.status === rpc.Api.GetTransactionStatus.FAILED) {
        throw new Error(`Transaction ${txHash} FAILED on-chain`);
      }
    }
    throw new Error(`Timed out waiting for transaction ${txHash}`);
  });
}

export function toStroops(xlm) {
  return BigInt(Math.round(Number(xlm) * 10_000_000));
}

export function fromStroops(stroops) {
  return Number(BigInt(stroops)) / 10_000_000;
}

export function serializeBigInts(obj) {
  return JSON.parse(
    JSON.stringify(obj, (_, v) => {
      if (typeof v === 'bigint') return v.toString();
      if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
        return Buffer.from(v).toString('hex');
      }
      return v;
    })
  );
}

export { Address, Keypair, nativeToScVal, scValToNative, xdr };
