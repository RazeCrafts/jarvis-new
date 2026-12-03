import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Laptop,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { jarvisApi, type ProviderCheckResult } from '../client/api';
import type {
  DesktopPairingRecord,
  ProviderStatus,
  RoutingMode,
  RoutingRule,
  RoutingTaskType,
  UsageRecord,
  UserSettings,
} from '../shared/types';

interface ConnectionsViewProps {
  settings: UserSettings;
  providers: ProviderStatus[];
  usage: UsageRecord[];
  pairings: DesktopPairingRecord[];
  onRefreshConnections: () => Promise<void>;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onCreatePairing: (deviceName: string, caps: string[]) => Promise<string>;
  onDeletePairing: (id: string) => Promise<void>;
}

const CAPABILITY_OPTIONS = [
  { id: 'read_only_diagnostics', label: 'System diagnostics (read-only)' },
  { id: 'workspace_files', label: 'Authorized workspace folder access' },
  { id: 'app_launcher', label: 'Approved application launching' },
  { id: 'clipboard_context', label: 'Explicit clipboard sharing' },
];

const CUSTOM_CAPABILITY_CHOICES = [
  { id: 'fast', label: 'Fast chat' },
  { id: 'reasoning', label: 'Deep reasoning' },
  { id: 'coding', label: 'Coding' },
  { id: 'writing', label: 'Writing' },
  { id: 'search', label: 'Web / Search' },
];

