import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  LayoutDashboard,
  Lock,
  Menu,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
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

type NavPage = 'overview' | 'accounts' | 'payments' | 'security' | 'ledger';

const FRIENDLY_NAMES: Record<string, string> = {
  RESEARCH: 'Research Agent',
  DATA_API: 'Market Data Agent',
  COMPUTE: 'Compute Agent',
};

function agentDisplayName(label: string) {
  return FRIENDLY_NAMES[label] || label.replace(/_/g, ' ');
}

function shortAddr(addr: string, head = 6, tail = 5) {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

export default function App() {
  const [state, setState] = useState<VaultState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<NavPage>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedAgentId, setSelectedAgentId] = useState<number>(101);
  const [selectedTier, setSelectedTier] = useState<'standard' | 'deep'>('standard');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  const [x402Result, setX402Result] = useState<any>(null);
  const [attackResult, setAttackResult] = useState<any>(null);
  const [pqResult, setPqResult] = useState<any>(null);

  // Policy Editor state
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

  const navigate = (next: NavPage) => {
    setPage(next);
    setMobileMenuOpen(false);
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
      if (!res.ok) throw new Error(data.error || 'Policy update failed.');
      setPqResult({
        ok: true,
        customTitle: `Updated Agent #${agentId} spending rules on-chain`,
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
      if (!res.ok) throw new Error(data.error || 'Failed to register agent.');
      setShowNewAgent(false);
      setSelectedAgentId(data.agentId);
      await fetchState();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const runX402Flow = async (jumpToPayments = false) => {
    if (jumpToPayments) setPage('payments');
    setBusyAction('x402');
    setX402Result(null);
    setShowRawJson(false);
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
      if (!res.ok) throw new Error(data.error || 'Deposit failed.');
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
      if (!res.ok) throw new Error(data.error || 'Withdrawal failed.');
      setPqResult({
        ok: true,
        customTitle: `Recovered 5.00 XLM from #${selectedAgentId} back to owner wallet`,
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
  const availableTreasury = state
    ? state.agents.reduce((sum, a) => sum + a.balanceXlm, 0)
    : 0;
  const maxChartScale = state
    ? Math.max(
        60,
        Math.ceil(Math.max(...state.agents.map((a) => a.balanceXlm + a.totalSpentXlm)) / 20) * 20
      )
    : 60;

  const navItems: { id: NavPage; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'accounts', label: 'Agent Accounts', icon: Users },
    { id: 'payments', label: 'x402 Payments', icon: Zap },
    { id: 'security', label: 'Security & Freeze', icon: ShieldCheck },
    { id: 'ledger', label: 'On-Chain Ledger', icon: Activity },
  ];

  const brandMark = (
    <div className="flex items-center gap-2.5">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <rect x="2" y="2" width="20" height="20" rx="5" fill="#141414" />
        <rect x="6.5" y="7" width="11" height="10" rx="2" stroke="#FFFFFF" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="2" fill="#1D5FBF" />
      </svg>
      <span className="text-[15px] font-semibold tracking-tight text-[#0a0a0a]">BellVault</span>
    </div>
  );

  return (
    <div className="bv-shell">
      {/* Mobile Header */}
      <header className="bv-mobile-bar">
        {brandMark}
        <div className="flex items-center gap-2">
          {state && (
            <span className={`bv-pill ${state.config.frozen ? 'neg' : 'pos'}`}>
              {state.config.frozen ? 'Frozen' : 'Live'}
            </span>
          )}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open navigation menu'}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border)] bg-white text-[var(--text)]"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Mobile Full-Screen Nav Sheet */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 top-[52px] z-40 bg-[var(--ground)] p-4">
          <nav aria-label="Mobile navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={page === item.id ? 'page' : undefined}
                  onClick={() => navigate(item.id)}
                  className="bv-nav-item"
                >
                  <Icon className="h-4 w-4" strokeWidth={1.6} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      )}

      {/* Desktop Fixed Sidebar */}
      <aside className="bv-sidebar">
        <div className="mb-6 flex items-center justify-between px-2">{brandMark}</div>

        <nav aria-label="Primary navigation" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={page === item.id ? 'page' : undefined}
                onClick={() => navigate(item.id)}
                className="bv-nav-item"
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3 border-t border-[var(--border)] pt-4">
          {state && (
            <div className="px-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--muted)]">Network</span>
                <span className={`bv-pill ${state.config.frozen ? 'neg' : 'pos'}`}>
                  {state.config.frozen ? 'Frozen' : 'Stellar Testnet'}
                </span>
              </div>
              <a
                href={state.contractExplorerUrl}
                target="_blank"
                rel="noreferrer"
                className="font-mono-num mt-2 flex items-center justify-between text-xs text-[var(--muted)] hover:text-[var(--text)]"
              >
                <span>{shortAddr(state.contractId, 6, 5)}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </div>
          )}

          <button
            type="button"
            onClick={fetchState}
            disabled={loading || busyAction !== null}
            className="bv-btn-secondary w-full justify-center"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Testnet</span>
          </button>
        </div>
      </aside>

      {/* Fluid Main Canvas */}
      <main className="min-w-0 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-[1100px]">
          {error && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between rounded-md border border-[#f5c2c7] bg-[var(--pill-neg-bg)] px-4 py-3 text-sm text-[var(--pill-neg-ink)]"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="ml-4 text-xs font-medium underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading && !state ? (
            <div className="bv-panel flex h-72 items-center justify-center text-sm text-[var(--muted)]">
              Loading live balances from Stellar Testnet...
            </div>
          ) : state ? (
            <>
              {state.staticFallback && (
                <div className="mb-5 rounded-md border border-[#fde68a] bg-[var(--pill-warn-bg)] px-4 py-2.5 text-xs text-[var(--pill-warn-ink)]">
                  Read-only snapshot mode. Run{' '}
                  <code className="font-mono-num font-medium">npm run start:server</code> locally to
                  execute live Testnet transactions.
                </div>
              )}

              {/* ======================= OVERVIEW PAGE ======================= */}
              {page === 'overview' && (
                <div className="space-y-4">
                  {/* Title Row + Single Primary Action */}
                  <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
                    <div>
                      <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
                        Treasury Overview
                      </h1>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        {state.config.frozen
                          ? 'Emergency freeze is active. All agent spending is halted on-chain.'
                          : 'AI agent spending is protected by on-chain caps and a post-quantum kill switch.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!state.interactiveDemoReady || busyAction !== null}
                        onClick={() => runPqFreeze(!state.config.frozen, false)}
                        className="bv-btn-secondary"
                      >
                        {state.config.frozen ? (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>{busyAction === 'pq-freeze' ? 'Signing...' : 'Unfreeze Vault'}</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3.5 w-3.5" />
                            <span>{busyAction === 'pq-freeze' ? 'Signing...' : 'Freeze Vault'}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={!state.interactiveDemoReady || busyAction !== null}
                        onClick={() => runX402Flow(true)}
                        className="bv-btn-primary"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>Pay via x402</span>
                      </button>
                    </div>
                  </div>

                  {/* Unified Divided 4-Column KPI Strip */}
                  <dl className="bv-kpis m-0">
                    <div className="bv-kpi">
                      <dt className="text-xs font-medium text-[var(--muted)]">Available Treasury</dt>
                      <dd className="kpi-val m-0 mt-1.5 text-[28px] font-bold leading-tight text-[var(--text)]">
                        {availableTreasury.toFixed(2)}{' '}
                        <span className="text-sm font-normal text-[var(--muted)]">XLM</span>
                      </dd>
                    </div>
                    <div className="bv-kpi">
                      <dt className="text-xs font-medium text-[var(--muted)]">Total Deposited</dt>
                      <dd className="kpi-val m-0 mt-1.5 text-[28px] font-bold leading-tight text-[var(--text)]">
                        {state.config.totalDepositedXlm.toFixed(2)}{' '}
                        <span className="text-sm font-normal text-[var(--muted)]">XLM</span>
                      </dd>
                    </div>
                    <div className="bv-kpi">
                      <dt className="text-xs font-medium text-[var(--muted)]">Settled via x402</dt>
                      <dd className="kpi-val m-0 mt-1.5 text-[28px] font-bold leading-tight text-[var(--text)]">
                        {state.config.totalSpentXlm.toFixed(2)}{' '}
                        <span className="text-sm font-normal text-[var(--muted)]">XLM</span>
                      </dd>
                    </div>
                    <div className="bv-kpi">
                      <dt className="text-xs font-medium text-[var(--muted)]">Verified Calls</dt>
                      <dd className="kpi-val m-0 mt-1.5 flex items-center gap-2 text-[28px] font-bold leading-tight text-[var(--text)]">
                        <span>{state.config.paymentCount}</span>
                        <span className={`bv-pill ${state.config.frozen ? 'neg' : 'pos'}`}>
                          {state.config.frozen ? 'Frozen' : 'Protected'}
                        </span>
                      </dd>
                    </div>
                  </dl>

                  {/* Balanced 12-Col Row: 8-Col Chart | 4-Col Virtual Accounts */}
                  <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
                    {/* Real Y-Scaled SVG Bar Chart (Achromatic Ledger Rule: #1D5FBF data hue) */}
                    <section className="bv-panel flex flex-col justify-between p-5 lg:col-span-8">
                      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold text-[var(--text)]">
                            Agent Budgets &amp; Spend
                          </h2>
                          <p className="text-xs text-[var(--muted)]">
                            Remaining allocation vs. settled API spend per sub-account
                          </p>
                        </div>

                        <div className="flex items-center gap-4 text-xs text-[var(--muted)]">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-xs bg-[#1d5fbf]" />
                            <span>Available</span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-xs bg-[#141414]" />
                            <span>Spent</span>
                          </span>
                        </div>
                      </div>

                      <div className="w-full">
                        <svg
                          viewBox="0 0 640 226"
                          role="img"
                          aria-label="Bar chart of available balance and spent XLM per agent with Y-axis scale"
                          className="h-auto w-full"
                        >
                          {/* Y-Axis gridlines & labels */}
                          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                            const y = 175 - t * 145;
                            const val = Math.round(t * maxChartScale);
                            return (
                              <g key={t}>
                                <line
                                  x1="48"
                                  y1={y}
                                  x2="624"
                                  y2={y}
                                  stroke="#eef0f4"
                                  strokeWidth="1"
                                />
                                <text
                                  x="40"
                                  y={y + 4}
                                  textAnchor="end"
                                  fontSize="12"
                                  fill="#5b616e"
                                  className="num"
                                >
                                  {val}
                                </text>
                              </g>
                            );
                          })}
                          <text x="12" y="18" fontSize="12" fill="#5b616e">
                            XLM
                          </text>

                          {/* Bars per Agent */}
                          {state.agents.map((agent, i) => {
                            const count = state.agents.length;
                            const plotW = 556;
                            const groupW = plotW / Math.max(1, count);
                            const cx = 60 + groupW * i + groupW / 2;
                            const barW = Math.min(44, groupW * 0.26);

                            const availH = Math.max(
                              2,
                              (agent.balanceXlm / maxChartScale) * 145
                            );
                            const hasSpent = agent.totalSpentXlm > 0;
                            const spentH = hasSpent
                              ? Math.max(4, (agent.totalSpentXlm / maxChartScale) * 145)
                              : 2;

                            return (
                              <g
                                key={agent.id}
                                role="button"
                                tabIndex={0}
                                aria-label={`Inspect ${agentDisplayName(agent.label)}: ${agent.balanceXlm.toFixed(1)} XLM available, ${agent.totalSpentXlm.toFixed(1)} XLM spent`}
                                onClick={() => {
                                  setSelectedAgentId(agent.id);
                                  navigate('accounts');
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedAgentId(agent.id);
                                    navigate('accounts');
                                  }
                                }}
                                style={{ cursor: 'pointer' }}
                              >
                                <title>
                                  {agentDisplayName(agent.label)} — Available:{' '}
                                  {agent.balanceXlm.toFixed(2)} XLM | Spent:{' '}
                                  {agent.totalSpentXlm.toFixed(2)} XLM
                                </title>
                                <rect
                                  x={cx - barW - 3}
                                  y={175 - availH}
                                  width={barW}
                                  height={availH}
                                  rx="3"
                                  fill="#1d5fbf"
                                />
                                <rect
                                  x={cx + 3}
                                  y={175 - spentH}
                                  width={barW}
                                  height={spentH}
                                  rx={hasSpent ? '3' : '1'}
                                  fill={hasSpent ? '#141414' : '#e2e5ec'}
                                />
                                <text
                                  x={cx}
                                  y="198"
                                  textAnchor="middle"
                                  fontSize="13"
                                  fontWeight="500"
                                  fill="#0a0a0a"
                                >
                                  {agentDisplayName(agent.label)}
                                </text>
                                <text
                                  x={cx}
                                  y="215"
                                  textAnchor="middle"
                                  fontSize="12"
                                  fill="#5b616e"
                                  className="num"
                                >
                                  {agent.balanceXlm.toFixed(1)} XLM left
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    </section>

                    {/* Pinned Right Column: Virtual Accounts Tree */}
                    <aside className="bv-panel flex flex-col overflow-hidden lg:col-span-4">
                      <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                        <h2 className="text-base font-semibold text-[var(--text)]">
                          Virtual Accounts
                        </h2>
                        <span className="text-xs text-[var(--muted)]">
                          {state.agents.length} total
                        </span>
                      </div>

                      <div className="flex-1 divide-y divide-[var(--rule)]">
                        {state.agents.map((agent) => (
                          <div key={agent.id} className="px-5 py-3.5">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="font-medium text-[var(--text)]">
                                {agentDisplayName(agent.label)}
                              </span>
                              <span className="num font-semibold text-[var(--text)]">
                                {agent.balanceXlm.toFixed(2)} XLM
                              </span>
                            </div>
                            <div className="mt-1 flex items-center justify-between text-xs text-[var(--muted)]">
                              <span>
                                Cap: {agent.perTxLimitXlm} XLM/tx ·{' '}
                                {agent.active ? 'Active' : 'Paused'}
                              </span>
                              <span className="num">
                                {agent.windowSpentXlm.toFixed(1)}/{agent.windowLimitXlm} used
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="border-t border-[var(--border)] bg-[var(--raised)] px-5 py-3">
                        <button
                          type="button"
                          onClick={() => navigate('accounts')}
                          className="inline-flex w-full items-center justify-between text-xs font-medium text-[var(--text)] hover:underline"
                        >
                          <span>Manage limits, fund, or add agents</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </aside>
                  </div>

                  {/* Full-Width Recent Ledger Table */}
                  <section className="bv-panel overflow-hidden">
                    <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                      <h2 className="text-base font-semibold text-[var(--text)]">
                        Recent Ledger Activity
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigate('ledger')}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text)] hover:underline"
                      >
                        <span>View all</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="bv-table-wrap hidden sm:block">
                      <table className="bv-table">
                        <thead>
                          <tr>
                            <th>Operation</th>
                            <th>Status</th>
                            <th className="n">Ledger</th>
                            <th className="n">Proof</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.genesisTransactions.slice(-6).reverse().map((tx) => (
                            <tr key={tx.txHash}>
                              <td className="font-medium text-[var(--text)]">{tx.description}</td>
                              <td>
                                <span className="bv-pill pos">Settled</span>
                              </td>
                              <td className="n font-mono-num text-xs text-[var(--muted)]">
                                #{tx.ledger}
                              </td>
                              <td className="n">
                                <a
                                  href={tx.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono-num inline-flex items-center gap-1 text-xs text-[#1d5fbf] hover:underline"
                                >
                                  <span>{shortAddr(tx.txHash, 6, 4)}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y divide-[var(--rule)] sm:hidden">
                      {state.genesisTransactions.slice(-6).reverse().map((tx) => (
                        <div key={tx.txHash} className="space-y-2 px-4 py-3">
                          <div className="text-sm font-medium text-[var(--text)]">
                            {tx.description}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="bv-pill pos">Settled</span>
                            <div className="flex items-center gap-3">
                              <span className="font-mono-num text-[var(--muted)]">
                                #{tx.ledger}
                              </span>
                              <a
                                href={tx.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono-num inline-flex items-center gap-1 text-[#1d5fbf] hover:underline"
                              >
                                <span>{shortAddr(tx.txHash, 6, 4)}</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* ======================= AGENT ACCOUNTS PAGE ======================= */}
              {page === 'accounts' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
                    <div>
                      <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
                        Virtual Agent Accounts
                      </h1>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        Each sub-account maps to an isolated Stellar CAP-0084 muxed address (
                        <code className="font-mono-num text-xs">W...</code>) inside one vault.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!state.interactiveDemoReady || busyAction !== null}
                      onClick={() => setShowNewAgent((v) => !v)}
                      className="bv-btn-primary"
                    >
                      <Plus className="h-4 w-4" />
                      <span>New Agent Account</span>
                    </button>
                  </div>

                  {showNewAgent && (
                    <div className="bv-panel p-5">
                      <div className="mb-3 text-sm font-semibold text-[var(--text)]">
                        Create &amp; Fund Virtual Sub-Account on Stellar Testnet
                      </div>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <label className="block text-xs">
                          <span className="font-medium text-[var(--muted)]">Account Name</span>
                          <input
                            value={newLabel}
                            onChange={(e) => setNewLabel(e.target.value)}
                            className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-medium text-[var(--muted)]">Per-Tx Cap (XLM)</span>
                          <input
                            type="number"
                            value={newPerTx}
                            onChange={(e) => setNewPerTx(e.target.value)}
                            className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-medium text-[var(--muted)]">Window Cap (XLM)</span>
                          <input
                            type="number"
                            value={newWindow}
                            onChange={(e) => setNewWindow(e.target.value)}
                            className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                          />
                        </label>
                        <label className="block text-xs">
                          <span className="font-medium text-[var(--muted)]">Initial Fund (XLM)</span>
                          <input
                            type="number"
                            value={newDeposit}
                            onChange={(e) => setNewDeposit(e.target.value)}
                            className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                          />
                        </label>
                      </div>
                      <div className="mt-4 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowNewAgent(false)}
                          className="bv-btn-secondary"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={createAgent}
                          disabled={busyAction !== null}
                          className="bv-btn-primary"
                        >
                          {busyAction === 'create-agent' ? 'Deploying...' : 'Create & Fund'}
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="bv-panel overflow-hidden">
                    <div className="bv-table-wrap">
                      <table className="bv-table">
                        <thead>
                          <tr>
                            <th>Agent</th>
                            <th>Status</th>
                            <th>Muxed Address</th>
                            <th className="n">Per-Tx Cap</th>
                            <th className="n">Window Usage</th>
                            <th className="n">Balance</th>
                            <th className="n">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.agents.map((agent) => (
                            <tr key={agent.id}>
                              <td>
                                <div className="font-medium text-[var(--text)]">
                                  {agentDisplayName(agent.label)}
                                </div>
                                <div className="text-xs text-[var(--muted)]">
                                  ID #{agent.id} ·{' '}
                                  {agent.restrictRecipient ? 'Merchant allowlist' : 'Open scope'}
                                </div>
                              </td>
                              <td>
                                <span className={`bv-pill ${agent.active ? 'pos' : 'neg'}`}>
                                  {agent.active ? 'Active' : 'Paused'}
                                </span>
                              </td>
                              <td>
                                <div className="flex items-center gap-1.5">
                                  <code className="font-mono-num text-xs text-[var(--muted)]">
                                    {shortAddr(agent.muxedAddress, 8, 6)}
                                  </code>
                                  <button
                                    type="button"
                                    aria-label={`Copy address for ${agent.label}`}
                                    onClick={() => copyValue(agent.muxedAddress)}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-[var(--border)] bg-[var(--raised)] text-[var(--muted)] hover:text-[var(--text)]"
                                  >
                                    {copiedText === agent.muxedAddress ? (
                                      <Check className="h-3.5 w-3.5 text-[var(--positive)]" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              </td>
                              <td className="n num text-[var(--text)]">
                                {agent.perTxLimitXlm.toFixed(1)} XLM
                              </td>
                              <td className="n num text-[var(--muted)]">
                                {agent.windowSpentXlm.toFixed(1)} / {agent.windowLimitXlm} XLM
                              </td>
                              <td className="n num font-bold text-[var(--text)]">
                                {agent.balanceXlm.toFixed(2)} XLM
                              </td>
                              <td className="n">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openPolicyEditor(agent)}
                                    disabled={!state.interactiveDemoReady || busyAction !== null}
                                    className="bv-btn-secondary h-8 px-2.5 text-xs"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                    <span>Limits</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => runMuxedDeposit(agent.id, 10)}
                                    disabled={!state.interactiveDemoReady || busyAction !== null}
                                    className="bv-btn-secondary h-8 px-2.5 text-xs"
                                  >
                                    <Plus className="h-3.5 w-3.5" />
                                    <span>
                                      {busyAction === `deposit-${agent.id}` ? '...' : '10 XLM'}
                                    </span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {editingAgentId !== null && (
                      <div className="border-t border-[var(--border)] bg-[var(--raised)] p-5">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[var(--text)]">
                            Edit Limits for Agent #{editingAgentId} (Signed via ML-DSA-65)
                          </span>
                          <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)]">
                            <input
                              type="checkbox"
                              checked={policyActive}
                              onChange={(e) => setPolicyActive(e.target.checked)}
                            />
                            Agent active
                          </label>
                        </div>
                        <div className="grid max-w-md grid-cols-2 gap-3">
                          <label className="text-xs">
                            <span className="font-medium text-[var(--muted)]">Per-Tx Cap (XLM)</span>
                            <input
                              type="number"
                              value={policyPerTx}
                              onChange={(e) => setPolicyPerTx(e.target.value)}
                              className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                            />
                          </label>
                          <label className="text-xs">
                            <span className="font-medium text-[var(--muted)]">Window Cap (XLM)</span>
                            <input
                              type="number"
                              value={policyWindow}
                              onChange={(e) => setPolicyWindow(e.target.value)}
                              className="mt-1 h-9 w-full rounded-md border border-[var(--control)] bg-white px-2.5 text-sm"
                            />
                          </label>
                        </div>
                        <div className="mt-4 flex gap-2">
                          <button
                            type="button"
                            onClick={() => savePolicy(editingAgentId)}
                            disabled={busyAction !== null}
                            className="bv-btn-primary"
                          >
                            {busyAction === `policy-${editingAgentId}`
                              ? 'Signing ML-DSA-65...'
                              : 'Save On-Chain'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAgentId(null)}
                            className="bv-btn-secondary"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ======================= X402 PAYMENTS PAGE ======================= */}
              {page === 'payments' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
                    <div>
                      <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
                        x402 API Payments
                      </h1>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        Execute a real HTTP 402 paywall challenge, settle on Stellar Testnet, and
                        receive the verified API payload.
                      </p>
                    </div>
                  </div>

                  <div className="bv-panel p-5">
                    <div className="flex flex-wrap items-end gap-4">
                      <label className="block text-xs">
                        <span className="font-medium text-[var(--muted)]">Paying Agent</span>
                        <select
                          value={selectedAgentId}
                          onChange={(e) => setSelectedAgentId(Number(e.target.value))}
                          className="mt-1 block h-9 rounded-md border border-[var(--control)] bg-white px-3 text-sm text-[var(--text)]"
                        >
                          {state.agents.map((a) => (
                            <option key={a.id} value={a.id}>
                              #{a.id} {agentDisplayName(a.label)} ({a.balanceXlm.toFixed(2)} XLM)
                            </option>
                          ))}
                        </select>
                      </label>

                      <div className="text-xs">
                        <span className="block font-medium text-[var(--muted)]">API Feed Tier</span>
                        <div className="mt-1 inline-flex rounded-md border border-[var(--control)] bg-[var(--raised)] p-0.5">
                          <button
                            type="button"
                            onClick={() => setSelectedTier('standard')}
                            className={`h-8 rounded border px-3 text-xs font-medium ${
                              selectedTier === 'standard'
                                ? 'border-[var(--border)] bg-white text-[var(--text)]'
                                : 'border-transparent text-[var(--muted)]'
                            }`}
                          >
                            Standard (1.5 XLM)
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTier('deep')}
                            className={`h-8 rounded border px-3 text-xs font-medium ${
                              selectedTier === 'deep'
                                ? 'border-[var(--border)] bg-white text-[var(--text)]'
                                : 'border-transparent text-[var(--muted)]'
                            }`}
                          >
                            Deep Feed (3.5 XLM)
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => runX402Flow(false)}
                        disabled={!state.interactiveDemoReady || busyAction !== null}
                        className="bv-btn-primary"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>
                          {busyAction === 'x402' ? 'Settling on Stellar...' : 'Execute x402 Call'}
                        </span>
                      </button>
                    </div>

                    <div aria-live="polite" className="mt-5 border-t border-[var(--border)] pt-5">
                      {x402Result ? (
                        x402Result.blocked ? (
                          <div className="rounded-md border border-[#f5c2c7] bg-[var(--pill-neg-bg)] p-4 text-sm text-[var(--pill-neg-ink)]">
                            <div className="flex items-center gap-2 font-semibold">
                              <ShieldAlert className="h-4 w-4" />
                              Payment blocked on-chain by vault policy
                            </div>
                            <p className="mt-1 text-xs">{x402Result.contractError?.name}</p>
                          </div>
                        ) : x402Result.error ? (
                          <div className="rounded-md border border-[#f5c2c7] bg-[var(--pill-neg-bg)] p-4 text-sm text-[var(--pill-neg-ink)]">
                            {x402Result.error}
                          </div>
                        ) : (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <div className="rounded-md border border-[var(--border)] bg-[var(--raised)] p-3.5">
                                <div className="text-xs text-[var(--muted)]">1. API Response</div>
                                <div className="mt-1 text-base font-semibold text-[var(--warning)]">
                                  HTTP {x402Result.step1HttpStatus} Payment Required
                                </div>
                                <div className="num mt-0.5 text-xs text-[var(--muted)]">
                                  Invoice: {x402Result.step1Challenge?.amountXlm} XLM
                                </div>
                              </div>

                              <div className="rounded-md border border-[var(--border)] bg-[var(--raised)] p-3.5">
                                <div className="text-xs text-[var(--muted)]">
                                  2. Stellar Settlement
                                </div>
                                <div className="num mt-1 text-base font-semibold text-[var(--text)]">
                                  Ledger #{x402Result.step2Payment?.ledger}
                                </div>
                                <a
                                  href={x402Result.step2Payment?.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono-num mt-0.5 inline-flex items-center gap-1 text-xs text-[#1d5fbf] hover:underline"
                                >
                                  <span>{shortAddr(x402Result.step2Payment?.txHash || '', 8, 6)}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                              </div>

                              <div className="rounded-md border border-[var(--border)] bg-[var(--raised)] p-3.5">
                                <div className="text-xs text-[var(--muted)]">3. Verified API Response</div>
                                <div className="mt-1 text-base font-semibold text-[var(--positive)]">
                                  HTTP {x402Result.step3HttpStatus} OK
                                </div>
                                <div className="mt-0.5 text-xs text-[var(--muted)]">
                                  On-chain receipt verified
                                </div>
                              </div>
                            </div>

                            <div>
                              <button
                                type="button"
                                onClick={() => setShowRawJson((v) => !v)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--text)]"
                              >
                                {showRawJson ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                                <span>{showRawJson ? 'Hide API payload' : 'Inspect unlocked payload'}</span>
                              </button>

                              {showRawJson && (
                                <pre className="font-mono-num mt-2 max-h-56 overflow-auto rounded-md border border-[var(--border)] bg-[var(--raised)] p-3.5 text-xs text-[var(--text)]">
                                  {JSON.stringify(x402Result.step3Unlocked?.data, null, 2)}
                                </pre>
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <p className="text-sm text-[var(--muted)]">
                          Select an agent and click <strong>Execute x402 Call</strong> to observe a
                          live HTTP 402 settlement on Stellar Testnet.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ======================= SECURITY & FREEZE PAGE ======================= */}
              {page === 'security' && (
                <div className="space-y-6">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
                      Security &amp; Post-Quantum Controls
                    </h1>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Test on-chain spending guardrails against simulated attacks, or freeze the
                      treasury using NIST FIPS 204 ML-DSA-65 signatures.
                    </p>
                  </div>

                  {/* Settings-style 2-column row 1: Adversarial Tests */}
                  <div className="grid grid-cols-1 gap-6 border-t border-[var(--border)] pt-6 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                      <h2 className="text-base font-semibold text-[var(--text)]">
                        Spending Guardrail Stress Lab
                      </h2>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        Fires unauthorized transactions from{' '}
                        <strong>{agentDisplayName(selectedAgent?.label || 'RESEARCH')}</strong>{' '}
                        straight to Stellar Testnet to prove Soroban rejects them before funds move.
                      </p>
                    </div>

                    <div className="bv-panel p-5 lg:col-span-8">
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => runAttack('over_cap')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary h-11 justify-between px-3.5"
                        >
                          <span>Single-call 25 XLM drain</span>
                          <span className="bv-pill neg">
                            {busyAction === 'attack-over_cap' ? '...' : 'Error #8'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('rogue_recipient')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary h-11 justify-between px-3.5"
                        >
                          <span>Transfer to unapproved wallet</span>
                          <span className="bv-pill neg">
                            {busyAction === 'attack-rogue_recipient' ? '...' : 'Error #10'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('invoice_replay')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary h-11 justify-between px-3.5"
                        >
                          <span>Replay paid x402 invoice</span>
                          <span className="bv-pill neg">
                            {busyAction === 'attack-invoice_replay' ? '...' : 'Error #15'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => runAttack('while_frozen')}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary h-11 justify-between px-3.5"
                        >
                          <span>Attempt payment while frozen</span>
                          <span className="bv-pill warn">
                            {busyAction === 'attack-while_frozen' ? '...' : 'Error #3'}
                          </span>
                        </button>
                      </div>

                      {attackResult && (
                        <div
                          aria-live="polite"
                          className="mt-4 rounded-md border border-[var(--border)] bg-[var(--raised)] p-4 text-xs"
                        >
                          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
                            {attackResult.blocked ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 text-[var(--positive)]" />
                                <span>Blocked on-chain by Stellar Soroban</span>
                              </>
                            ) : (
                              <>
                                <ShieldAlert className="h-4 w-4 text-[var(--warning)]" />
                                <span>Transaction permitted under current policy</span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-[var(--muted)]">{attackResult.scenario}</p>
                          {attackResult.contractError && (
                            <div className="font-mono-num mt-2 text-xs text-[var(--negative)]">
                              Error(Contract, #{attackResult.contractError.code ?? '?'}) —{' '}
                              {attackResult.contractError.name}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Settings-style 2-column row 2: Post-Quantum Root Authority */}
                  <div className="grid grid-cols-1 gap-6 border-t border-[var(--border)] pt-6 lg:grid-cols-12">
                    <div className="lg:col-span-4">
                      <h2 className="text-base font-semibold text-[var(--text)]">
                        Post-Quantum Root Lock
                      </h2>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        High-privilege vault freezes and fund recovery require a 3,309-byte FIPS 204
                        ML-DSA-65 signature checked natively by Stellar Protocol 30 validators.
                      </p>
                      <dl className="mt-3 space-y-1 text-xs text-[var(--muted)]">
                        <div className="flex justify-between">
                          <dt>Key Size</dt>
                          <dd className="font-mono-num text-[var(--text)]">
                            {state.pqPublicKeyBytes} bytes
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt>Replay Nonce</dt>
                          <dd className="font-mono-num text-[var(--text)]">
                            #{state.config.pqNonce}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="bv-panel p-5 lg:col-span-8">
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() => runPqFreeze(!state.config.frozen, false)}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-primary"
                        >
                          {state.config.frozen ? (
                            <>
                              <ShieldCheck className="h-3.5 w-3.5" />
                              <span>
                                {busyAction === 'pq-freeze' ? 'Signing...' : 'Unfreeze Vault'}
                              </span>
                            </>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              <span>
                                {busyAction === 'pq-freeze' ? 'Signing...' : 'Freeze All Spending'}
                              </span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => runPqFreeze(!state.config.frozen, true)}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>
                            {busyAction === 'pq-tamper'
                              ? 'Verifying...'
                              : 'Test Tampered Signature'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={runPqWithdraw}
                          disabled={!state.interactiveDemoReady || busyAction !== null}
                          className="bv-btn-secondary"
                        >
                          <ArrowDownToLine className="h-3.5 w-3.5" />
                          <span>
                            {busyAction === 'pq-withdraw'
                              ? 'Recovering...'
                              : 'Recover 5 XLM to Owner'}
                          </span>
                        </button>
                      </div>

                      {pqResult && (
                        <div
                          aria-live="polite"
                          className="mt-4 rounded-md border border-[var(--border)] bg-[var(--raised)] p-4 text-xs"
                        >
                          {pqResult.ok ? (
                            <div>
                              <div className="font-semibold text-[var(--positive)]">
                                {pqResult.customTitle ||
                                  'ML-DSA-65 signature verified natively on Stellar Testnet'}
                              </div>
                              <p className="mt-1 text-[var(--muted)]">
                                {pqResult.signatureBytes}-byte signature verified at nonce #
                                {pqResult.nonce}.
                              </p>
                              {pqResult.tx?.explorerUrl && (
                                <a
                                  href={pqResult.tx.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono-num mt-1.5 inline-flex items-center gap-1 text-[#1d5fbf] hover:underline"
                                >
                                  <span>{shortAddr(pqResult.tx.txHash || '', 10, 8)}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                          ) : pqResult.rejectedByHost ? (
                            <div>
                              <div className="font-semibold text-[var(--text)]">
                                Validator rejected 1-byte tampered 3,309-byte signature
                              </div>
                              <p className="mt-1 text-[var(--muted)]">
                                Soroban <code className="font-mono-num">ml_dsa_65_verify</code>{' '}
                                aborted before state changed.
                              </p>
                            </div>
                          ) : (
                            <div className="text-[var(--negative)]">{pqResult.error}</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ======================= LEDGER PAGE ======================= */}
              {page === 'ledger' && (
                <div className="space-y-4">
                  <div>
                    <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">
                      Verified On-Chain Ledger
                    </h1>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Every transaction settled by BellVault on Stellar Testnet.
                    </p>
                  </div>

                  {state.liveLog.length > 0 && (
                    <section className="bv-panel overflow-hidden">
                      <div className="border-b border-[var(--border)] px-5 py-3 text-sm font-semibold">
                        Current Session Actions
                      </div>
                      <div className="divide-y divide-[var(--rule)]">
                        {state.liveLog.map((item) => (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                          >
                            <div>
                              <span className="font-medium text-[var(--text)]">{item.title}</span>
                              <span className="ml-2 text-[var(--muted)]">{item.detail}</span>
                            </div>
                            {item.explorerUrl && item.txHash && (
                              <a
                                href={item.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono-num inline-flex items-center gap-1 text-[#1d5fbf] hover:underline"
                              >
                                <span>{shortAddr(item.txHash, 8, 6)}</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="bv-panel overflow-hidden">
                    <div className="bv-table-wrap hidden sm:block">
                      <table className="bv-table">
                        <thead>
                          <tr>
                            <th>Operation</th>
                            <th>Status</th>
                            <th className="n">Ledger</th>
                            <th className="n">Explorer</th>
                          </tr>
                        </thead>
                        <tbody>
                          {state.genesisTransactions.map((tx) => (
                            <tr key={tx.txHash}>
                              <td className="font-medium text-[var(--text)]">{tx.description}</td>
                              <td>
                                <span className="bv-pill pos">Confirmed</span>
                              </td>
                              <td className="n font-mono-num text-xs text-[var(--muted)]">
                                #{tx.ledger}
                              </td>
                              <td className="n">
                                <a
                                  href={tx.explorerUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="font-mono-num inline-flex items-center gap-1 text-xs text-[#1d5fbf] hover:underline"
                                >
                                  <span>{shortAddr(tx.txHash, 10, 8)}</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                </a>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="divide-y divide-[var(--rule)] sm:hidden">
                      {state.genesisTransactions.map((tx) => (
                        <div key={tx.txHash} className="space-y-2 px-4 py-3">
                          <div className="text-sm font-medium text-[var(--text)]">
                            {tx.description}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="bv-pill pos">Confirmed</span>
                            <div className="flex items-center gap-3">
                              <span className="font-mono-num text-[var(--muted)]">
                                #{tx.ledger}
                              </span>
                              <a
                                href={tx.explorerUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="font-mono-num inline-flex items-center gap-1 text-[#1d5fbf] hover:underline"
                              >
                                <span>{shortAddr(tx.txHash, 8, 6)}</span>
                                <ArrowUpRight className="h-3.5 w-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
