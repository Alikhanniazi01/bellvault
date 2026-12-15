import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  Copy,
  Cpu,
  ExternalLink,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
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
  staticFallback?: boolean;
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

  // Policy Editor state (ML-DSA-65)
  const [editingAgentId, setEditingAgentId] = useState<number | null>(null);
  const [policyPerTx, setPolicyPerTx] = useState<string>('5');
  const [policyWindow, setPolicyWindow] = useState<string>('20');
  const [policyActive, setPolicyActive] = useState<boolean>(true);

  // New Agent Creator state
  const [showNewAgent, setShowNewAgent] = useState(false);
  const [newLabel, setNewLabel] = useState('TRADER');
  const [newPerTx, setNewPerTx] = useState('4');
  const [newWindow, setNewWindow] = useState('16');
  const [newDeposit, setNewDeposit] = useState('15');

  const fetchState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch('/api/state');
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('application/json')) {
        throw new Error('NO_LOCAL_GATEWAY');
      }
      const data = await res.json();
      setState(data);
    } catch {
      try {
        const mRes = await fetch('./deployed.json');
        if (!mRes.ok) throw new Error('Unable to reach BellVault gateway or manifest');
        const m = await mRes.json();
        setState({
          network: m.network,
          rpcUrl: m.rpcUrl,
          contractId: m.contractId,
          contractExplorerUrl: m.contractExplorerUrl,
          tokenSacId: m.tokenSacId,
          ownerPublicKey: m.ownerPublicKey,
          merchantPublicKey: m.merchantPublicKey,
          attackerPublicKey: m.attackerPublicKey,
          pqAlgorithm: m.pqAlgorithm,
          pqContext: m.pqContext,
          pqPublicKeyBytes: m.pqPublicKeyBytes,
          pqPublicKeyPrefix: String(m.pqPublicKeyHex || '').slice(0, 32),
          interactiveDemoReady: false,
          staticFallback: true,
          config: {
            frozen: false,
            pqNonce: 2,
            totalDepositedXlm: 145,
            totalSpentXlm: 1.5,
            paymentCount: 1,
          },
          agents: (m.agents || []).map((a: any) => ({
            id: a.id,
            label: a.label,
            muxedAddress: a.muxedAddress,
            operator: a.operatorPublicKey,
            balanceXlm: a.id === 101 ? 48.5 : a.id === 102 ? 35 : 60,
            perTxLimitXlm: a.perTxLimitXlm,
            windowLimitXlm: a.windowLimitXlm,
            windowSpentXlm: a.id === 101 ? 1.5 : 0,
            windowLedgers: a.windowLedgers,
            totalSpentXlm: a.id === 101 ? 1.5 : 0,
            txCount: a.id === 101 ? 1 : 0,
            active: true,
            restrictRecipient: a.restrictRecipient,
            allowedRecipient: a.allowedRecipient,
          })),
          recentReceipts: [],
          genesisTransactions: m.transactions || [],
          liveLog: [],
        });
      } catch (err: any) {
        setError(err.message || 'Unable to reach BellVault gateway');
      }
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

  const openPolicyEditor = (agent: AgentView) => {
    if (editingAgentId === agent.id) {
      setEditingAgentId(null);
      return;
    }
    setEditingAgentId(agent.id);
    setPolicyPerTx(String(agent.perTxLimitXlm));
    setPolicyWindow(String(agent.windowLimitXlm));
    setPolicyActive(agent.active);
  };

  const savePolicy = async (agentId: number) => {
    setBusyAction(`policy-${agentId}`);
    setPqResult(null);
    try {
      const res = await fetch('/api/demo/pq-policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          perTxLimitXlm: Number(policyPerTx),
          windowLimitXlm: Number(policyWindow),
          active: policyActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ML-DSA-65 policy update failed');
      setPqResult({
        ok: true,
        customTitle: `ML-DSA-65 updated Agent #${agentId} policy on-chain`,
        signatureBytes: 3309,
        nonce: data.nonce,
        tx: data.tx,
      });
      setEditingAgentId(null);
      await fetchState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const createAgent = async () => {
    setBusyAction('create-agent');
    try {
      const res = await fetch('/api/demo/register-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: newLabel,
          perTxLimitXlm: Number(newPerTx),
          windowLimitXlm: Number(newWindow),
          initialDepositXlm: Number(newDeposit),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to register agent');
      setShowNewAgent(false);
      setSelectedAgentId(data.agentId);
      await fetchState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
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
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Deposit failed');
      await fetchState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const runAttack = async (
    vector: 'over_cap' | 'rogue_recipient' | 'while_frozen' | 'invoice_replay'
  ) => {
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

  const runPqWithdraw = async () => {
    setBusyAction('pq-withdraw');
    setPqResult(null);
    try {
      const res = await fetch('/api/demo/pq-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: selectedAgentId, amountXlm: 5 }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'PQ recovery withdraw failed');
      setPqResult({
        ok: true,
        customTitle: `ML-DSA-65 recovered 5 XLM from Agent #${selectedAgentId} to owner`,
        signatureBytes: 3309,
        nonce: data.nonce,
        tx: data.tx,
      });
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
      {/* Top Security Console Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hair)] bg-[#070b14]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-400/30 bg-sky-500/10 text-[var(--cyan)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-lg font-bold tracking-tight text-white">
                  BellVault
                </span>
                <span className="whitespace-nowrap rounded border border-sky-400/30 bg-[var(--cyan-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--cyan)]">
                  Stellar Protocol 30 · Bell
                </span>
              </div>
              <p className="text-xs text-[var(--ink-muted)]">
                Post-quantum muxed treasury & x402 guardrails for autonomous AI agents
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {state && (
              <>
                <a
                  href={state.contractExplorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-hash inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hair)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs text-slate-200 hover:border-[var(--cyan)]"
                >
                  <span>Contract {shortAddr(state.contractId, 6, 5)}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--cyan)]" />
                </a>

                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                    state.config.frozen
                      ? 'border-rose-500/40 bg-[var(--crimson-soft)] text-rose-300'
                      : 'border-emerald-500/40 bg-[var(--mint-soft)] text-emerald-300'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      state.config.frozen ? 'bg-[var(--crimson)]' : 'bg-[var(--mint)] animate-pulse'
                    }`}
                  />
                  {state.config.frozen ? 'Vault frozen (ML-DSA-65)' : 'Testnet live'}
                </span>
              </>
            )}

            <button
              onClick={fetchState}
              disabled={loading || busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hair)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[var(--border-bright)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Testnet
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pt-6">
        {error && (
          <div className="mb-5 flex items-center justify-between rounded-lg border border-rose-500/40 bg-[var(--crimson-soft)] px-4 py-3 text-xs text-rose-200">
            <span>
              <strong>Alert:</strong> {error}
            </span>
            <button onClick={() => setError(null)} className="underline">
              Dismiss
            </button>
          </div>
        )}

        {loading && !state ? (
          <div className="vault-panel flex h-72 items-center justify-center text-sm text-[var(--ink-muted)]">
            Syncing live Soroban contract state from Stellar Testnet...
          </div>
        ) : state ? (
          <>
            {state.staticFallback && (
              <div className="mb-5 rounded-lg border border-amber-500/30 bg-[var(--amber-soft)] px-4 py-2.5 text-xs text-amber-200">
                Viewing verified Testnet deployment snapshot. Start the local gateway (
                <code className="font-hash">npm run start:server</code>) to execute live Testnet
                transactions interactively.
              </div>
            )}

            {/* Signature Topology Banner + Live KPI Strip */}
            <section className="vault-panel mb-6 p-5">
              <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                    Zero-trust spending rails for autonomous AI agents
                  </h1>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                    Every agent hot key is caged inside one Soroban vault using{' '}
                    <span className="text-sky-300">CAP-0084 muxed sub-accounts (W...)</span>, enforced
                    on-chain during <span className="text-emerald-300">x402 micropayments</span>, and
                    governed by{' '}
                    <span className="text-amber-300">CAP-0087 FIPS 204 ML-DSA-65</span> post-quantum
                    signatures.
                  </p>

                  {/* 3-Node Protocol Architecture Strip */}
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px]">
                    <div className="vault-inset flex items-center gap-2 px-3 py-1.5">
                      <Cpu className="h-3.5 w-3.5 text-[var(--cyan)]" />
                      <span className="font-medium text-slate-200">Agent Hot Key</span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-dim)]" />
                    <div className="vault-inset flex items-center gap-2 border-sky-500/30 px-3 py-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[var(--mint)]" />
                      <span className="font-medium text-slate-200">
                        CAP-0084 W... Policy Engine
                      </span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-[var(--ink-dim)]" />
                    <div className="vault-inset flex items-center gap-2 border-amber-500/30 px-3 py-1.5">
                      <KeyRound className="h-3.5 w-3.5 text-[var(--amber)]" />
                      <span className="font-medium text-slate-200">
                        CAP-0087 ML-DSA-65 Root
                      </span>
                    </div>
                  </div>
                </div>

                {/* Balanced 2x2 Telemetry Grid */}
                <div className="grid grid-cols-2 gap-3 lg:col-span-5">
                  <div className="vault-inset p-3.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">Total deposited</div>
                    <div className="font-display tabular-nums mt-1 text-xl font-bold text-white">
                      {state.config.totalDepositedXlm.toFixed(1)} XLM
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--ink-dim)]">
                      Single Soroban reserve
                    </div>
                  </div>
                  <div className="vault-inset p-3.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">Settled via x402</div>
                    <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--mint)]">
                      {state.config.totalSpentXlm.toFixed(1)} XLM
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--ink-dim)]">
                      {state.config.paymentCount} verified{' '}
                      {state.config.paymentCount === 1 ? 'call' : 'calls'}
                    </div>
                  </div>
                  <div className="vault-inset p-3.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">Muxed sub-accounts</div>
                    <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--cyan)]">
                      {state.agents.length}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--ink-dim)]">
                      Isolated W... budgets
                    </div>
                  </div>
                  <div className="vault-inset p-3.5">
                    <div className="text-[11px] text-[var(--ink-muted)]">PQ governance nonce</div>
                    <div className="font-display tabular-nums mt-1 text-xl font-bold text-[var(--amber)]">
                      #{state.config.pqNonce}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--ink-dim)]">
                      ML-DSA-65 replay guard
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Symmetrical 2-Column Command Deck */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* LEFT 6 COLS: Virtual Agent Fleet + Live x402 Protocol Inspector */}
              <div className="space-y-6 lg:col-span-6">
                <section className="vault-panel p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-white">
                        CAP-0084 Virtual Agent Fleet
                      </h2>
                      <p className="text-xs text-[var(--ink-muted)]">
                        Click an agent to target x402 settlements, policy edits, or stress tests.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      onClick={() => setShowNewAgent((v) => !v)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-bright)] bg-[var(--bg-inset)] px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-[var(--bg-hover)] disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      New agent
                    </button>
                  </div>

                  {showNewAgent && (
                    <div className="vault-inset mb-4 space-y-3 border-sky-500/30 p-3.5 text-xs">
                      <div className="font-medium text-white">
                        Register & fund new CAP-0084 sub-account on Testnet
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <label className="block">
                          <span className="text-[11px] text-[var(--ink-muted)]">Label</span>
                          <input
                            value={newLabel}
                            onChange={(e) => setNewLabel(e.target.value)}
                            className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-void)] px-2 py-1 text-xs text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-[var(--ink-muted)]">Per-tx (XLM)</span>
                          <input
                            type="number"
                            value={newPerTx}
                            onChange={(e) => setNewPerTx(e.target.value)}
                            className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-void)] px-2 py-1 text-xs text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-[var(--ink-muted)]">Window (XLM)</span>
                          <input
                            type="number"
                            value={newWindow}
                            onChange={(e) => setNewWindow(e.target.value)}
                            className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-void)] px-2 py-1 text-xs text-white"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[11px] text-[var(--ink-muted)]">Deposit (XLM)</span>
                          <input
                            type="number"
                            value={newDeposit}
                            onChange={(e) => setNewDeposit(e.target.value)}
                            className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-void)] px-2 py-1 text-xs text-white"
                          />
                        </label>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowNewAgent(false)}
                          className="rounded px-2.5 py-1 text-[var(--ink-muted)] hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={createAgent}
                          disabled={busyAction !== null}
                          className="rounded bg-[var(--cyan)] px-3 py-1 font-medium text-slate-950 hover:bg-sky-300 disabled:opacity-50"
                        >
                          {busyAction === 'create-agent' ? 'Deploying...' : 'Deploy W... Agent'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {state.agents.map((agent) => {
                      const isSelected = agent.id === selectedAgent?.id;
                      const pct = Math.min(
                        100,
                        Math.round(
                          (agent.windowSpentXlm / Math.max(0.001, agent.windowLimitXlm)) * 100
                        )
                      );
                      const isEditing = editingAgentId === agent.id;
                      return (
                        <div
                          key={agent.id}
                          onClick={() => setSelectedAgentId(agent.id)}
                          className={`cursor-pointer rounded-lg border p-3.5 transition-colors ${
                            isSelected
                              ? 'border-[var(--cyan)] bg-sky-500/10'
                              : 'border-[var(--border-hair)] bg-[var(--bg-inset)] hover:border-[var(--border-bright)]'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display text-sm font-semibold text-white">
                                  #{agent.id} {agent.label}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                    agent.active
                                      ? 'bg-[var(--mint-soft)] text-emerald-300'
                                      : 'bg-[var(--crimson-soft)] text-rose-300'
                                  }`}
                                >
                                  {agent.active ? 'Active' : 'Paused'}
                                </span>
                                {agent.restrictRecipient && (
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
                                    Allowlist on
                                  </span>
                                )}
                              </div>

                              <div className="mt-1.5 flex items-center gap-1.5">
                                <code className="font-hash rounded border border-[var(--border-hair)] bg-[var(--bg-void)] px-1.5 py-0.5 text-[11px] text-[var(--cyan)]">
                                  {shortAddr(agent.muxedAddress, 12, 9)}
                                </code>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    copyValue(agent.muxedAddress);
                                  }}
                                  className="rounded p-1 text-[var(--ink-muted)] hover:text-white"
                                  title="Copy full CAP-0084 W... address"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                                {copiedText === agent.muxedAddress && (
                                  <span className="text-[11px] text-[var(--mint)]">Copied</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <div className="text-right">
                                <div className="font-display tabular-nums text-base font-bold text-white">
                                  {agent.balanceXlm.toFixed(2)} XLM
                                </div>
                                <div className="text-[11px] text-[var(--ink-muted)]">
                                  Max {agent.perTxLimitXlm} XLM / tx
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPolicyEditor(agent);
                                }}
                                disabled={!state.interactiveDemoReady || busyAction !== null}
                                title="Update limits or pause via ML-DSA-65"
                                className="rounded-md border border-[var(--border-hair)] bg-[var(--bg-void)] p-1.5 text-[var(--ink-muted)] hover:border-[var(--amber)] hover:text-[var(--amber)] disabled:opacity-40"
                              >
                                <SlidersHorizontal className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  runMuxedDeposit(agent.id, 10);
                                }}
                                disabled={!state.interactiveDemoReady || busyAction !== null}
                                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-bright)] bg-[var(--bg-void)] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-[var(--cyan)] hover:text-[var(--cyan)] disabled:opacity-40"
                              >
                                <Plus className="h-3 w-3" />
                                {busyAction === `deposit-${agent.id}` ? '...' : '+10 XLM'}
                              </button>
                            </div>
                          </div>

                          <div className="mt-2.5">
                            <div className="mb-1 flex justify-between text-[11px] text-[var(--ink-muted)]">
                              <span>
                                Window: {agent.windowSpentXlm.toFixed(2)} /{' '}
                                {agent.windowLimitXlm.toFixed(0)} XLM
                              </span>
                              <span>{agent.txCount} tx settled</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-void)]">
                              <div
                                className="h-full rounded-full bg-[var(--cyan)] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          {isEditing && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-3 rounded border border-amber-500/30 bg-[var(--bg-void)] p-3 text-xs"
                            >
                              <div className="mb-2 flex items-center justify-between text-amber-300">
                                <span className="font-medium">
                                  ML-DSA-65 On-Chain Policy Update
                                </span>
                                <label className="flex items-center gap-1.5 text-[11px] text-slate-200">
                                  <input
                                    type="checkbox"
                                    checked={policyActive}
                                    onChange={(e) => setPolicyActive(e.target.checked)}
                                  />
                                  Agent active
                                </label>
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <label>
                                  <span className="text-[11px] text-[var(--ink-muted)]">
                                    Per-tx cap (XLM)
                                  </span>
                                  <input
                                    type="number"
                                    value={policyPerTx}
                                    onChange={(e) => setPolicyPerTx(e.target.value)}
                                    className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-inset)] px-2 py-1 text-xs text-white"
                                  />
                                </label>
                                <label>
                                  <span className="text-[11px] text-[var(--ink-muted)]">
                                    Window cap (XLM)
                                  </span>
                                  <input
                                    type="number"
                                    value={policyWindow}
                                    onChange={(e) => setPolicyWindow(e.target.value)}
                                    className="mt-1 w-full rounded border border-[var(--border-hair)] bg-[var(--bg-inset)] px-2 py-1 text-xs text-white"
                                  />
                                </label>
                              </div>
                              <div className="mt-2.5 flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingAgentId(null)}
                                  className="px-2 py-1 text-[11px] text-[var(--ink-muted)]"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => savePolicy(agent.id)}
                                  disabled={busyAction !== null}
                                  className="rounded bg-[var(--amber)] px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                                >
                                  {busyAction === `policy-${agent.id}`
                                    ? 'Signing...'
                                    : 'Sign ML-DSA-65 & Save'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Live x402 Protocol Inspector */}
                <section className="vault-panel p-5">
                  <div className="mb-3">
                    <h2 className="font-display text-base font-semibold text-white">
                      Live x402 Settlement Inspector
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      Hits a real HTTP 402 paywall, settles via{' '}
                      <code className="font-hash text-sky-300">agent_pay</code> on Testnet, and
                      unlocks HTTP 200 data.
                    </p>
                  </div>

                  <div className="mb-4 flex flex-wrap items-center gap-2.5">
                    <div className="flex rounded-md border border-[var(--border-hair)] bg-[var(--bg-inset)] p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedTier('standard')}
                        className={`rounded px-2.5 py-1.5 font-medium ${
                          selectedTier === 'standard'
                            ? 'bg-[var(--bg-void)] text-white'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        Standard (1.5 XLM)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedTier('deep')}
                        className={`rounded px-2.5 py-1.5 font-medium ${
                          selectedTier === 'deep'
                            ? 'bg-[var(--bg-void)] text-white'
                            : 'text-[var(--ink-muted)]'
                        }`}
                      >
                        Deep PQ (3.5 XLM)
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={runX402Flow}
                      disabled={!state.interactiveDemoReady || busyAction !== null || !selectedAgent}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--cyan)] px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-40"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      {busyAction === 'x402'
                        ? 'Settling on Testnet...'
                        : `Run x402 as #${selectedAgent?.id ?? 101}`}
                    </button>
                  </div>

                  {x402Result && (
                    <div className="vault-inset p-3.5 text-xs">
                      {x402Result.blocked ? (
                        <div className="text-rose-300">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <ShieldAlert className="h-4 w-4" />
                            Rejected on-chain by BellVault guardrail
                          </div>
                          <p className="mt-1">{x402Result.contractError?.name}</p>
                        </div>
                      ) : x402Result.error ? (
                        <div className="text-rose-300">{x402Result.error}</div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="rounded border border-[var(--border-hair)] bg-[var(--bg-void)] p-2">
                              <div className="text-[10px] text-[var(--ink-muted)]">1. Challenge</div>
                              <div className="font-semibold text-[var(--amber)]">
                                HTTP {x402Result.step1HttpStatus}
                              </div>
                              <div className="font-hash text-[10px] text-slate-300">
                                {x402Result.step1Challenge?.amountXlm} XLM due
                              </div>
                            </div>
                            <div className="rounded border border-[var(--border-hair)] bg-[var(--bg-void)] p-2">
                              <div className="text-[10px] text-[var(--ink-muted)]">2. Ledger</div>
                              <div className="font-semibold text-[var(--cyan)]">
                                #{x402Result.step2Payment?.ledger}
                              </div>
                              <a
                                href={x402Result.step2Payment?.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-hash inline-flex items-center gap-1 text-[10px] text-sky-300 underline"
                              >
                                {shortAddr(x402Result.step2Payment?.txHash || '', 6, 4)}
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </div>
                            <div className="rounded border border-[var(--border-hair)] bg-[var(--bg-void)] p-2">
                              <div className="text-[10px] text-[var(--ink-muted)]">3. Verified</div>
                              <div className="font-semibold text-[var(--mint)]">
                                HTTP {x402Result.step3HttpStatus} OK
                              </div>
                              <div className="text-[10px] text-slate-300">Receipt on-chain</div>
                            </div>
                          </div>

                          <pre className="font-hash max-h-40 overflow-auto rounded border border-[var(--border-hair)] bg-[var(--bg-void)] p-2.5 text-[11px] leading-relaxed text-emerald-200">
                            {JSON.stringify(x402Result.step3Unlocked?.data, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* RIGHT 6 COLS: Adversarial Stress Lab + CAP-0087 Post-Quantum Module */}
              <div className="space-y-6 lg:col-span-6">
                {/* 4-Vector Adversarial & Stress Guardrail Lab */}
                <section className="vault-panel p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-[var(--crimson)]" />
                    <h2 className="font-display text-base font-semibold text-white">
                      Adversarial & Replay Guardrail Lab
                    </h2>
                  </div>
                  <p className="mb-4 text-xs text-[var(--ink-muted)]">
                    Fire real malicious calls from Agent #{selectedAgent?.id ?? 101} against Stellar
                    Testnet. Soroban traps and reverts unauthorized drains before any stroop moves.
                  </p>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => runAttack('over_cap')}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="vault-inset flex items-center justify-between px-3 py-2.5 text-left text-xs text-slate-200 hover:border-rose-500/50 hover:bg-[var(--crimson-soft)] disabled:opacity-40"
                    >
                      <span>25 XLM drain (&gt; per-tx cap)</span>
                      <span className="font-hash text-[11px] text-rose-300">
                        {busyAction === 'attack-over_cap' ? '...' : '#8'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAttack('rogue_recipient')}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="vault-inset flex items-center justify-between px-3 py-2.5 text-left text-xs text-slate-200 hover:border-rose-500/50 hover:bg-[var(--crimson-soft)] disabled:opacity-40"
                    >
                      <span>Divert to attacker wallet</span>
                      <span className="font-hash text-[11px] text-rose-300">
                        {busyAction === 'attack-rogue_recipient' ? '...' : '#10'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAttack('invoice_replay')}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="vault-inset flex items-center justify-between px-3 py-2.5 text-left text-xs text-slate-200 hover:border-rose-500/50 hover:bg-[var(--crimson-soft)] disabled:opacity-40"
                    >
                      <span>Replay paid x402 invoice</span>
                      <span className="font-hash text-[11px] text-rose-300">
                        {busyAction === 'attack-invoice_replay' ? '...' : '#15'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAttack('while_frozen')}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="vault-inset flex items-center justify-between px-3 py-2.5 text-left text-xs text-slate-200 hover:border-amber-500/50 hover:bg-[var(--amber-soft)] disabled:opacity-40"
                    >
                      <span>Pay during freeze / pause</span>
                      <span className="font-hash text-[11px] text-amber-300">
                        {busyAction === 'attack-while_frozen' ? '...' : '#3/#5'}
                      </span>
                    </button>
                  </div>

                  {attackResult && (
                    <div
                      className={`mt-4 rounded-lg border p-3.5 text-xs ${
                        attackResult.blocked
                          ? 'border-emerald-500/40 bg-[var(--mint-soft)] text-emerald-200'
                          : 'border-amber-500/40 bg-[var(--amber-soft)] text-amber-200'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        {attackResult.blocked ? (
                          <>
                            <CheckCircle2 className="h-4 w-4 text-[var(--mint)]" />
                            Attack blocked on-chain by Soroban
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="h-4 w-4 text-[var(--amber)]" />
                            Allowed under current policy
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-slate-200">{attackResult.scenario}</p>
                      {attackResult.contractError && (
                        <div className="font-hash mt-2 rounded bg-[var(--bg-void)] px-2.5 py-1.5 text-[11px] text-rose-300">
                          Error(Contract, #{attackResult.contractError.code ?? '?'}) —{' '}
                          {attackResult.contractError.name}
                        </div>
                      )}
                      {attackResult.error && (
                        <p className="mt-1 text-rose-300">{attackResult.error}</p>
                      )}
                    </div>
                  )}
                </section>

                {/* CAP-0087 Post-Quantum ML-DSA-65 Console */}
                <section className="vault-panel p-5">
                  <div className="mb-2 flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[var(--amber)]" />
                    <h2 className="font-display text-base font-semibold text-white">
                      CAP-0087 Post-Quantum Governance (ML-DSA-65)
                    </h2>
                  </div>
                  <p className="mb-3 text-xs text-[var(--ink-muted)]">
                    Emergency freeze and recovery are authorized by a live{' '}
                    <span className="text-slate-200">3,309-byte FIPS 204 ML-DSA-65</span> signature
                    checked natively by Stellar Protocol 30{' '}
                    <code className="font-hash text-sky-300">ml_dsa_65_verify</code>.
                  </p>

                  <div className="vault-inset mb-4 space-y-1.5 p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Scheme</span>
                      <span className="font-medium text-white">NIST FIPS 204 ML-DSA-65</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Domain context</span>
                      <span className="font-hash text-[11px] text-sky-300">{state.pqContext}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">On-chain public key</span>
                      <span className="font-hash text-[11px] text-slate-200">
                        {state.pqPublicKeyBytes} B ({state.pqPublicKeyPrefix.slice(0, 12)}...)
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ink-muted)]">Next PQ nonce</span>
                      <span className="font-hash font-semibold text-[var(--amber)]">
                        #{state.config.pqNonce}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {!state.config.frozen ? (
                      <button
                        type="button"
                        onClick={() => runPqFreeze(true, false)}
                        disabled={!state.interactiveDemoReady || busyAction !== null}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--crimson)] px-3 py-2 text-xs font-semibold text-white hover:bg-rose-600 disabled:opacity-40"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        {busyAction === 'pq-freeze' ? 'Signing...' : 'PQ Freeze'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => runPqFreeze(false, false)}
                        disabled={!state.interactiveDemoReady || busyAction !== null}
                        className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[var(--mint)] px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                      >
                        <Unlock className="h-3.5 w-3.5" />
                        {busyAction === 'pq-freeze' ? 'Signing...' : 'PQ Unfreeze'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => runPqFreeze(!state.config.frozen, true)}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-bright)] bg-[var(--bg-inset)] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-[var(--bg-hover)] disabled:opacity-40"
                    >
                      <Terminal className="h-3.5 w-3.5 text-[var(--cyan)]" />
                      {busyAction === 'pq-tamper' ? 'Testing...' : 'Tamper 1B Sig'}
                    </button>

                    <button
                      type="button"
                      onClick={runPqWithdraw}
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-amber-500/40 bg-[var(--amber-soft)] px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      {busyAction === 'pq-withdraw' ? 'Recovering...' : 'PQ Recover 5 XLM'}
                    </button>
                  </div>

                  {pqResult && (
                    <div
                      className={`mt-4 rounded-lg border p-3.5 text-xs ${
                        pqResult.ok
                          ? 'border-emerald-500/40 bg-[var(--mint-soft)] text-emerald-200'
                          : pqResult.rejectedByHost
                            ? 'border-sky-500/40 bg-[var(--cyan-soft)] text-sky-200'
                            : 'border-rose-500/40 bg-[var(--crimson-soft)] text-rose-200'
                      }`}
                    >
                      {pqResult.ok ? (
                        <div>
                          <div className="font-semibold">
                            {pqResult.customTitle ||
                              'ML-DSA-65 signature verified natively on Stellar Testnet'}
                          </div>
                          <div className="mt-1 text-slate-200">
                            {pqResult.signatureBytes}-byte signature accepted at nonce #
                            {pqResult.nonce}.
                          </div>
                          {pqResult.tx?.explorerUrl && (
                            <a
                              href={pqResult.tx.explorerUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-hash mt-1.5 inline-flex items-center gap-1 text-sky-300 underline"
                            >
                              View TX {shortAddr(pqResult.tx.txHash || '', 10, 8)}
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ) : pqResult.rejectedByHost ? (
                        <div>
                          <div className="font-semibold">
                            Protocol 30 validator trapped on tampered 3,309-byte signature
                          </div>
                          <div className="mt-1 text-slate-200">
                            1 byte flipped → <code className="font-hash">ml_dsa_65_verify</code>{' '}
                            aborted with <code className="font-hash">Error(Crypto, InvalidInput)</code>.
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

            {/* Bottom Verified Testnet Ledger */}
            <section className="vault-panel mt-6 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--cyan)]" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Verified Stellar Testnet Ledger
                  </h2>
                </div>
                <span className="text-xs text-[var(--ink-muted)]">
                  Live explorer links on stellar.expert/explorer/testnet
                </span>
              </div>

              {state.liveLog.length > 0 && (
                <div className="mb-4 divide-y divide-[var(--border-hair)] rounded-lg border border-[var(--border-hair)] bg-[var(--bg-inset)]">
                  {state.liveLog.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                    >
                      <div>
                        <span className="font-medium text-white">{item.title}</span>
                        <span className="ml-2 text-[var(--ink-muted)]">{item.detail}</span>
                      </div>
                      {item.explorerUrl && item.txHash && (
                        <a
                          href={item.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-hash inline-flex items-center gap-1 text-[var(--cyan)] hover:underline"
                        >
                          {shortAddr(item.txHash, 10, 8)}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-hair)] text-[var(--ink-muted)]">
                      <th className="py-2 pr-4 font-medium">Operation</th>
                      <th className="py-2 pr-4 font-medium">Ledger</th>
                      <th className="py-2 pr-4 font-medium">Testnet transaction hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-hair)]">
                    {state.genesisTransactions.map((tx) => (
                      <tr key={tx.txHash} className="hover:bg-[var(--bg-inset)]">
                        <td className="py-2 pr-4 font-medium text-slate-200">{tx.description}</td>
                        <td className="tabular-nums py-2 pr-4 text-[var(--ink-muted)]">
                          #{tx.ledger}
                        </td>
                        <td className="py-2 pr-4">
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-hash inline-flex items-center gap-1.5 text-[var(--cyan)] hover:underline"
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
