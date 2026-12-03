import { useState } from 'react';
import { CheckCircle2, AlertTriangle, RefreshCw, Clock } from 'lucide-react';
import { jarvisApi, type GeminiCheckResult } from '../client/api';
import type { ProviderStatus, UserSettings } from '../shared/types';

interface ConnectionsViewProps {
  settings: UserSettings;
  providers: ProviderStatus[];
}

export function ConnectionsView({ settings, providers }: ConnectionsViewProps) {
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<GeminiCheckResult | null>(null);

  const compact = settings.density === 'compact';

  const handleTestGemini = async () => {
    setChecking(true);
    try {
      const res = await jarvisApi.checkGeminiConnection();
      setCheckResult(res);
    } catch (error) {
      setCheckResult({
        ok: false,
        configured: false,
        model: 'gemini-4-hydrogen',
        message: error instanceof Error ? error.message : 'Failed to test connection.',
      });
    } finally {
      setChecking(false);
    }
  };

  const activeProviders = providers.filter((p) => p.status !== 'planned');
  const plannedProviders = providers.filter((p) => p.status === 'planned');

  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`max-w-4xl mx-auto px-6 ${compact ? 'py-6 space-y-6' : 'py-10 space-y-8'}`}>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Connections
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Live server-side AI provider status and planned external integrations. Only genuinely verified connections are marked active.
          </p>
        </div>

        {/* Active Providers */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Active Intelligence Providers
          </h2>
          <div className="space-y-3">
            {activeProviders.map((provider) => (
              <div
                key={provider.id}
                className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {provider.name}
                      </h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {provider.model}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {provider.summary}
                    </p>
                  </div>

                  {provider.id === 'gemini' && (
                    <button
                      type="button"
                      onClick={handleTestGemini}
                      disabled={checking}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-opacity cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-color)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                      <span>{checking ? 'Testing...' : 'Test live connection'}</span>
                    </button>
                  )}
                </div>

                {provider.id === 'gemini' && checkResult && (
                  <div
                    className={`rounded-lg border px-4 py-3 text-sm flex items-start gap-2.5 ${
                      checkResult.ok
                        ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                        : 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    {checkResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5">
                      <div>{checkResult.message}</div>
                      {checkResult.latencyMs !== undefined && (
                        <div className="text-xs opacity-80 tabular-nums">
                          Model: {checkResult.model} · Round-trip: {checkResult.latencyMs} ms
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Planned Integrations */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Planned Integrations &amp; Providers
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Not yet connected
            </span>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] divide-y divide-slate-100 dark:divide-white/[0.06]">
            {plannedProviders.map((provider) => (
              <div
                key={provider.id}
                className="px-5 py-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {provider.name}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      {' '}
                      · {provider.model}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {provider.summary}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Planned · Phase {provider.phase}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
