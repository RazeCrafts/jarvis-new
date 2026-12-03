import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import type {
  HealthInfo,
  NavSection,
  ProviderStatus,
  RoutingMode,
  UserSettings,
} from '../shared/types';

interface ModelsBarProps {
  settings: UserSettings;
  providers: ProviderStatus[];
  health: HealthInfo | null;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onRefreshConnections: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const MODE_LABELS: { id: RoutingMode; label: string; hint: string }[] = [
  { id: 'auto_route', label: 'Smart Auto', hint: 'Picks best model per task' },
  { id: 'ask_confirm', label: 'Ask First', hint: 'Recommends & confirms' },
  { id: 'manual', label: 'Pinned', hint: 'Uses selected model' },
];

export function ModelsBar({
  settings,
  providers,
  health,
  onUpdateSettings,
  onRefreshConnections,
  onNavigate,
}: ModelsBarProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [inspectProviderId, setInspectProviderId] = useState<string>(
    settings.preferredProvider !== 'auto' ? settings.preferredProvider : 'gemini',
  );
  const [customModelInput, setCustomModelInput] = useState<string>(
    settings.preferredModel && settings.preferredModel !== 'auto'
      ? settings.preferredModel
      : '',
  );
  const [discovering, setDiscovering] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState<Record<string, string[]>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const aiProviders = useMemo(
    () => providers.filter((p) => p.id !== 'windows-agent'),
    [providers],
  );
  const readyCount = useMemo(
    () => aiProviders.filter((p) => p.configured).length,
    [aiProviders],
  );

  const activeProvider = useMemo(
    () => aiProviders.find((p) => p.id === settings.preferredProvider),
    [aiProviders, settings.preferredProvider],
  );

  const inspectedProvider = useMemo(
    () =>
      aiProviders.find((p) => p.id === inspectProviderId) ??
      activeProvider ??
      aiProviders[0],
    [aiProviders, inspectProviderId, activeProvider],
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (settings.preferredProvider !== 'auto') {
      setInspectProviderId(settings.preferredProvider);
    }
    if (settings.preferredModel && settings.preferredModel !== 'auto') {
      setCustomModelInput(settings.preferredModel);
    }
  }, [settings.preferredProvider, settings.preferredModel]);

