import { useState } from 'react';
import { ExternalLink, Play, Plus, Trash2 } from 'lucide-react';
import type { AutomationCadence, AutomationWorkflow } from '../shared/types';

interface AutomationsViewProps {
  automations: AutomationWorkflow[];
  onCreateAutomation: (payload: {
    name: string;
    description?: string;
    goalPrompt: string;
    cadence?: AutomationCadence;
  }) => Promise<void>;
  onToggleAutomation: (id: string, enabled: boolean) => Promise<void>;
  onRunAutomation: (id: string) => Promise<void>;
  onDeleteAutomation: (id: string) => Promise<void>;
  onOpenTask: (id: string) => void;
}

const CADENCE_LABELS: Record<AutomationCadence, string> = {
  manual: 'Manual trigger only',
  daily_morning: 'Daily morning (08:00 server time)',
  daily_evening: 'Daily evening (19:00 server time)',
  weekly: 'Weekly Monday (09:00 server time)',
};

export function AutomationsView({
  automations,
  onCreateAutomation,
  onToggleAutomation,
  onRunAutomation,
  onDeleteAutomation,
  onOpenTask,
}: AutomationsViewProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [goalPrompt, setGoalPrompt] = useState('');
  const [cadence, setCadence] = useState<AutomationCadence>('manual');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setError(null);
    if (!name.trim() || !goalPrompt.trim()) {
      setError('Workflow name and goal prompt are required.');
      return;
    }
    setBusyId('new');
    try {
      await onCreateAutomation({
        name: name.trim(),
        description: description.trim() || undefined,
        goalPrompt: goalPrompt.trim(),
        cadence,
      });
      setName('');
      setDescription('');
      setGoalPrompt('');
      setCadence('manual');
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create automation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRun = async (id: string) => {
    setError(null);
    setBusyId(id);
    try {
      await onRunAutomation(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run workflow.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Automations & Briefings
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Save repeatable task workflows and briefings. Launch immediately via Run Now, or
              schedule cadences while the JARVIS server is active.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCreating((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap self-start"
            style={{
              backgroundColor: 'var(--accent-color)',
              color: 'var(--accent-fg)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Workflow</span>
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
            {error}
          </div>
        )}

        {creating && (
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workflow title (e.g. Evening Thread Digest)"
                className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
              />
              <select
                value={cadence}
                onChange={(e) => setCadence(e.target.value as AutomationCadence)}
                className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)] focus:outline-none"
              >
                {Object.entries(CADENCE_LABELS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short description (optional)"
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none"
            />

            <textarea
              rows={3}
              value={goalPrompt}
              onChange={(e) => setGoalPrompt(e.target.value)}
              placeholder="Goal prompt that JARVIS Task Engine will plan and run..."
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
            />

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === 'new'}
                onClick={() => void handleCreate()}
                className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                {busyId === 'new' ? 'Saving...' : 'Save Workflow'}
              </button>
            </div>
          </div>
        )}

        {automations.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">
              No automation workflows yet
            </p>
            <p className="text-xs text-[var(--text-muted)] max-w-md mx-auto">
              Create workflows for morning briefings, thread reviews, or recurring artifact
              generation. Each run launches a real verifiable task.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
            {automations.map((auto) => (
              <div
                key={auto.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span>{CADENCE_LABELS[auto.cadence]}</span>
                    <span>·</span>
                    <span className="tabular-nums">{auto.runCount} runs</span>
                    {auto.lastRunAt && (
                      <>
                        <span>·</span>
                        <span className="tabular-nums">
                          Last run {new Date(auto.lastRunAt).toLocaleDateString()}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="text-base font-medium text-[var(--text-primary)]">
                    {auto.name}
                  </p>
                  <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                    {auto.goalPrompt}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="checkbox"
                    checked={auto.enabled}
                    onChange={(e) => void onToggleAutomation(auto.id, e.target.checked)}
                    title="Enable or pause schedule"
                    className="h-4 w-4 accent-[var(--accent-color)] cursor-pointer mr-1"
                  />

                  {auto.lastTaskId && (
                    <button
                      type="button"
                      onClick={() => onOpenTask(auto.lastTaskId!)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-secondary)] cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Last Task</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === auto.id}
                    onClick={() => void handleRun(auto.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-50"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Play className="w-3 h-3" />
                    <span>{busyId === auto.id ? 'Starting...' : 'Run Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void onDeleteAutomation(auto.id)}
                    className="p-1.5 rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                    title="Delete workflow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
