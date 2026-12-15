import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
  Zap,
} from 'lucide-react';

interface AgentView {
  id: number;
  label: string;
  muxedAddress: string;
  operator: string;
  balanceXlm: number;
  perTxLimitXlm: number;
  windowLimitXlm: number;
  windowSpentXlm: number;
  windowLedgers: number;
  totalSpentXlm: number;
  txCount: number;
  active: boolean;
  restrictRecipient: boolean;
  allowedRecipient: string;
}

interface ReceiptView {
  paymentId: number;
  agentId: number;
  recipient: string;
  amountXlm: number;
  resourceHashHex: string;
  ledger: number;
}

interface GenesisTx {
  step: string;
  description: string;
  txHash: string;
  ledger: number;
  explorerUrl: string;
}

interface LiveLogEntry {
  id: string;
  timestamp: string;
  kind: 'x402' | 'blocked' | 'muxed' | 'pq';
  title: string;
  detail: string;
  txHash?: string;
  explorerUrl?: string;
}

interface VaultState {
  network: string;
  rpcUrl: string;
  contractId: string;
  contractExplorerUrl: string;
  tokenSacId: string;
  ownerPublicKey: string;
  merchantPublicKey: string;
  attackerPublicKey: string;
  pqAlgorithm: string;
  pqContext: string;
  pqPublicKeyBytes: number;
  pqPublicKeyPrefix: string;
  interactiveDemoReady: boolean;
  config: {
    frozen: boolean;
    pqNonce: number;
    totalDepositedXlm: number;
    totalSpentXlm: number;
    paymentCount: number;
  };
  agents: AgentView[];
  recentReceipts: ReceiptView[];
  genesisTransactions: GenesisTx[];
  liveLog: LiveLogEntry[];
}