export function ConnectionsView({
  settings,
  providers,
  usage,
  pairings,
  onRefreshConnections,
  onUpdateSettings,
  onCreatePairing,
  onDeletePairing,
}: ConnectionsViewProps) {
  const [testingId, setTestingId] = useState<string | null>(null);
  const [discoveringId, setDiscoveringId] = useState<string | null>(null);
  const [selectedModels, setSelectedModels] = useState<Record<string, string>>({});
  const [discoveredModels, setDiscoveredModels] = useState<Record<string, string[]>>({});
  const [checkResults, setCheckResults] = useState<Record<string, ProviderCheckResult>>({});
  const [copiedEnvId, setCopiedEnvId] = useState<string | null>(null);

  const [providerFilter, setProviderFilter] = useState<'all' | 'ready' | 'unconfigured'>('all');
  const [providerSearch, setProviderSearch] = useState('');

  // Custom provider form (references env var NAME only — never accepts API key values)
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customFormat, setCustomFormat] = useState<'openai' | 'anthropic' | 'gemini'>('openai');
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [customDefaultModel, setCustomDefaultModel] = useState('');
  const [customExtraModels, setCustomExtraModels] = useState('');
  const [customEnvVar, setCustomEnvVar] = useState('CUSTOM_LLM_API_KEY');
  const [customRequiresKey, setCustomRequiresKey] = useState(true);
  const [customSpeedTier, setCustomSpeedTier] = useState<'fast' | 'balanced' | 'deep'>('balanced');
  const [customCaps, setCustomCaps] = useState<string[]>(['reasoning', 'coding']);
  const [customBusy, setCustomBusy] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  // Desktop pairing state
  const [deviceName, setDeviceName] = useState('');
  const [selectedCaps, setSelectedCaps] = useState<string[]>([
    'read_only_diagnostics',
    'workspace_files',
  ]);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const aiProviders = useMemo(
    () => providers.filter((p) => p.id !== 'windows-agent'),
    [providers],
  );
  const readyAiProviders = useMemo(
    () => aiProviders.filter((p) => p.configured),
    [aiProviders],
  );

  // Per-provider real telemetry from usage ledger
  const providerStats = useMemo(() => {
    const map = new Map<
      string,
      { calls: number; okCalls: number; avgLatencyMs: number }
    >();
    const grouped = new Map<string, UsageRecord[]>();
    for (const row of usage) {
      const list = grouped.get(row.providerId) ?? [];
      list.push(row);
      grouped.set(row.providerId, list);
    }
    for (const [pid, rows] of grouped.entries()) {
      const okRows = rows.filter((r) => r.status === 'ok');
      const totalLatency = okRows.reduce((sum, r) => sum + r.latencyMs, 0);
      map.set(pid, {
        calls: rows.length,
        okCalls: okRows.length,
        avgLatencyMs: okRows.length > 0 ? Math.round(totalLatency / okRows.length) : 0,
      });
    }
    return map;
  }, [usage]);

  const filteredProviders = useMemo(() => {
    const q = providerSearch.trim().toLowerCase();
    return providers.filter((p) => {
      if (providerFilter === 'ready' && !p.configured) return false;
      if (providerFilter === 'unconfigured' && p.configured) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.envKeyHint.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        p.models.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [providers, providerFilter, providerSearch]);

  const handleCopyEnv = async (id: string, envName: string) => {
    await navigator.clipboard.writeText(envName).catch(() => {});
    setCopiedEnvId(id);
    setTimeout(() => setCopiedEnvId(null), 1600);
  };

  const handleDiscoverModels = async (id: string) => {
    setDiscoveringId(id);
    try {
      const res = await jarvisApi.discoverProviderModels(id);
      setDiscoveredModels((prev) => ({ ...prev, [id]: res.models }));
      await onRefreshConnections();
    } catch (err) {
      setCheckResults((prev) => ({
        ...prev,
        [id]: {
          ok: false,
          configured: false,
          providerId: id,
          model: selectedModels[id] ?? '',
          message: err instanceof Error ? err.message : 'Failed to list models.',
        },
      }));
    } finally {
      setDiscoveringId(null);
    }
  };

  const handleTestProvider = async (id: string) => {
    setTestingId(id);
    try {
      const modelOverride = selectedModels[id];
      const result = await jarvisApi.checkProvider(id, modelOverride);
      setCheckResults((prev) => ({ ...prev, [id]: result }));
      await onRefreshConnections();
    } finally {
      setTestingId(null);
    }
  };

  const handleCreateCustomProvider = async () => {
    if (customBusy) return;
    setCustomError(null);
    setCustomBusy(true);
    try {
      const extra = customExtraModels
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
      const models = Array.from(new Set([customDefaultModel.trim(), ...extra].filter(Boolean)));
      await jarvisApi.createCustomProvider({
        name: customName.trim(),
        apiFormat: customFormat,
        baseUrl: customBaseUrl.trim(),
        defaultModel: customDefaultModel.trim(),
        models,
        apiKeyEnvVar: customRequiresKey ? customEnvVar.trim().toUpperCase() : '',
        requiresApiKey: customRequiresKey,
        capabilities: customCaps,
        speedTier: customSpeedTier,
      });
      setCustomName('');
      setCustomBaseUrl('');
      setCustomDefaultModel('');
      setCustomExtraModels('');
      setCustomOpen(false);
      await onRefreshConnections();
    } catch (err) {
      setCustomError(
        err instanceof Error ? err.message : 'Failed to add custom provider.',
      );
    } finally {
      setCustomBusy(false);
    }
  };

  const handleDeleteCustomProvider = async (id: string) => {
    await jarvisApi.deleteCustomProvider(id);
    await onRefreshConnections();
  };

  const handleRuleChange = async (
    taskType: RoutingTaskType,
    patch: Partial<Pick<RoutingRule, 'providerId' | 'model'>>,
  ) => {
    const nextRules = settings.routingRules.map((rule) =>
      rule.taskType === taskType ? { ...rule, ...patch } : rule,
    );
    await onUpdateSettings({ routingRules: nextRules });
  };

  const handleCreatePair = async () => {
    if (!deviceName.trim() || pairingBusy) return;
    setPairingBusy(true);
    try {
      const token = await onCreatePairing(deviceName.trim(), selectedCaps);
      setRevealedToken(token);
      setDeviceName('');
    } finally {
      setPairingBusy(false);
    }
  };

  const toggleCap = (cap: string) => {
    setSelectedCaps((prev) =>
      prev.includes(cap) ? prev.filter((c) => c !== cap) : [...prev, cap],
    );
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-10">
        <header className="space-y-2">
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Connections, Secrets & Auto-Routing
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Connect any AI provider, add custom OpenAI/Anthropic/Gemini-compatible endpoints,
            configure task-based model routing, and manage automatic quota failover.
          </p>
        </header>

        {/* Where to Add Secrets Guide (Strictly no API key inputs in UI) */}
        <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-5 space-y-3">
          <div className="flex items-start gap-3">
            <KeyRound
              className="w-4.5 h-4.5 mt-0.5 shrink-0"
              style={{ color: 'var(--accent-color)' }}
            />
            <div className="space-y-1.5 min-w-0">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Where to Add API Secrets (Server-Only Security)
              </h3>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                For your security, API keys are never typed into browser forms. In Google AI
                Studio, open the top bar <strong className="text-[var(--text-primary)]">Settings (gear icon) &gt; Secrets</strong>{' '}
                outside the preview frame (or add them to your local{' '}
                <span className="font-mono">.env</span> file when running locally) using the exact
                variable names below. Keyless local servers like{' '}
                <strong className="text-[var(--text-primary)]">Ollama</strong> and{' '}
                <strong className="text-[var(--text-primary)]">LM Studio</strong> work with zero
                secrets.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {aiProviders
              .filter((p) => p.requiresApiKey && !p.isCustom)
              .slice(0, 8)
              .map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handleCopyEnv(`hint-${p.id}`, p.envKeyHint)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] hover:bg-[var(--surface-elevated)] text-[11px] font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  title={`Copy ${p.envKeyHint}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      p.configured ? 'bg-emerald-400' : 'bg-[var(--text-muted)]'
                    }`}
                  />
                  <span>{p.envKeyHint}</span>
                  {copiedEnvId === `hint-${p.id}` ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-60" />
                  )}
                </button>
              ))}
          </div>
        </section>

        {/* Task-Based Auto-Routing & Failover Matrix */}
        <section className="space-y-4 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 sm:p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Sparkles
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--accent-color)' }}
                />
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Smart Routing & Automatic Failover
                </h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose whether JARVIS routes automatically, asks you first with a prompt, or
                pins one model. Customize which provider handles each type of task.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Routing Behavior
              </label>
              <select
                value={settings.routingMode}
                onChange={(e) =>
                  void onUpdateSettings({ routingMode: e.target.value as RoutingMode })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="auto_route">
                  Smart Auto-Route (Pick best model per task automatically)
                </option>
                <option value="ask_confirm">
                  Recommend & Ask First (Prompt me to confirm or switch before sending)
                </option>
                <option value="manual">
                  Manual Pin (Always use my preferred provider & model)
                </option>
              </select>
            </div>

            <label className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer self-end">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Automatic Quota Failover
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Switch immediately to backup ready models on 429 / quota / provider errors
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoFailover}
                onChange={(e) =>
                  void onUpdateSettings({ autoFailover: e.target.checked })
                }
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>
          </div>

          <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] divide-y divide-[var(--border-hairline)]">
            {settings.routingRules.map((rule) => {
              const selectedRuleProvider = aiProviders.find(
                (p) => p.id === rule.providerId,
              );
              const ruleModels = selectedRuleProvider
                ? Array.from(
                    new Set([
                      selectedRuleProvider.model,
                      ...selectedRuleProvider.models,
                      ...(discoveredModels[selectedRuleProvider.id] ?? []),
                    ]),
                  )
                : [];
              return (
                <div
                  key={rule.taskType}
                  className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      {rule.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {rule.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={rule.providerId}
                      onChange={(e) =>
                        void handleRuleChange(rule.taskType, {
                          providerId: e.target.value,
                          model: 'auto',
                        })
                      }
                      aria-label={`Provider for ${rule.label}`}
                      className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                    >
                      <option value="best_match">Best Match (Dynamic Score)</option>
                      {aiProviders.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.configured ? '' : ' (Not set)'}
                        </option>
                      ))}
                    </select>

                    {rule.providerId !== 'best_match' && selectedRuleProvider && (
                      <select
                        value={rule.model}
                        onChange={(e) =>
                          void handleRuleChange(rule.taskType, { model: e.target.value })
                        }
                        aria-label={`Model for ${rule.label}`}
                        className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] font-mono text-[11px] text-[var(--text-primary)] focus:outline-none max-w-[190px]"
                      >
                        <option value="auto">
                          Default ({selectedRuleProvider.model})
                        </option>
                        {ruleModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* All AI Providers Directory + Custom Endpoints */}
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                AI Intelligence Providers ({readyAiProviders.length}/{aiProviders.length} ready)
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={providerSearch}
                  onChange={(e) => setProviderSearch(e.target.value)}
                  placeholder="Search providers or models..."
                  className="pl-8 pr-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none w-48"
                />
              </div>

              <div className="inline-flex rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-0.5 text-xs">
                {(['all', 'ready', 'unconfigured'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setProviderFilter(tab)}
                    className={`px-2.5 py-1 rounded-lg capitalize cursor-pointer ${
                      providerFilter === tab
                        ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {tab === 'unconfigured' ? 'Needs secret' : tab}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setCustomOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Custom Provider</span>
              </button>
            </div>
          </div>

          {customOpen && (
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-5 space-y-4">
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                  Register Custom OpenAI / Anthropic / Gemini Endpoint
                </h4>
                <p className="text-xs text-[var(--text-secondary)]">
                  Connect any self-hosted server (vLLM, Ollama, LocalAI, LM Studio) or remote
                  HTTPS provider. If an API key is needed, specify only the{' '}
                  <strong className="text-[var(--text-primary)]">environment variable name</strong>{' '}
                  and add the actual key in AI Studio Secrets.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Provider Name
                  </label>
                  <input
                    type="text"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="e.g. Studio vLLM Server"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    API Format
                  </label>
                  <select
                    value={customFormat}
                    onChange={(e) =>
                      setCustomFormat(
                        e.target.value as 'openai' | 'anthropic' | 'gemini',
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="openai">OpenAI-Compatible (/v1/chat/completions)</option>
                    <option value="anthropic">Anthropic-Compatible (/v1/messages)</option>
                    <option value="gemini">Google Gemini SDK</option>
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Base Endpoint URL (HTTPS remote or http://localhost)
                  </label>
                  <input
                    type="url"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                    placeholder="https://api.example.com/v1 or http://localhost:8000/v1"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Default Model ID
                  </label>
                  <input
                    type="text"
                    value={customDefaultModel}
                    onChange={(e) => setCustomDefaultModel(e.target.value)}
                    placeholder="e.g. qwen2.5-coder-32b"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Additional Models (comma-separated, optional)
                  </label>
                  <input
                    type="text"
                    value={customExtraModels}
                    onChange={(e) => setCustomExtraModels(e.target.value)}
                    placeholder="model-a, model-b"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Speed Tier
                  </label>
                  <select
                    value={customSpeedTier}
                    onChange={(e) =>
                      setCustomSpeedTier(e.target.value as 'fast' | 'balanced' | 'deep')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
                  >
                    <option value="fast">Fast</option>
                    <option value="balanced">Balanced</option>
                    <option value="deep">Deep Reasoning</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[var(--text-secondary)]">
                      Server Secret Env Var Name
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customRequiresKey}
                        onChange={(e) => setCustomRequiresKey(e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--accent-color)]"
                      />
                      <span>Requires key</span>
                    </label>
                  </div>
                  <input
                    type="text"
                    disabled={!customRequiresKey}
                    value={customEnvVar}
                    onChange={(e) => setCustomEnvVar(e.target.value.toUpperCase())}
                    placeholder="CUSTOM_LLM_API_KEY"
                    className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-xs text-[var(--text-primary)] disabled:opacity-40 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[var(--text-secondary)]">Capabilities:</span>
                {CUSTOM_CAPABILITY_CHOICES.map((cap) => (
                  <label
                    key={cap.id}
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={customCaps.includes(cap.id)}
                      onChange={() =>
                        setCustomCaps((prev) =>
                          prev.includes(cap.id)
                            ? prev.filter((c) => c !== cap.id)
                            : [...prev, cap.id],
                        )
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent-color)]"
                    />
                    <span>{cap.label}</span>
                  </label>
                ))}
              </div>

              {customError && (
                <p className="text-xs text-red-400">{customError}</p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={
                    customBusy ||
                    !customName.trim() ||
                    !customBaseUrl.trim() ||
                    !customDefaultModel.trim()
                  }
                  onClick={() => void handleCreateCustomProvider()}
                  className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  {customBusy ? 'Saving...' : 'Save Custom Provider'}
                </button>
                <button
                  type="button"
                  onClick={() => setCustomOpen(false)}
                  className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
            {filteredProviders.map((p) => {
              const testRes = checkResults[p.id];
              const isModelAdapter = p.id !== 'windows-agent';
              const modelList = Array.from(
                new Set([p.model, ...p.models, ...(discoveredModels[p.id] ?? [])]),
              ).filter(Boolean);
              const chosenModel = selectedModels[p.id] || p.model;
              const stats = providerStats.get(p.id);

              return (
                <div
                  key={p.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-medium text-sm text-[var(--text-primary)]">
                        {p.name}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="font-mono text-[var(--text-secondary)]">
                        {p.apiFormat}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)]">{p.speedTier}</span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span
                        className={
                          p.status === 'cooldown'
                            ? 'text-amber-400 font-medium'
                            : p.configured
                              ? 'text-emerald-400 font-medium'
                              : 'text-[var(--text-muted)]'
                        }
                      >
                        {p.status === 'planned'
                          ? 'Companion required'
                          : p.status === 'cooldown'
                            ? 'Cooldown (auto-recovering)'
                            : p.configured
                              ? 'Ready'
                              : `Needs ${p.envKeyHint}`}
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)]">{p.summary}</p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)] tabular-nums">
                      <span>{p.capabilities.join(', ')}</span>
                      {stats && (
                        <>
                          <span>·</span>
                          <span>
                            {stats.calls} calls ·{' '}
                            {Math.round((stats.okCalls / stats.calls) * 100)}% ok
                            {stats.avgLatencyMs > 0 ? ` · ${stats.avgLatencyMs}ms avg` : ''}
                          </span>
                        </>
                      )}
                      {p.cooldownReason && (
                        <>
                          <span>·</span>
                          <span className="text-amber-400">{p.cooldownReason}</span>
                        </>
                      )}
                    </div>

                    {testRes && (
                      <p
                        className={`text-xs flex items-center gap-1.5 pt-1 ${
                          testRes.ok ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {testRes.ok ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {testRes.message}
                          {testRes.latencyMs !== undefined ? ` (${testRes.latencyMs}ms)` : ''}
                        </span>
                      </p>
                    )}
                  </div>

                  {isModelAdapter && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={chosenModel}
                        onChange={(e) =>
                          setSelectedModels((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        aria-label={`Select model for ${p.name}`}
                        className="px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-[11px] text-[var(--text-primary)] max-w-[180px] focus:outline-none"
                      >
                        {modelList.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={discoveringId === p.id}
                        onClick={() => void handleDiscoverModels(p.id)}
                        className="px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap disabled:opacity-50"
                        title="Fetch live models list from this provider"
                      >
                        {discoveringId === p.id ? 'Loading...' : 'Discover'}
                      </button>

                      {p.requiresApiKey && p.envKeyHint && (
                        <button
                          type="button"
                          onClick={() => void handleCopyEnv(p.id, p.envKeyHint)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                          title={`Copy ${p.envKeyHint}`}
                        >
                          {copiedEnvId === p.id ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{p.envKeyHint}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={testingId === p.id}
                        onClick={() => void handleTestProvider(p.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text-primary)] cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${testingId === p.id ? 'animate-spin' : ''}`}
                        />
                        <span>{testingId === p.id ? 'Testing...' : 'Test'}</span>
                      </button>

                      {p.isCustom && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCustomProvider(p.id)}
                          className="p-1.5 rounded-xl text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                          title="Remove custom provider"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Windows Desktop Agent Pairing */}
        <section className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Windows Desktop Companion Pairing (Phase 3 Bridge)
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Generate scoped pairing tokens for when you connect the separate Tauri/Windows
              local desktop agent. Web preview alone cannot touch your local PC.
            </p>
          </div>

          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Workstation name (e.g. Home Windows PC)"
                className="flex-1 px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
              />
              <button
                type="button"
                disabled={!deviceName.trim() || pairingBusy}
                onClick={() => void handleCreatePair()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Pairing Token</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {CAPABILITY_OPTIONS.map((cap) => (
                <label
                  key={cap.id}
                  className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedCaps.includes(cap.id)}
                    onChange={() => toggleCap(cap.id)}
                    className="h-3.5 w-3.5 accent-[var(--accent-color)]"
                  />
                  <span>{cap.label}</span>
                </label>
              ))}
            </div>

            {revealedToken && (
              <div className="p-3.5 rounded-xl border border-amber-500/35 bg-amber-500/10 space-y-2">
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  One-time pairing token (shown once — copy now):
                </p>
                <div className="flex items-center justify-between gap-2 bg-[var(--canvas-bg)] px-3 py-2 rounded-lg border border-[var(--border-hairline)]">
                  <code className="text-xs font-mono text-[var(--text-primary)] truncate">
                    {revealedToken}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(revealedToken).catch(() => {});
                      setCopiedToken(true);
                      setTimeout(() => setCopiedToken(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    {copiedToken ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedToken ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}

            {pairings.length > 0 && (
              <div className="border-t border-[var(--border-hairline)] pt-3 divide-y divide-[var(--border-hairline)]">
                {pairings.map((pair) => (
                  <div
                    key={pair.id}
                    className="py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Laptop className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {pair.deviceName}{' '}
                          <span className="font-mono text-[var(--text-muted)] font-normal">
                            ({pair.tokenPreview})
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          Awaiting local Windows companion ·{' '}
                          {pair.allowedCapabilities.join(', ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onDeletePairing(pair.id)}
                      className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      title="Revoke token"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Usage & Latency Ledger */}
        <section className="space-y-3">
          <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Recent Model Usage & Latency Ledger
          </h3>
          {usage.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-6 text-xs text-[var(--text-muted)]">
              No model calls recorded yet. Chat replies, task plans, and connection checks are
              logged here with real latencies.
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Time</th>
                    <th className="px-4 py-2.5 font-medium">Provider</th>
                    <th className="px-4 py-2.5 font-medium">Model</th>
                    <th className="px-4 py-2.5 font-medium">Operation</th>
                    <th className="px-4 py-2.5 font-medium">Latency</th>
                    <th className="px-4 py-2.5 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)] tabular-nums">
                  {usage.slice(0, 15).map((u) => (
                    <tr key={u.id} className="text-[var(--text-secondary)]">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {new Date(u.timestamp).toLocaleTimeString()}
                      </td>
                      <td className="px-4 py-2.5">
                        {u.providerId}
                        {u.failoverFrom ? (
                          <span className="text-amber-400 ml-1 text-[11px]">
                            (from {u.failoverFrom})
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 font-mono">{u.model}</td>
                      <td className="px-4 py-2.5">{u.operation.replace(/_/g, ' ')}</td>
                      <td className="px-4 py-2.5">{u.latencyMs} ms</td>
                      <td
                        className={`px-4 py-2.5 font-medium ${
                          u.status === 'ok' ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {u.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* External Workspace Integrations Readiness */}
        <section className="space-y-3">
          <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            External Accounts & MCP Readiness (Phase 8)
          </h3>
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)] text-xs">
            {[
              {
                name: 'Google Workspace (Gmail, Calendar, Drive)',
                note: 'Requires Google Workspace OAuth consent setup before live read/write access.',
              },
              {
                name: 'Model Context Protocol (MCP) Servers',
                note: 'Prepared for local or authenticated remote MCP tools when paired.',
              },
            ].map((item) => (
              <div
                key={item.name}
                className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-medium text-sm text-[var(--text-primary)]">{item.name}</p>
                  <p className="text-[var(--text-secondary)] mt-0.5">{item.note}</p>
                </div>
                <span className="text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                  Not connected
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
