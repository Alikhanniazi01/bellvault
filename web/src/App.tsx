import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  CheckCircle2,
  Copy,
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

type WorkbenchTab = 'x402' | 'attacks' | 'quantum';

const AGENT_COLORS = ['#4da3ff', '#30d158', '#ffd60a', '#bf5af2', '#ff9f0a'];

function shortAddr(addr: string, head = 7, tail = 5) {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

export default function App() {
  const [state, setState] = useState<VaultState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState<number>(101);
  const [selectedTier, setSelectedTier] = useState<'standard' | 'deep'>('standard');
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('x402');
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
        if (!mRes.ok) throw new Error('Unable to reach BellVault gateway or manifest.');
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
        setError(err.message || 'Unable to reach BellVault gateway.');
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
      if (!res.ok) throw new Error(data.error || 'Policy update rejected by Soroban.');
      setPqResult({
        ok: true,
        customTitle: `ML-DSA-65 updated Agent #${agentId} limits on-chain`,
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
      if (!res.ok) throw new Error(data.error || 'Failed to register agent sub-account.');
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
      if (!res.ok) throw new Error(data.error || 'Muxed deposit failed.');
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
      if (!res.ok) throw new Error(data.error || 'Recovery withdrawal failed.');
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
  const totalAgentBalance = state
    ? state.agents.reduce((sum, a) => sum + a.balanceXlm, 0)
    : 0;
  const totalAllocationScale = Math.max(
    1,
    totalAgentBalance + (state?.config.totalSpentXlm || 0)
  );

  return (
    <div className="min-h-screen pb-16">
      {/* Functional Layer: Apple Liquid Glass Floating Toolbar */}
      <header className="glass-bar sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-text)]"
            >
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-bold text-white">BellVault</span>
                <span className="whitespace-nowrap text-xs font-medium text-[var(--label-3)]">
                  Stellar Protocol 30
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {state && (
              <>
                <a
                  href={state.contractExplorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Inspect BellVault smart contract on Stellar Expert"
                  className="font-hash inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--bg-fill)] px-3 py-1.5 text-xs text-[var(--label-2)] hover:text-white"
                >
                  <span>{shortAddr(state.contractId, 6, 5)}</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                </a>

                <span
                  aria-live="polite"
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-lg bg-[var(--bg-fill)] px-3 py-1.5 text-xs font-medium ${
                    state.config.frozen ? 'text-[var(--red)]' : 'text-[var(--green)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      state.config.frozen ? 'bg-[var(--red)]' : 'bg-[var(--green)]'
                    }`}
                  />
                  {state.config.frozen ? 'Vault frozen' : 'Testnet live'}
                </span>
              </>
            )}

            <button
              type="button"
              onClick={fetchState}
              disabled={loading || busyAction !== null}
              aria-label="Sync live Stellar Testnet state"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--bg-fill)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {error && (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between rounded-xl border border-red-500/40 bg-[var(--bg-cell)] px-4 py-3 text-sm text-[var(--red)]"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="ml-4 text-xs font-medium text-white underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {loading && !state ? (
          <div className="grouped-card flex h-72 items-center justify-center text-sm text-[var(--label-2)]">
            Connecting to Stellar Testnet...
          </div>
        ) : state ? (
          <>
            {state.staticFallback && (
              <div className="grouped-card mb-5 px-4 py-3 text-sm text-[var(--amber)]">
                Viewing verified Testnet snapshot. Run{' '}
                <code className="font-hash text-white">npm run start:server</code> locally to send
                live transactions.
              </div>
            )}

            {/* Overview Card: Screen's Question + Type-First KPIs + Signature Allocation SVG */}
            <section className="grouped-card mb-6 p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
                <div className="max-w-xl">
                  <h1 className="font-display text-2xl font-bold text-white sm:text-[28px]">
                    {state.config.frozen
                      ? 'Emergency freeze active — all agent payments halted'
                      : 'AI agent budgets protected on Stellar'}
                  </h1>
                  <p className="mt-2 text-sm text-[var(--label-2)]">
                    Each agent gets an isolated sub-account with strict per-transaction and rolling
                    spend limits, plus a post-quantum emergency kill switch verified on-chain.
                  </p>
                </div>

                {/* Type-first KPI row (Apple/taste-skill: no icon tiles, crisp tabular numerals) */}
                <dl className="grid shrink-0 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4 lg:border-l lg:border-[var(--separator)] lg:pl-6">
                  <div>
                    <dt className="text-xs text-[var(--label-3)]">Deposited</dt>
                    <dd className="font-display tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-white">
                      {state.config.totalDepositedXlm.toFixed(1)} XLM
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--label-3)]">x402 settled</dt>
                    <dd className="font-display tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[var(--green)]">
                      {state.config.totalSpentXlm.toFixed(1)} XLM
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--label-3)]">Active agents</dt>
                    <dd className="font-display tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-white">
                      {state.agents.filter((a) => a.active).length} / {state.agents.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--label-3)]">PQ nonce</dt>
                    <dd className="font-display tabular-nums mt-1 whitespace-nowrap text-xl font-bold text-[var(--accent-text)]">
                      #{state.config.pqNonce}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Signature Treasury Allocation SVG Bar */}
              <div className="mt-6 border-t border-[var(--separator)] pt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[var(--label-2)]">
                    Treasury budget allocation ({totalAgentBalance.toFixed(1)} XLM available across{' '}
                    {state.agents.length} CAP-0084 sub-accounts)
                  </span>
                  <div className="flex flex-wrap items-center gap-4">
                    {state.agents.map((a, idx) => (
                      <span key={a.id} className="inline-flex items-center gap-1.5 text-[var(--label-2)]">
                        <span
                          className="h-2.5 w-2.5 rounded-sm"
                          style={{ backgroundColor: AGENT_COLORS[idx % AGENT_COLORS.length] }}
                        />
                        <span>
                          #{a.id} {a.label} ({a.balanceXlm.toFixed(1)} XLM)
                        </span>
                      </span>
                    ))}
                    <span className="inline-flex items-center gap-1.5 text-[var(--label-3)]">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#3a3a3c]" />
                      <span>Spent ({state.config.totalSpentXlm.toFixed(1)} XLM)</span>
                    </span>
                  </div>
                </div>

                <svg
                  role="img"
                  aria-label="Treasury allocation bar showing agent balances and x402 spent share"
                  viewBox="0 0 1000 14"
                  preserveAspectRatio="none"
                  className="h-3.5 w-full overflow-hidden rounded-full bg-[#2c2c2e]"
                >
                  {(() => {
                    let x = 0;
                    const rects = state.agents.map((a, idx) => {
                      const w = (a.balanceXlm / totalAllocationScale) * 1000;
                      const node = (
                        <rect
                          key={a.id}
                          x={x}
                          y={0}
                          width={Math.max(0, w)}
                          height={14}
                          fill={AGENT_COLORS[idx % AGENT_COLORS.length]}
                        />
                      );
                      x += w;
                      return node;
                    });
                    const spentW = (state.config.totalSpentXlm / totalAllocationScale) * 1000;
                    rects.push(
                      <rect key="spent" x={x} y={0} width={Math.max(0, spentW)} height={14} fill="#3a3a3c" />
                    );
                    return rects;
                  })()}
                </svg>
              </div>
            </section>

            {/* Primary 2-Column Workspace */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* LEFT 6 COLS: Apple Grouped List of Virtual Agent Sub-Accounts */}
              <section className="grouped-card min-w-0 overflow-hidden lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-white">
                      Virtual Agent Accounts
                    </h2>
                    <p className="text-xs text-[var(--label-3)]">
                      Select an account to test x402 payments or guardrails
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!state.interactiveDemoReady || busyAction !== null}
                    onClick={() => setShowNewAgent((v) => !v)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--bg-fill)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                    New agent
                  </button>
                </div>

                {showNewAgent && (
                  <div className="grouped-row bg-[var(--bg-elevated)]/40 px-5 py-4 text-xs">
                    <div className="mb-3 font-medium text-white">
                      Create new CAP-0084 sub-account on Stellar Testnet
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <label className="block">
                        <span className="text-[var(--label-3)]">Label</span>
                        <input
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                          className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-black px-2.5 py-1.5 text-sm text-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[var(--label-3)]">Per-tx XLM</span>
                        <input
                          type="number"
                          value={newPerTx}
                          onChange={(e) => setNewPerTx(e.target.value)}
                          className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-black px-2.5 py-1.5 text-sm text-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[var(--label-3)]">Window XLM</span>
                        <input
                          type="number"
                          value={newWindow}
                          onChange={(e) => setNewWindow(e.target.value)}
                          className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-black px-2.5 py-1.5 text-sm text-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[var(--label-3)]">Deposit XLM</span>
                        <input
                          type="number"
                          value={newDeposit}
                          onChange={(e) => setNewDeposit(e.target.value)}
                          className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-black px-2.5 py-1.5 text-sm text-white"
                        />
                      </label>
                    </div>
                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNewAgent(false)}
                        className="min-h-[36px] rounded-lg px-3 py-1.5 text-xs text-[var(--label-2)] hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={createAgent}
                        disabled={busyAction !== null}
                        className="min-h-[36px] rounded-lg bg-[var(--accent-fill)] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-50"
                      >
                        {busyAction === 'create-agent' ? 'Deploying...' : 'Create & Fund'}
                      </button>
                    </div>
                  </div>
                )}

                <div>
                  {state.agents.map((agent, idx) => {
                    const isSelected = agent.id === selectedAgent?.id;
                    const pct = Math.min(
                      100,
                      Math.round(
                        (agent.windowSpentXlm / Math.max(0.001, agent.windowLimitXlm)) * 100
                      )
                    );
                    const isEditing = editingAgentId === agent.id;
                    const dotColor = AGENT_COLORS[idx % AGENT_COLORS.length];

                    return (
                      <div
                        key={agent.id}
                        className={`grouped-row px-5 py-4 transition-colors ${
                          isSelected ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedAgentId(agent.id)}
                            className="flex-1 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span className="font-display text-base font-semibold text-white">
                                #{agent.id} {agent.label}
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  agent.active ? 'text-[var(--green)]' : 'text-[var(--red)]'
                                }`}
                              >
                                {agent.active ? 'Active' : 'Paused'}
                              </span>
                              {isSelected && (
                                <span className="text-xs font-medium text-[var(--accent-text)]">
                                  Selected
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--label-3)]">
                              <span className="font-hash text-[var(--label-2)]">
                                {shortAddr(agent.muxedAddress, 8, 6)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="whitespace-nowrap">
                                Max {agent.perTxLimitXlm} XLM/tx
                              </span>
                            </div>
                          </button>

                          <div className="flex items-center gap-2">
                            <div className="mr-1 text-right">
                              <div className="font-display tabular-nums text-base font-bold text-white">
                                {agent.balanceXlm.toFixed(2)} XLM
                              </div>
                              <div className="text-xs text-[var(--label-3)]">
                                {agent.txCount} {agent.txCount === 1 ? 'payment' : 'payments'}
                              </div>
                            </div>

                            <button
                              type="button"
                              aria-label={`Copy muxed address for Agent #${agent.id}`}
                              onClick={() => copyValue(agent.muxedAddress)}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg bg-[var(--bg-fill)] text-[var(--label-2)] hover:bg-[var(--bg-elevated)] hover:text-white"
                            >
                              {copiedText === agent.muxedAddress ? (
                                <CheckCircle2 className="h-4 w-4 text-[var(--green)]" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              aria-label={`Edit spending limits for Agent #${agent.id}`}
                              onClick={() => openPolicyEditor(agent)}
                              disabled={!state.interactiveDemoReady || busyAction !== null}
                              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg bg-[var(--bg-fill)] text-[var(--label-2)] hover:bg-[var(--bg-elevated)] hover:text-white disabled:opacity-40"
                            >
                              <SlidersHorizontal className="h-4 w-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => runMuxedDeposit(agent.id, 10)}
                              disabled={!state.interactiveDemoReady || busyAction !== null}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[var(--bg-fill)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              {busyAction === `deposit-${agent.id}` ? '...' : '10 XLM'}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3">
                          <div className="mb-1 flex justify-between text-xs text-[var(--label-3)]">
                            <span>
                              Window budget: {agent.windowSpentXlm.toFixed(2)} /{' '}
                              {agent.windowLimitXlm.toFixed(0)} XLM
                            </span>
                            <span>{agent.restrictRecipient ? 'Merchant locked' : 'Open scope'}</span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{ width: `${pct}%`, backgroundColor: dotColor }}
                            />
                          </div>
                        </div>

                        {isEditing && (
                          <div className="mt-4 rounded-xl border border-[var(--separator)] bg-black/60 p-4 text-xs">
                            <div className="mb-3 flex items-center justify-between">
                              <span className="font-medium text-white">
                                Update limits via ML-DSA-65 signature
                              </span>
                              <label className="flex items-center gap-2 text-[var(--label-2)]">
                                <input
                                  type="checkbox"
                                  checked={policyActive}
                                  onChange={(e) => setPolicyActive(e.target.checked)}
                                />
                                Active
                              </label>
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                              <label>
                                <span className="text-[var(--label-3)]">Per-tx cap (XLM)</span>
                                <input
                                  type="number"
                                  value={policyPerTx}
                                  onChange={(e) => setPolicyPerTx(e.target.value)}
                                  className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-[var(--bg-cell)] px-2.5 py-1.5 text-sm text-white"
                                />
                              </label>
                              <label>
                                <span className="text-[var(--label-3)]">Window cap (XLM)</span>
                                <input
                                  type="number"
                                  value={policyWindow}
                                  onChange={(e) => setPolicyWindow(e.target.value)}
                                  className="mt-1 min-h-[36px] w-full rounded-lg border border-[var(--separator)] bg-[var(--bg-cell)] px-2.5 py-1.5 text-sm text-white"
                                />
                              </label>
                            </div>
                            <div className="mt-3 flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingAgentId(null)}
                                className="min-h-[36px] rounded-lg px-3 py-1.5 text-[var(--label-2)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => savePolicy(agent.id)}
                                disabled={busyAction !== null}
                                className="min-h-[36px] rounded-lg bg-[var(--accent-fill)] px-3.5 py-1.5 font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-50"
                              >
                                {busyAction === `policy-${agent.id}`
                                  ? 'Signing...'
                                  : 'Sign & Save'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* RIGHT 6 COLS: Apple Segmented Workbench */}
              <section className="grouped-card flex min-w-0 flex-col overflow-hidden p-5 sm:p-6 lg:col-span-6">
                {/* Apple Segmented Control */}
                <div
                  role="tablist"
                  aria-label="Vault operations"
                  className="mb-5 grid grid-cols-3 rounded-xl bg-black p-1"
                >
                  {(
                    [
                      ['x402', 'Pay via x402'],
                      ['attacks', 'Stress & Attacks'],
                      ['quantum', 'Quantum Root'],
                    ] as const
                  ).map(([id, label]) => {
                    const selected = activeTab === id;
                    return (
                      <button
                        key={id}
                        role="tab"
                        aria-selected={selected}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold ${
                          selected
                            ? 'bg-[var(--bg-elevated)] text-white'
                            : 'text-[var(--label-3)] hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: Live x402 Settlement */}
                {activeTab === 'x402' && (
                  <div className="flex flex-1 flex-col justify-between space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        Live x402 API Payment
                      </h2>
                      <p className="mt-1 text-sm text-[var(--label-2)]">
                        Requests a paid API endpoint, receives HTTP 402, settles from Agent #
                        {selectedAgent?.id ?? 101} on Stellar Testnet, and unlocks the data.
                      </p>

                      <div className="mt-4 flex flex-wrap items-center gap-3">
                        <div className="inline-flex rounded-lg bg-black p-1 text-xs">
                          <button
                            type="button"
                            onClick={() => setSelectedTier('standard')}
                            className={`min-h-[34px] rounded-md px-3 py-1.5 font-medium ${
                              selectedTier === 'standard'
                                ? 'bg-[var(--bg-elevated)] text-white'
                                : 'text-[var(--label-3)] hover:text-white'
                            }`}
                          >
                            Standard (1.5 XLM)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTier('deep')}
                            className={`min-h-[34px] rounded-md px-3 py-1.5 font-medium ${
                              selectedTier === 'deep'
                                ? 'bg-[var(--bg-elevated)] text-white'
                                : 'text-[var(--label-3)] hover:text-white'
                            }`}
                          >
                            Deep Feed (3.5 XLM)
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={runX402Flow}
                          disabled={
                            !state.interactiveDemoReady || busyAction !== null || !selectedAgent
                          }
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[var(--accent-fill)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-fill-hover)] disabled:opacity-40"
                        >
                          <Zap className="h-4 w-4" />
                          {busyAction === 'x402'
                            ? 'Settling on Testnet...'
                            : `Pay via x402 (#${selectedAgent?.id ?? 101})`}
                        </button>
                      </div>
                    </div>

                    <div aria-live="polite" className="min-h-[210px]">
                      {x402Result ? (
                        x402Result.blocked ? (
                          <div className="rounded-xl border border-red-500/40 bg-black/50 p-4 text-sm text-[var(--red)]">
                            <div className="flex items-center gap-2 font-semibold">
                              <ShieldAlert className="h-4 w-4" />
                              Blocked on-chain by BellVault policy
                            </div>
                            <p className="mt-1 text-xs text-[var(--label-2)]">
                              {x402Result.contractError?.name}
                            </p>
                          </div>
                        ) : x402Result.error ? (
                          <div className="rounded-xl border border-red-500/40 bg-black/50 p-4 text-sm text-[var(--red)]">
                            {x402Result.error}
                          </div>
                        ) : (
                          <div className="space-y-3 rounded-xl border border-[var(--separator)] bg-black/50 p-4 text-xs">
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              <div className="rounded-lg bg-[var(--bg-cell)] p-2.5">
                                <div className="text-[var(--label-3)]">1. Challenge</div>
                                <div className="mt-0.5 font-semibold text-[var(--amber)]">
                                  HTTP {x402Result.step1HttpStatus}
                                </div>
                                <div className="font-hash text-[var(--label-2)]">
                                  {x402Result.step1Challenge?.amountXlm} XLM due
                                </div>
                              </div>
                              <div className="rounded-lg bg-[var(--bg-cell)] p-2.5">
                                <div className="text-[var(--label-3)]">2. Stellar Ledger</div>
                                <div className="mt-0.5 font-semibold text-white">
                                  #{x402Result.step2Payment?.ledger}
                                </div>
                                <a
                                  href={x402Result.step2Payment?.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-hash inline-flex items-center gap-1 text-[var(--accent-text)] underline"
                                >
                                  {shortAddr(x402Result.step2Payment?.txHash || '', 6, 4)}
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              </div>
                              <div className="rounded-lg bg-[var(--bg-cell)] p-2.5">
                                <div className="text-[var(--label-3)]">3. Verified</div>
                                <div className="mt-0.5 font-semibold text-[var(--green)]">
                                  HTTP {x402Result.step3HttpStatus} OK
                                </div>
                                <div className="text-[var(--label-2)]">Receipt on-chain</div>
                              </div>
                            </div>

                            <pre className="font-hash max-h-40 max-w-full overflow-auto rounded-lg bg-[var(--bg-cell)] p-3 text-xs leading-relaxed text-[var(--label-2)]">
                              {JSON.stringify(x402Result.step3Unlocked?.data, null, 2)}
                            </pre>
                          </div>
                        )
                      ) : (
                        <div className="flex h-full min-h-[210px] items-center justify-center rounded-xl border border-dashed border-[var(--separator)] px-6 text-center text-xs text-[var(--label-3)]">
                          Click &ldquo;Pay via x402&rdquo; to execute a real 3-step HTTP 402 →
                          Stellar Testnet → HTTP 200 settlement.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: Adversarial & Replay Stress Lab */}
                {activeTab === 'attacks' && (
                  <div className="flex flex-1 flex-col justify-between space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        Adversarial Guardrail Stress Tests
                      </h2>
                      <p className="mt-1 text-sm text-[var(--label-2)]">
                        Simulate compromised calls from Agent #{selectedAgent?.id ?? 101} directly
                        against Stellar Testnet. Soroban rejects every violation on-chain.
                      </p>

                      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => runAttack('over_cap')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--bg-fill)] px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <span>25 XLM single-call drain</span>
                          <span className="font-hash text-[var(--red)]">
                            {busyAction === 'attack-over_cap' ? '...' : 'Error #8'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('rogue_recipient')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--bg-fill)] px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <span>Divert to attacker wallet</span>
                          <span className="font-hash text-[var(--red)]">
                            {busyAction === 'attack-rogue_recipient' ? '...' : 'Error #10'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('invoice_replay')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--bg-fill)] px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <span>Replay settled invoice</span>
                          <span className="font-hash text-[var(--red)]">
                            {busyAction === 'attack-invoice_replay' ? '...' : 'Error #15'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('while_frozen')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="flex min-h-[44px] items-center justify-between rounded-xl bg-[var(--bg-fill)] px-3.5 py-2.5 text-left text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <span>Pay while vault frozen</span>
                          <span className="font-hash text-[var(--amber)]">
                            {busyAction === 'attack-while_frozen' ? '...' : 'Error #3'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div aria-live="polite" className="min-h-[160px]">
                      {attackResult ? (
                        <div className="rounded-xl border border-[var(--separator)] bg-black/50 p-4 text-xs">
                          <div
                            className={`flex items-center gap-2 text-sm font-semibold ${
                              attackResult.blocked ? 'text-[var(--green)]' : 'text-[var(--amber)]'
                            }`}
                          >
                            {attackResult.blocked ? (
                              <>
                                <CheckCircle2 className="h-4 w-4" />
                                Attack blocked on-chain by Soroban
                              </>
                            ) : (
                              <>
                                <ShieldAlert className="h-4 w-4" />
                                Call permitted under current policy
                              </>
                            )}
                          </div>
                          <p className="mt-1.5 text-sm text-[var(--label-2)]">
                            {attackResult.scenario}
                          </p>
                          {attackResult.contractError && (
                            <div className="font-hash mt-3 rounded-lg bg-[var(--bg-cell)] px-3 py-2 text-xs text-[var(--red)]">
                              Error(Contract, #{attackResult.contractError.code ?? '?'}) —{' '}
                              {attackResult.contractError.name}
                            </div>
                          )}
                          {attackResult.error && (
                            <p className="mt-2 text-[var(--red)]">{attackResult.error}</p>
                          )}
                        </div>
                      ) : (
                        <div className="flex h-full min-h-[160px] items-center justify-center rounded-xl border border-dashed border-[var(--separator)] px-6 text-center text-xs text-[var(--label-3)]">
                          Choose any attack vector above to prove Stellar Testnet rejects unauthorized
                          drains before any funds move.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: CAP-0087 Post-Quantum Governance */}
                {activeTab === 'quantum' && (
                  <div className="flex flex-1 flex-col justify-between space-y-4">
                    <div>
                      <h2 className="font-display text-lg font-semibold text-white">
                        Post-Quantum Root Governance (CAP-0087)
                      </h2>
                      <p className="mt-1 text-sm text-[var(--label-2)]">
                        Emergency freeze and recovery require a live 3,309-byte FIPS 204 ML-DSA-65
                        signature verified natively by Stellar Protocol 30 validators.
                      </p>

                      <dl className="mt-4 space-y-2 rounded-xl bg-black/50 p-3.5 text-xs">
                        <div className="flex justify-between">
                          <dt className="text-[var(--label-3)]">Algorithm</dt>
                          <dd className="font-medium text-white">NIST FIPS 204 ML-DSA-65</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[var(--label-3)]">Domain context</dt>
                          <dd className="font-hash text-[var(--accent-text)]">{state.pqContext}</dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-[var(--label-3)]">Public key</dt>
                          <dd className="font-hash text-[var(--label-2)]">
                            {state.pqPublicKeyBytes} B ({state.pqPublicKeyPrefix.slice(0, 12)}...)
                          </dd>
                        </div>
                      </dl>

                      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        {!state.config.frozen ? (
                          <button
                            type="button"
                            onClick={() => runPqFreeze(true, false)}
                            disabled={!state.interactiveDemoReady || busyAction !== null}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--red-fill)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-40"
                          >
                            <Lock className="h-4 w-4" />
                            {busyAction === 'pq-freeze' ? 'Signing...' : 'PQ Freeze'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => runPqFreeze(false, false)}
                            disabled={!state.interactiveDemoReady || busyAction !== null}
                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--green)] px-3 py-2 text-xs font-semibold text-black hover:opacity-90 disabled:opacity-40"
                          >
                            <Unlock className="h-4 w-4" />
                            {busyAction === 'pq-freeze' ? 'Signing...' : 'PQ Unfreeze'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => runPqFreeze(!state.config.frozen, true)}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-fill)] px-3 py-2 text-xs font-medium text-white hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <Terminal className="h-4 w-4 text-[var(--accent-text)]" />
                          {busyAction === 'pq-tamper' ? 'Testing...' : 'Tamper 1B Sig'}
                        </button>

                        <button
                          type="button"
                          onClick={runPqWithdraw}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-[var(--bg-fill)] px-3 py-2 text-xs font-medium text-[var(--amber)] hover:bg-[var(--bg-elevated)] disabled:opacity-40"
                        >
                          <ArrowDownToLine className="h-4 w-4" />
                          {busyAction === 'pq-withdraw' ? 'Recovering...' : 'Recover 5 XLM'}
                        </button>
                      </div>
                    </div>

                    <div aria-live="polite" className="min-h-[120px]">
                      {pqResult ? (
                        <div className="rounded-xl border border-[var(--separator)] bg-black/50 p-4 text-xs">
                          {pqResult.ok ? (
                            <div>
                              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--green)]">
                                <KeyRound className="h-4 w-4" />
                                {pqResult.customTitle ||
                                  'ML-DSA-65 signature verified natively on Stellar Testnet'}
                              </div>
                              <p className="mt-1 text-[var(--label-2)]">
                                {pqResult.signatureBytes}-byte FIPS 204 signature accepted at nonce #
                                {pqResult.nonce}.
                              </p>
                              {pqResult.tx?.explorerUrl && (
                                <a
                                  href={pqResult.tx.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-hash mt-2 inline-flex items-center gap-1 text-[var(--accent-text)] underline"
                                >
                                  View TX {shortAddr(pqResult.tx.txHash || '', 10, 8)}
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                          ) : pqResult.rejectedByHost ? (
                            <div>
                              <div className="text-sm font-semibold text-[var(--accent-text)]">
                                Validator trapped on tampered 3,309-byte signature
                              </div>
                              <p className="mt-1 text-[var(--label-2)]">
                                Flipped 1 byte → <code className="font-hash">ml_dsa_65_verify</code>{' '}
                                aborted with{' '}
                                <code className="font-hash">Error(Crypto, InvalidInput)</code>.
                              </p>
                            </div>
                          ) : (
                            <div className="text-[var(--red)]">{pqResult.error}</div>
                          )}
                        </div>
                      ) : (
                        <div className="flex h-full min-h-[120px] items-center justify-center rounded-xl border border-dashed border-[var(--separator)] px-6 text-center text-xs text-[var(--label-3)]">
                          Freeze the vault, test a tampered post-quantum signature, or recover 5 XLM
                          even while frozen.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </section>
            </div>

            {/* Bottom Verified On-Chain Ledger */}
            <section className="grouped-card mt-6 min-w-0 overflow-hidden p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-[var(--accent-text)]" />
                  <h2 className="font-display text-base font-semibold text-white">
                    Verified Stellar Testnet Ledger
                  </h2>
                </div>
                <span className="text-xs text-[var(--label-3)]">
                  Live explorer links on stellar.expert/explorer/testnet
                </span>
              </div>

              {state.liveLog.length > 0 && (
                <div className="mb-4 rounded-xl border border-[var(--separator)] bg-black/50">
                  {state.liveLog.slice(0, 6).map((item) => (
                    <div
                      key={item.id}
                      className="grouped-row flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-white">{item.title}</span>
                        <span className="ml-2 text-[var(--label-3)]">{item.detail}</span>
                      </div>
                      {item.explorerUrl && item.txHash && (
                        <a
                          href={item.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-hash inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"
                        >
                          {shortAddr(item.txHash, 10, 8)}
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--separator)] text-[var(--label-3)]">
                      <th className="py-2.5 pr-4 font-medium">Operation</th>
                      <th className="py-2.5 pr-4 text-right font-medium">Ledger</th>
                      <th className="py-2.5 pl-4 text-right font-medium">Transaction hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.genesisTransactions.map((tx) => (
                      <tr key={tx.txHash} className="border-b border-[var(--separator)] last:border-b-0">
                        <td className="py-2.5 pr-4 font-medium text-[var(--label-2)]">
                          {tx.description}
                        </td>
                        <td className="tabular-nums py-2.5 pr-4 text-right text-[var(--label-3)]">
                          #{tx.ledger}
                        </td>
                        <td className="py-2.5 pl-4 text-right">
                          <a
                            href={tx.explorerUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-hash inline-flex items-center gap-1.5 text-[var(--accent-text)] hover:underline"
                          >
                            {shortAddr(tx.txHash, 10, 8)}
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