function shortAddr(addr: string, head = 7, tail = 6) {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

export default function App() {
  const [state, setState] = useState<VaultState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<number>(101);
  const [selectedTier, setSelectedTier] = useState<'standard' | 'deep'>('standard');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const [x402Result, setX402Result] = useState<any>(null);
  const [attackResult, setAttackResult] = useState<any>(null);
  const [pqResult, setPqResult] = useState<any>(null);

  const fetchState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/state');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to read Stellar Testnet state');
      setState(data);
    } catch (err: any) {
      setError(err.message || 'Unable to reach BellVault gateway');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  const copyValue = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedText(val);
    setTimeout(() => setCopiedText(null), 1500);
  };

  const runX402Flow = async () => {
    setBusyAction('x402');
    setX402Result(null);
    try {
      const res = await fetch('/api/demo/x402-flow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: selectedAgentId, tier: selectedTier }),
      });
      const data = await res.json();
      setX402Result(data);
      await fetchState();
    } catch (err: any) {
      setX402Result({ error: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const runMuxedDeposit = async (agentId: number, amountXlm = 10) => {
    setBusyAction(`deposit-${agentId}`);
    try {
      const res = await fetch('/api/demo/deposit-muxed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId, amountXlm }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Deposit failed');
      }
      await fetchState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const runAttack = async (vector: 'over_cap' | 'rogue_recipient' | 'while_frozen') => {
    setBusyAction(`attack-${vector}`);
    setAttackResult(null);
    try {
      const res = await fetch('/api/demo/attack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: selectedAgentId, vector }),
      });
      const data = await res.json();
      setAttackResult(data);
      await fetchState();
    } catch (err: any) {
      setAttackResult({ error: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const runPqFreeze = async (frozen: boolean, tamper = false) => {
    setBusyAction(tamper ? 'pq-tamper' : 'pq-freeze');
    setPqResult(null);
    try {
      const res = await fetch('/api/demo/pq-freeze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frozen, tamper }),
      });
      const data = await res.json();
      setPqResult(data);
      await fetchState();
    } catch (err: any) {
      setPqResult({ error: err.message });
    } finally {
      setBusyAction(null);
    }
  };

  const selectedAgent = state?.agents.find((a) => a.id === selectedAgentId) || state?.agents[0];

  return (
    <div className="min-h-screen pb-16">
      {/* Top Telemetry Bar */}
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--ink)] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-bold tracking-tight text-[var(--ink)]">
                  BellVault
                </span>
                <span className="rounded bg-[var(--cobalt-soft)] px-2 py-0.5 text-xs font-medium text-[var(--cobalt)]">
                  Protocol 30 Bell
                </span>
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Post-quantum muxed treasury for autonomous x402 agents
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {state && (
              <>
                <a
                  href={state.contractExplorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-hash inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--canvas)] px-2.5 py-1.5 text-xs text-[var(--ink)] hover:border-[var(--cobalt)]"
                >
                  {shortAddr(state.contractId, 8, 6)}
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                </a>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    state.config.frozen
                      ? 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                      : 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      state.config.frozen ? 'bg-[var(--crimson)]' : 'bg-[var(--emerald)]'
                    }`}
                  />
                  {state.config.frozen ? 'Vault frozen (ML-DSA-65)' : 'Testnet operational'}
                </span>
              </>
            )}

            <button
              onClick={fetchState}
              disabled={loading || busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh state
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pt-7">
        {error && (
          <div className="mb-6 flex items-start justify-between rounded-lg border border-red-200 bg-[var(--crimson-soft)] px-4 py-3 text-sm text-[var(--crimson)]">
            <div>
              <strong>Gateway error:</strong> {error}
            </div>
            <button onClick={() => setError(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {loading && !state ? (
          <div className="panel flex h-64 items-center justify-center text-sm text-[var(--ink-muted)]">
            Connecting to Stellar Testnet Soroban RPC...
          </div>
        ) : state ? (
          <>
            {/* Executive Overview & Live On-Chain Telemetry */}
            <section className="mb-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
                  Cage AI agent spending with Stellar Protocol 30
                </h1>
                <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-[var(--ink-muted)]">
                  One Soroban vault contract issues isolated virtual sub-accounts via{' '}
                  <strong className="font-medium text-[var(--ink)]">CAP-0084 muxed addresses (W...)</strong>,
                  enforces hard on-chain spend caps on live{' '}
                  <strong className="font-medium text-[var(--ink)]">x402 micropayments</strong>, and locks
                  emergency governance behind{' '}
                  <strong className="font-medium text-[var(--ink)]">CAP-0087 FIPS 204 ML-DSA-65</strong>{' '}
                  post-quantum signatures verified natively by Stellar validators.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-6">
                <div className="panel p-4">
                  <div className="text-xs text-[var(--ink-muted)]">Vault deposited</div>
                  <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--ink)]">
                    {state.config.totalDepositedXlm.toFixed(1)} XLM
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-muted)]">Single contract pool</div>
                </div>
                <div className="panel p-4">
                  <div className="text-xs text-[var(--ink-muted)]">Settled via x402</div>
                  <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--emerald)]">
                    {state.config.totalSpentXlm.toFixed(1)} XLM
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-muted)]">
                    {state.config.paymentCount} verified{' '}
                    {state.config.paymentCount === 1 ? 'call' : 'calls'}
                  </div>
                </div>
                <div className="panel p-4">
                  <div className="text-xs text-[var(--ink-muted)]">Muxed agents</div>
                  <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--cobalt)]">
                    {state.agents.length}
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-muted)]">W... sub-accounts</div>
                </div>
                <div className="panel p-4">
                  <div className="text-xs text-[var(--ink-muted)]">PQ nonce</div>
                  <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--ink)]">
                    #{state.config.pqNonce}
                  </div>
                  <div className="mt-1 text-xs text-[var(--ink-muted)]">ML-DSA-65 replay guard</div>
                </div>
              </div>
            </section>

            {/* Primary Asymmetric Control Deck */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* LEFT 7 COLS: CAP-0084 Virtual Agent Sub-Accounts + x402 Live Inspector */}
              <div className="space-y-6 lg:col-span-7">
                {/* CAP-0084 Virtual Sub-Accounts */}
                <section className="panel p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                        Virtual agent sub-accounts (CAP-0084)
                      </h2>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Select an agent to route live x402 payments or test on-chain policy guardrails.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    {state.agents.map((agent) => {
                      const isSelected = agent.id === selectedAgent?.id;
                      const pct = Math.min(
                        100,
                        Math.round((agent.windowSpentXlm / Math.max(0.001, agent.windowLimitXlm)) * 100)
                      );
                      return (
                        <div
                          key={agent.id}
                          onClick={() => setSelectedAgentId(agent.id)}
                          className={`cursor-pointer rounded-lg border p-4 transition-colors ${
                            isSelected
                              ? 'border-[var(--cobalt)] bg-[var(--cobalt-soft)]/35'
                              : 'border-[var(--border)] bg-white hover:bg-[var(--canvas)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-display text-base font-semibold text-[var(--ink)]">
                                  Agent #{agent.id} ({agent.label})
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-xs font-medium ${
                                    agent.active
                                      ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                                      : 'bg-[var(--crimson-soft)] text-[var(--crimson)]'
                                  }`}
                                >
                                  {agent.active ? 'Active' : 'Paused'}
                                </span>
                                {agent.restrictRecipient && (
                                  <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-xs text-[var(--ink-muted)]">
                                    Merchant allowlist on
                                  </span>
                                )}
                              </div>

                              <div className="mt-1.5 flex items-center gap-1.5">
                                <span className="text-xs text-[var(--ink-muted)]">Muxed address:</span>
                                <code className="font-hash rounded bg-white px-1.5 py-0.5 text-xs text-[var(--cobalt)] border border-[var(--border)]">
                                  {shortAddr(agent.muxedAddress, 12, 10)}
                                </code>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyValue(agent.muxedAddress);
                                  }}
                                  className="rounded p-1 text-[var(--ink-muted)] hover:bg-white hover:text-[var(--ink)]"
                                  title="Copy full W... muxed contract address"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                                {copiedText === agent.muxedAddress && (
                                  <span className="text-xs text-[var(--emerald)]">Copied</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-3">
                              <div className="text-right">
                                <div className="font-display tabular-nums text-lg font-bold text-[var(--ink)]">
                                  {agent.balanceXlm.toFixed(2)} XLM
                                </div>
                                <div className="text-xs text-[var(--ink-muted)]">
                                  Cap {agent.perTxLimitXlm} XLM / tx
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runMuxedDeposit(agent.id, 10);
                                }}
                                disabled={busyAction !== null}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--cobalt)] hover:text-[var(--cobalt)] disabled:opacity-50"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {busyAction === `deposit-${agent.id}` ? 'Depositing...' : 'Fund 10 XLM'}
                              </button>
                            </div>
                          </div>

                          <div className="mt-3">
                            <div className="mb-1 flex justify-between text-xs text-[var(--ink-muted)]">
                              <span>
                                Rolling window usage: {agent.windowSpentXlm.toFixed(2)} /{' '}
                                {agent.windowLimitXlm.toFixed(0)} XLM
                              </span>
                              <span>{agent.txCount} settled tx</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--cobalt)] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Live x402 Protocol Inspector */}
                <section className="panel p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                        Live x402 payment settlement
                      </h2>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Requests a real paywalled API, receives HTTP 402, settles on Stellar Testnet via{' '}
                        <code className="font-hash text-[var(--ink)]">agent_pay</code>, and unlocks the data.
                      </p>
                    </div>
                  </div>

                  <div className="mb-4 flex flex-wrap items-center gap-3">
                    <div className="flex rounded-md border border-[var(--border)] bg-[var(--canvas)] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedTier('standard')}
                        className={`rounded px-3 py-1.5 font-medium ${
                          selectedTier === 'standard'
                            ? 'bg-white text-[var(--ink)] shadow-xs'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        Standard intel (1.5 XLM)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTier('deep')}
                        className={`rounded px-3 py-1.5 font-medium ${
                          selectedTier === 'deep'
                            ? 'bg-white text-[var(--ink)] shadow-xs'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        Deep PQ feed (3.5 XLM)
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={runX402Flow}
                      disabled={busyAction !== null || !selectedAgent}
                      className="inline-flex items-center gap-2 rounded-md bg-[var(--cobalt)] px-4 py-2 text-xs font-medium text-white hover:bg-blue-900 disabled:opacity-50"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {busyAction === 'x402'
                        ? 'Settling on Stellar Testnet...'
                        : `Execute x402 call as Agent #${selectedAgent?.id ?? 101}`}
                    </button>
                  </div>

                  {x402Result && (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--canvas)] p-4 text-xs">
                      {x402Result.blocked ? (
                        <div className="text-[var(--crimson)]">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <ShieldAlert className="h-4 w-4" />
                            Payment rejected on-chain by BellVault guardrail
                          </div>
                          <p className="mt-1">{x402Result.contractError?.name}</p>
                        </div>
                      ) : x402Result.error ? (
                        <div className="text-[var(--crimson)]">{x402Result.error}</div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="rounded border border-[var(--border)] bg-white p-2.5">
                              <div className="text-[var(--ink-muted)]">1. Initial request</div>
                              <div className="mt-0.5 font-semibold text-amber-700">
                                HTTP {x402Result.step1HttpStatus} Payment Required
                              </div>
                              <div className="font-hash mt-1 truncate text-[11px] text-[var(--ink-muted)]">
                                {x402Result.step1Challenge?.amountXlm} XLM invoice
                              </div>
                            </div>

                            <div className="rounded border border-[var(--border)] bg-white p-2.5">
                              <div className="text-[var(--ink-muted)]">2. On-chain settlement</div>
                              <div className="mt-0.5 font-semibold text-[var(--cobalt)]">
                                Ledger #{x402Result.step2Payment?.ledger}
                              </div>
                              <a
                                href={x402Result.step2Payment?.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-hash mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--cobalt)] underline"
                              >
                                {shortAddr(x402Result.step2Payment?.txHash || '', 8, 6)}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>

                            <div className="rounded border border-[var(--border)] bg-white p-2.5">
                              <div className="text-[var(--ink-muted)]">3. Verified retry</div>
                              <div className="mt-0.5 font-semibold text-[var(--emerald)]">
                                HTTP {x402Result.step3HttpStatus} Unlocked
                              </div>
                              <div className="mt-1 text-[11px] text-[var(--ink-muted)]">
                                Receipt matched on-chain
                              </div>
                            </div>
                          </div>

                          <pre className="font-hash overflow-x-auto rounded border border-[var(--border)] bg-white p-3 text-[11px] leading-relaxed text-[var(--ink)]">
                            {JSON.stringify(x402Result.step3Unlocked?.data, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT 5 COLS: Adversarial Guardrail Simulator + CAP-0087 Post-Quantum ML-DSA-65 Console */}
              <div className="space-y-6 lg:col-span-5">
                {/* Prompt-Injection Attack Simulator */}
                <section className="panel p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <ShieldAlert className="h-5 w-5 text-[var(--crimson)]" />
                    <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                      Prompt-injection defense test
                    </h2>
                  </div>
                  <p className="mb-4 text-xs leading-relaxed text-[var(--ink-muted)]">
                    Simulate a compromised Agent #{selectedAgent?.id ?? 101} attempting to drain treasury
                    funds. Soroban validates the policy on Stellar Testnet and rejects unauthorized calls
                    before a single stroop moves.
                  </p>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => runAttack('over_cap')}
                      disabled={busyAction !== null}
                      className="flex w-full items-center justify-between rounded-md border border-red-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--crimson-soft)] disabled:opacity-50"
                    >
                      <span>Attempt 25 XLM single-call drain (exceeds per-tx cap)</span>
                      <span className="text-[var(--crimson)]">
                        {busyAction === 'attack-over_cap' ? 'Testing...' : 'Simulate'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAttack('rogue_recipient')}
                      disabled={busyAction !== null}
                      className="flex w-full items-center justify-between rounded-md border border-red-200 bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--crimson-soft)] disabled:opacity-50"
                    >
                      <span>Divert 1 XLM to unauthorized attacker wallet</span>
                      <span className="text-[var(--crimson)]">
                        {busyAction === 'attack-rogue_recipient' ? 'Testing...' : 'Simulate'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAttack('while_frozen')}
                      disabled={busyAction !== null}
                      className="flex w-full items-center justify-between rounded-md border border-[var(--border)] bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
                    >
                      <span>Send normal 1 XLM call while vault is frozen</span>
                      <span className="text-[var(--ink-muted)]">
                        {busyAction === 'attack-while_frozen' ? 'Testing...' : 'Simulate'}
                      </span>
                    </button>
                  </div>

                  {attackResult && (
                    <div
                      className={`mt-4 rounded-lg border p-3.5 text-xs ${
                        attackResult.blocked
                          ? 'border-emerald-200 bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : 'border-amber-200 bg-amber-50 text-amber-900'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {attackResult.blocked ? (
                          <>
                            <CheckCircle2 className="h-4 w-4" />
                            Attack blocked on-chain by Soroban
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-4 w-4" />
                            Call was permitted under current policy
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-[var(--ink)]">{attackResult.scenario}</p>
                      {attackResult.contractError && (
                        <div className="font-hash mt-2 rounded bg-white/90 px-2.5 py-1.5 text-[11px] text-[var(--crimson)]">
                          Error(Contract, #{attackResult.contractError.code ?? '?'}) —{' '}
                          {attackResult.contractError.name}
                        </div>
                      )}
                      {attackResult.warning && (
                        <p className="mt-1 text-[11px]">{attackResult.warning}</p>
                      )}
                    </div>
                  )}
                </section>

                {/* CAP-0087 Post-Quantum ML-DSA-65 Console */}
                <section className="panel p-5">
                  <div className="mb-3 flex items-center gap-2">
                    <KeyRound className="h-5 w-5 text-[var(--cobalt)]" />
                    <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                      Post-quantum governance (CAP-0087)
                    </h2>
                  </div>
                  <p className="mb-3 text-xs leading-relaxed text-[var(--ink-muted)]">
                    Emergency treasury freeze is signed with a live{' '}
                    <strong className="font-medium text-[var(--ink)]">NIST FIPS 204 ML-DSA-65</strong>{' '}
                    signature (3,309 bytes) and verified natively on Stellar Testnet via{' '}
                    <code className="font-hash text-[var(--ink)]">ml_dsa_65_verify</code>.
                  </p>

                  <div className="mb-4 rounded-md border border-[var(--border)] bg-[var(--canvas)] p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Algorithm</span>
                      <span className="font-medium text-[var(--ink)]">ML-DSA-65 (FIPS 204)</span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-[var(--ink-muted)]">Domain context</span>
                      <span className="font-hash text-[11px] text-[var(--ink)]">{state.pqContext}</span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-[var(--ink-muted)]">Public key on-chain</span>
                      <span className="font-hash text-[11px] text-[var(--ink)]">
                        {state.pqPublicKeyBytes} bytes ({state.pqPublicKeyPrefix.slice(0, 14)}...)
                      </span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-[var(--ink-muted)]">Next replay nonce</span>
                      <span className="font-hash font-medium text-[var(--cobalt)]">
                        {state.config.pqNonce}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!state.config.frozen ? (
                      <button
                        type="button"
                        onClick={() => runPqFreeze(true, false)}
                        disabled={busyAction !== null}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--crimson)] px-3.5 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        {busyAction === 'pq-freeze'
                          ? 'Signing & verifying ML-DSA-65...'
                          : 'Sign & freeze vault'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => runPqFreeze(false, false)}
                        disabled={busyAction !== null}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--emerald)] px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        {busyAction === 'pq-freeze'
                          ? 'Signing & verifying ML-DSA-65...'
                          : 'Sign & unfreeze vault'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => runPqFreeze(!state.config.frozen, true)}
                      disabled={busyAction !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-white px-3 py-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
                    >
                      <Terminal className="h-3.5 w-3.5" />
                      {busyAction === 'pq-tamper' ? 'Testing...' : 'Test tampered sig'}
                    </button>
                  </div>

                  {pqResult && (
                    <div
                      className={`mt-4 rounded-lg border p-3.5 text-xs ${
                        pqResult.ok
                          ? 'border-emerald-200 bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : pqResult.rejectedByHost
                            ? 'border-blue-200 bg-[var(--cobalt-soft)] text-[var(--cobalt)]'
                            : 'border-red-200 bg-[var(--crimson-soft)] text-[var(--crimson)]'
                      }`}
                    >
                      {pqResult.ok ? (
                        <div>
                          <div className="font-semibold">
                            ML-DSA-65 signature verified natively on Stellar Testnet
                          </div>
                          <div className="mt-1 text-[var(--ink)]">
                            {pqResult.signatureBytes}-byte signature accepted at nonce #{pqResult.nonce}.
                          </div>
                          <a
                            href={pqResult.tx?.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-hash mt-1.5 inline-flex items-center gap-1 underline"
                          >
                            View TX {shortAddr(pqResult.tx?.txHash || '', 10, 8)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ) : pqResult.rejectedByHost ? (
                        <div>
                          <div className="font-semibold">
                            Protocol 30 host rejected tampered 3,309-byte signature
                          </div>
                          <div className="mt-1 text-[var(--ink)]">
                            Flipped 1 byte in the ML-DSA-65 signature; Soroban{' '}
                            <code className="font-hash">ml_dsa_65_verify</code> trapped and aborted
                            before state changed.
                          </div>
                        </div>
                      ) : (
                        <div>{pqResult.error}</div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* Bottom Verified On-Chain Ledger */}
            <section className="panel mt-7 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--cobalt)]" />
                  <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
                    Verified Stellar Testnet ledger
                  </h2>
                </div>
                <span className="text-xs text-[var(--ink-muted)]">
                  Every hash links directly to stellar.expert/explorer/testnet
                </span>
              </div>

              {state.liveLog.length > 0 && (
                <div className="mb-5">
                  <h3 className="mb-2 text-xs font-semibold text-[var(--ink-muted)]">
                    Live session actions
                  </h3>
                  <div className="divide-y divide-[var(--border)] rounded-md border border-[var(--border)]">
                    {state.liveLog.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-medium text-[var(--ink)]">{item.title}</span>
                          <span className="ml-2 text-[var(--ink-muted)]">{item.detail}</span>
                        </div>
                        {item.explorerUrl && item.txHash && (
                          <a
                            href={item.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-hash inline-flex items-center gap-1 text-[var(--cobalt)] hover:underline"
                          >
                            {shortAddr(item.txHash, 10, 8)}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-[var(--ink-muted)]">
                      <th className="py-2 pr-4 font-medium">Operation</th>
                      <th className="py-2 pr-4 font-medium">Ledger</th>
                      <th className="py-2 pr-4 font-medium">Testnet transaction hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {state.genesisTransactions.map((tx) => (
                      <tr key={tx.txHash} className="hover:bg-[var(--canvas)]">
                        <td className="py-2.5 pr-4 font-medium text-[var(--ink)]">
                          {tx.description}
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-[var(--ink-muted)]">
                          #{tx.ledger}
                        </td>
                        <td className="py-2.5 pr-4">
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-hash inline-flex items-center gap-1.5 text-[var(--cobalt)] hover:underline"
                          >
                            {shortAddr(tx.txHash, 12, 10)}
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}
