import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Monitor,
  Moon,
  Sun,
  Trash2,
} from 'lucide-react';
import { ACCENT_PRESETS } from '../client/theme';
import type {
  ApprovalMode,
  AvatarStyleId,
  CommunicationStyle,
  HealthInfo,
  InterfaceDensity,
  ReasoningDepth,
  ThemeMode,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface SettingsViewProps {
  settings: UserSettings;
  health: HealthInfo | null;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onClearAllConversations: () => Promise<void>;
}

const AVATAR_OPTIONS: { id: AvatarStyleId; label: string }[] = [
  { id: 'monogram', label: 'Monogram' },
  { id: 'compass', label: 'Compass' },
  { id: 'rings', label: 'Concentric' },
  { id: 'hex', label: 'Hex Node' },
];

export function SettingsView({
  settings,
  health,
  onUpdateSettings,
  onClearAllConversations,
}: SettingsViewProps) {
  const [nameDraft, setNameDraft] = useState(settings.assistantName);
  const [instructionsDraft, setInstructionsDraft] = useState(settings.customInstructions);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const compact = settings.density === 'compact';

  const notifySaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2000);
  };

  const applyPatch = async (patch: Partial<UserSettings>, notice = 'Preferences saved') => {
    await onUpdateSettings(patch);
    notifySaved(notice);
  };

  const moveWidget = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= settings.homeWidgets.length) return;
    const next = settings.homeWidgets.map((w) => ({ ...w }));
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    await applyPatch({ homeWidgets: next }, 'Home layout updated');
  };

  const toggleWidget = async (idx: number) => {
    const next = settings.homeWidgets.map((w, i) =>
      i === idx ? { ...w, enabled: !w.enabled } : { ...w },
    );
    await applyPatch({ homeWidgets: next }, 'Home layout updated');
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`max-w-4xl mx-auto px-6 ${compact ? 'py-6 space-y-6' : 'py-10 space-y-8'}`}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Settings
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Personalize appearance, assistant behavior, and local workspace preferences.
            </p>
          </div>
          {savedNotice && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Appearance */}
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-6">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Appearance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Customize theme, accent color, interface density, and assistant emblem.
            </p>
          </div>

          {/* Theme Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { id: 'dark', label: 'Dark', icon: Moon },
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'system', label: 'System', icon: Monitor },
              ] as { id: ThemeMode; label: string; icon: typeof Moon }[]
            ).map((opt) => {
              const Icon = opt.icon;
              const active = settings.theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyPatch({ theme: opt.id })}
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Accent Color */}
          <div className="space-y-2">
            <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              Accent color
            </label>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const active = settings.accentColor === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPatch({ accentColor: preset.id })}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: preset.darkHex }}
                    />
                    <span>{preset.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interface Density & Sidebar Default */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Interface density
              </label>
              <div className="flex gap-2">
                {(['comfortable', 'compact'] as InterfaceDensity[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => applyPatch({ density: d })}
                    className={`flex-1 px-3 py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                      settings.density === d
                        ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Assistant emblem
              </label>
              <div className="flex gap-2">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => applyPatch({ avatarStyle: av.id })}
                    title={av.label}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      settings.avatarStyle === av.id
                        ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06]'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <AssistantAvatar
                      styleId={av.id}
                      name={settings.assistantName}
                      size="sm"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Assistant Behavior */}
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Assistant Behavior
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Adjust how {settings.assistantName} communicates and reasons on Gemini 4 Hydrogen.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="assistant-name-input"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                Assistant name
              </label>
              <div className="flex gap-2">
                <input
                  id="assistant-name-input"
                  type="text"
                  maxLength={32}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg text-sm border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = nameDraft.trim() || 'JARVIS';
                    setNameDraft(clean);
                    applyPatch({ assistantName: clean });
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  Save
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
                Reasoning depth
              </label>
              <div className="flex gap-2">
                {(['low', 'medium', 'high'] as ReasoningDepth[]).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => applyPatch({ reasoningDepth: lvl })}
                    className={`flex-1 px-3 py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                      settings.reasoningDepth === lvl
                        ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              Response length &amp; style
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['concise', 'balanced', 'detailed'] as CommunicationStyle[]).map((style) => (
                <button
                  key={style}
                  type="button"
                  onClick={() => applyPatch({ communicationStyle: style })}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                    settings.communicationStyle === style
                      ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-slate-800 dark:text-slate-200">
              Task approval policy
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'balanced',
                    label: 'Balanced',
                    hint: 'Auto-runs read-only & draft steps; asks before workspace changes',
                  },
                  {
                    id: 'strict',
                    label: 'Strict',
                    hint: 'Asks for approval before creating deliverables or saving changes',
                  },
                ] as { id: ApprovalMode; label: string; hint: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => applyPatch({ approvalMode: opt.id })}
                  className={`text-left px-3.5 py-2.5 rounded-lg border cursor-pointer ${
                    settings.approvalMode === opt.id
                      ? 'border-[var(--accent-color)] bg-slate-50 dark:bg-white/[0.06] text-slate-900 dark:text-white'
                      : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <div className="text-xs font-semibold">{opt.label}</div>
                  <div className="text-[11px] opacity-80 mt-0.5">{opt.hint}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="custom-instructions"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Custom instructions
            </label>
            <textarea
              id="custom-instructions"
              rows={3}
              maxLength={2000}
              value={instructionsDraft}
              onChange={(e) => setInstructionsDraft(e.target.value)}
              placeholder="Optional preferences applied to every conversation (e.g., preferred formatting, role context, or coding conventions)..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D11] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  applyPatch({ customInstructions: instructionsDraft })
                }
                className="px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                Save instructions
              </button>
            </div>
          </div>
        </section>

        {/* Home Layout */}
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Home Screen Widgets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose which sections appear on your Home screen and in what order.
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {settings.homeWidgets.map((w, idx) => (
              <div key={w.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-white">
                    {w.label}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {w.description}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 rounded border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    aria-label={`Move ${w.label} up`}
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveWidget(idx, 1)}
                    disabled={idx === settings.homeWidgets.length - 1}
                    className="p-1.5 rounded border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                    aria-label={`Move ${w.label} down`}
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWidget(idx)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                      w.enabled
                        ? 'text-white'
                        : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400'
                    }`}
                    style={
                      w.enabled ? { backgroundColor: 'var(--accent-color)' } : undefined
                    }
                  >
                    {w.enabled ? 'Visible' : 'Hidden'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Storage & Data */}
        <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Storage &amp; Data
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Active backend: {health?.storageAdapter ?? 'FileStorageAdapter'} ({health?.storageLocation ?? './data/jarvis-db.json'})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/export"
              download="jarvis-export.json"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export conversations (JSON)</span>
            </a>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear all conversations</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onClearAllConversations();
                    setConfirmClear(false);
                    notifySaved('All conversations cleared');
                  }}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer whitespace-nowrap"
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