  const filteredProviders = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return aiProviders;
    return aiProviders.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        p.models.some((m) => m.toLowerCase().includes(q)),
    );
  }, [aiProviders, search]);

  const inspectModels = useMemo(() => {
    if (!inspectedProvider) return [];
    const merged = new Set<string>([
      inspectedProvider.model,
      ...inspectedProvider.models,
      ...(discoveredModels[inspectedProvider.id] ?? []),
    ]);
    return Array.from(merged).filter(Boolean);
  }, [inspectedProvider, discoveredModels]);

  const triggerSummary = useMemo(() => {
    if (readyCount === 0) return 'No model secrets';
    if (settings.routingMode === 'ask_confirm' && settings.preferredProvider === 'auto') {
      return 'Ask Before Send';
    }
    if (settings.routingMode === 'auto_route' && settings.preferredProvider === 'auto') {
      return `Auto · ${health?.activeModel || 'Best Match'}`;
    }
    if (activeProvider) {
      const m =
        settings.preferredModel && settings.preferredModel !== 'auto'
          ? settings.preferredModel
          : activeProvider.model;
      return `${activeProvider.name} · ${m}`;
    }
    return health?.activeModel || 'Auto Router';
  }, [
    readyCount,
    settings.routingMode,
    settings.preferredProvider,
    settings.preferredModel,
    activeProvider,
    health?.activeModel,
  ]);

  const handleDiscover = async () => {
    if (!inspectedProvider || discovering) return;
    setDiscovering(true);
    setStatusMessage(null);
    try {
      const res = await jarvisApi.discoverProviderModels(inspectedProvider.id);
      setDiscoveredModels((prev) => ({ ...prev, [inspectedProvider.id]: res.models }));
      setStatusMessage(`Loaded ${res.models.length} models from ${inspectedProvider.name}.`);
      await onRefreshConnections();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to discover models for this provider.',
      );
    } finally {
      setDiscovering(false);
    }
  };

  const handleApplyModel = async (providerId: string, model: string) => {
    const cleanModel = model.trim() || 'auto';
    await onUpdateSettings({
      preferredProvider: providerId,
      preferredModel: cleanModel,
      routingMode: providerId === 'auto' ? 'auto_route' : 'manual',
    });
    setStatusMessage(
      providerId === 'auto'
        ? 'Switched to Smart Auto routing.'
        : `Pinned ${providerId} (${cleanModel}).`,
    );
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] hover:bg-[var(--surface-elevated)] text-xs text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0 max-w-[230px] sm:max-w-[280px]"
        title="Models Bar — switch providers, models, and routing rules"
      >
        <Cpu
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: readyCount > 0 ? 'var(--accent-color)' : 'var(--text-muted)' }}
        />
        <span className="truncate font-medium">{triggerSummary}</span>
        <span className="hidden sm:inline text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
          {readyCount}/{aiProviders.length}
        </span>
        <ChevronDown className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-0 mt-2 w-[340px] sm:w-[420px] rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] shadow-2xl z-40 overflow-hidden">
            {/* Header & Routing Mode */}
            <div className="p-3.5 border-b border-[var(--border-hairline)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles
                    className="w-3.5 h-3.5"
                    style={{ color: 'var(--accent-color)' }}
                  />
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Models & Routing Bar
                  </span>
                </div>
                <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                  {readyCount} of {aiProviders.length} ready
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--canvas-bg)] border border-[var(--border-hairline)]">
                {MODE_LABELS.map((m) => {
                  const active = settings.routingMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        void onUpdateSettings({
                          routingMode: m.id,
                          ...(m.id !== 'manual' ? { preferredProvider: 'auto', preferredModel: 'auto' } : {}),
                        })
                      }
                      className={`px-2 py-1.5 rounded-lg text-center transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium shadow-xs'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                      title={m.hint}
                    >
                      <span className="block text-[11px]">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              <label className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <span>Auto-switch provider on quota limit (429)</span>
                <input
                  type="checkbox"
                  checked={settings.autoFailover}
                  onChange={(e) =>
                    void onUpdateSettings({ autoFailover: e.target.checked })
                  }
                  className="h-3.5 w-3.5 accent-[var(--accent-color)]"
                />
              </label>
            </div>

            {/* Provider & Model Picker */}
            <div className="p-3.5 space-y-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter providers or model IDs..."
                className="w-full px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
              />

              <div className="max-h-44 overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] divide-y divide-[var(--border-hairline)]">
                {filteredProviders.map((p) => {
                  const isInspected = inspectedProvider?.id === p.id;
                  const isPinned =
                    settings.routingMode === 'manual' && settings.preferredProvider === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setInspectProviderId(p.id);
                        setCustomModelInput(p.model);
                      }}
                      className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs transition-colors cursor-pointer ${
                        isInspected
                          ? 'bg-[var(--surface-elevated)]'
                          : 'hover:bg-[var(--surface-hover)]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-[var(--text-primary)] truncate">
                            {p.name}
                          </span>
                          {isPinned && (
                            <Check
                              className="w-3 h-3 shrink-0"
                              style={{ color: 'var(--accent-color)' }}
                            />
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                          {p.model} · {p.speedTier}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] shrink-0 ${
                          p.inCooldown
                            ? 'text-amber-400'
                            : p.configured
                              ? 'text-emerald-400'
                              : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {p.inCooldown ? 'Cooldown' : p.configured ? 'Ready' : p.envKeyHint}
                      </span>
                    </button>
                  );
                })}
              </div>

              {inspectedProvider && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
                      Models for {inspectedProvider.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDiscover()}
                      disabled={discovering}
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${discovering ? 'animate-spin' : ''}`}
                      />
                      <span>Discover live</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {inspectModels.slice(0, 12).map((modelId) => {
                      const active =
                        settings.preferredProvider === inspectedProvider.id &&
                        (settings.preferredModel === modelId ||
                          (settings.preferredModel === 'auto' &&
                            inspectedProvider.model === modelId));
                      return (
                        <button
                          key={modelId}
                          type="button"
                          onClick={() => {
                            setCustomModelInput(modelId);
                            void handleApplyModel(inspectedProvider.id, modelId);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono transition-colors cursor-pointer ${
                            active
                              ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {modelId}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={customModelInput}
                      onChange={(e) => setCustomModelInput(e.target.value)}
                      placeholder="Custom model ID (e.g. openai/gpt-4.1)"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-[11px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!inspectedProvider.configured}
                      onClick={() =>
                        void handleApplyModel(
                          inspectedProvider.id,
                          customModelInput.trim() || inspectedProvider.model,
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium cursor-pointer disabled:opacity-40 whitespace-nowrap"
                      style={{
                        backgroundColor: 'var(--accent-color)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      Use Model
                    </button>
                  </div>

                  {!inspectedProvider.configured && inspectedProvider.requiresApiKey && (
                    <p className="flex items-center gap-1.5 text-[11px] text-amber-400">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Add <span className="font-mono">{inspectedProvider.envKeyHint}</span> in
                        Settings &gt; Secrets to enable.
                      </span>
                    </p>
                  )}

                  {statusMessage && (
                    <p className="text-[11px] text-[var(--text-muted)]">{statusMessage}</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-3.5 py-2.5 border-t border-[var(--border-hairline)] bg-[var(--canvas-bg)]/60 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => void handleApplyModel('auto', 'auto')}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Reset to Smart Auto
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onNavigate('connections');
                }}
                className="inline-flex items-center gap-1 font-medium cursor-pointer"
                style={{ color: 'var(--accent-color)' }}
              >
                <span>Secrets, Routing & Custom</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
