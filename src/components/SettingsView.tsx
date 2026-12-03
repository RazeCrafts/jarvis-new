import { useState } from 'react';
import { Check, Cloud, Download, LogIn, LogOut, Trash2 } from 'lucide-react';
import { ACCENT_PRESETS, FONT_PRESETS, THEME_PRESETS } from '../client/theme';
import { useFirebase } from '../lib/firebase';
import type {
  ApprovalMode,
  AvatarStyleId,
  CommunicationStyle,
  HealthInfo,
  InterfaceDensity,
  NavSection,
  ProviderStatus,
  ReasoningDepth,
  RoutingMode,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface SettingsViewProps {
  settings: UserSettings;
  health: HealthInfo | null;
  providers: ProviderStatus[];
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onClearAllConversations: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const AVATAR_STYLES: { id: AvatarStyleId; label: string }[] = [
  { id: 'compass', label: 'Compass' },
  { id: 'monogram', label: 'Monogram' },
  { id: 'rings', label: 'Orbit Rings' },
  { id: 'hex', label: 'Hex Core' },
];

export function SettingsView({
  settings,
  health,
  providers,
  onUpdateSettings,
  onClearAllConversations,
  onNavigate,
}: SettingsViewProps) {
  const {
    user,
    signingIn,
    authError,
    cloudCreations,
    signInWithGoogle,
    signOutUser,
    syncThemeToCloud,
  } = useFirebase();
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  const handleClear = async () => {
    setClearing(true);
    try {
      await onClearAllConversations();
      setConfirmClear(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-10">
        <header className="space-y-1">
          <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
            Theme Studio & Assistant Settings
          </h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Customize themes, typography, accent tones, assistant personality, and execution
            safety rules. Changes save automatically.
          </p>
        </header>

        {/* THEME STUDIO */}
        <section className="space-y-6 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 sm:p-6">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Theme Studio
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Switch between dark studio atmospheres and crisp daylight paper themes.
            </p>
          </div>

          {/* 6 Theme Swatches */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Canvas Theme
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {THEME_PRESETS.map((preset) => {
                const active = settings.theme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void onUpdateSettings({ theme: preset.id })}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)]'
                        : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div
                        className="w-full h-8 rounded-lg border border-black/15 flex items-center px-2 gap-1.5"
                        style={{ background: preset.previewBg }}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/20"
                          style={{ backgroundColor: preset.previewSurface }}
                        />
                        <span
                          className="h-1.5 w-8 rounded-full opacity-75"
                          style={{ backgroundColor: preset.previewText }}
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--text-primary)]">
                        {preset.label}
                      </span>
                      {active && (
                        <Check
                          className="w-3.5 h-3.5"
                          style={{ color: 'var(--accent-color)' }}
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 8 Accent Swatches */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Accent Tone
            </label>
            <div className="flex flex-wrap gap-2.5">
              {ACCENT_PRESETS.map((accent) => {
                const active = settings.accentColor === accent.id;
                return (
                  <button
                    key={accent.id}
                    type="button"
                    onClick={() => void onUpdateSettings({ accentColor: accent.id })}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: accent.darkHex }}
                    />
                    <span>{accent.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3 Font Pairings */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Typography Pairing
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {FONT_PRESETS.map((f) => {
                const active = settings.fontStyle === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => void onUpdateSettings({ fontStyle: f.id })}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)]'
                        : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {f.label}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      {f.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Density & Avatar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-1">
            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Interface Density
              </label>
              <div className="flex gap-2">
                {(['compact', 'comfortable', 'spacious'] as InterfaceDensity[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => void onUpdateSettings({ density: d })}
                    className={`flex-1 py-2 rounded-xl border text-xs capitalize cursor-pointer ${
                      settings.density === d
                        ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Assistant Mark
              </label>
              <div className="flex items-center gap-2">
                {AVATAR_STYLES.map((av) => {
                  const active = settings.avatarStyle === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => void onUpdateSettings({ avatarStyle: av.id })}
                      className={`p-1.5 rounded-xl border cursor-pointer ${
                        active
                          ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)]'
                          : 'border-[var(--border-hairline)]'
                      }`}
                      title={av.label}
                    >
                      <AssistantAvatar
                        styleId={av.id}
                        name={settings.assistantName}
                        size="sm"
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* BRAIN & BEHAVIOR */}
        <section className="space-y-5 rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Assistant Brain & Routing
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('connections')}
              className="text-xs font-medium cursor-pointer"
              style={{ color: 'var(--accent-color)' }}
            >
              Configure Task Routing & Secrets →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Assistant Name
              </label>
              <input
                type="text"
                value={settings.assistantName}
                onChange={(e) => void onUpdateSettings({ assistantName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              />
            </div>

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
                <option value="auto_route">Smart Auto-Route (Best model per task)</option>
                <option value="ask_confirm">Recommend & Ask Before Send</option>
                <option value="manual">Manual Pin (Fixed provider & model)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Default Model Provider
              </label>
              <select
                value={settings.preferredProvider}
                onChange={(e) =>
                  void onUpdateSettings({
                    preferredProvider: e.target.value,
                    preferredModel: 'auto',
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="auto">Auto Router (Recommended)</option>
                {providers
                  .filter((p) => p.id !== 'windows-agent')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.configured ? 'Ready' : 'Not set'})
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Preferred Model ID (or &quot;auto&quot;)
              </label>
              <input
                type="text"
                value={settings.preferredModel}
                onChange={(e) =>
                  void onUpdateSettings({ preferredModel: e.target.value || 'auto' })
                }
                placeholder="auto or specific model ID"
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] font-mono text-xs text-[var(--text-primary)] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Communication Style
              </label>
              <select
                value={settings.communicationStyle}
                onChange={(e) =>
                  void onUpdateSettings({
                    communicationStyle: e.target.value as CommunicationStyle,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="concise">Concise</option>
                <option value="balanced">Balanced</option>
                <option value="detailed">Detailed</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Reasoning Depth
              </label>
              <select
                value={settings.reasoningDepth}
                onChange={(e) =>
                  void onUpdateSettings({
                    reasoningDepth: e.target.value as ReasoningDepth,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="low">Low (Fast)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Thorough)</option>
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Task Approval Gate
              </label>
              <select
                value={settings.approvalMode}
                onChange={(e) =>
                  void onUpdateSettings({
                    approvalMode: e.target.value as ApprovalMode,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="balanced">
                  Balanced (Approve impactful writes & sensitive steps)
                </option>
                <option value="strict">Strict (Confirm all write/execution steps)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Auto Quota Failover
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Switch providers automatically on 429 or outages
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoFailover}
                onChange={(e) => void onUpdateSettings({ autoFailover: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Long-Term Memory Context
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Include enabled memories in Assistant & Planner context
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.memoryEnabled}
                onChange={(e) => void onUpdateSettings({ memoryEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] cursor-pointer">
              <div>
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  Voice Dictation & Read-Aloud
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Show browser Web Speech mic & voice playback controls
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.voiceEnabled}
                onChange={(e) => void onUpdateSettings({ voiceEnabled: e.target.checked })}
                className="h-4 w-4 accent-[var(--accent-color)]"
              />
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Custom System Instructions
            </label>
            <textarea
              rows={3}
              value={settings.customInstructions}
              onChange={(e) =>
                void onUpdateSettings({ customInstructions: e.target.value })
              }
              placeholder="Optional standing instructions for tone, formatting, or domain preferences..."
              className="w-full px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none"
            />
          </div>
        </section>

        {/* CLOUD ACCOUNT & FIREBASE SYNC */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Cloud Account & Cross-Device Sync
                </h3>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Sign in with Google to persist studio creations, theme preferences, and account
                records securely in Firestore.
              </p>
            </div>
          </div>

          {authError && (
            <div className="px-3.5 py-2 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
              {authError}
            </div>
          )}

          {user ? (
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)]">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                  {user.displayName || 'Google Account'}
                </p>
                <p className="text-xs text-[var(--text-muted)] font-mono truncate">
                  {user.email || user.uid} ·{' '}
                  {user.emailVerified ? 'Verified' : 'Verification pending'} ·{' '}
                  {cloudCreations.length} cloud creations
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void syncThemeToCloud(settings.theme)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Sync Theme Now
                </button>
                <button
                  type="button"
                  onClick={() => void signOutUser()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-color)',
                color: 'var(--accent-fg)',
              }}
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}</span>
            </button>
          )}
        </section>

        {/* DATA & EXPORT */}
        <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Workspace Data & Storage
            </h3>
            <p className="text-xs text-[var(--text-muted)] font-mono">
              {health?.storageAdapter ?? 'FileStorageAdapter'} ·{' '}
              {health?.storageLocation ?? './data/jarvis-db.json'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/export"
              download="jarvis-export.json"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Workspace JSON</span>
            </a>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/30 text-xs font-medium text-red-400 hover:bg-red-500/10 cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All Conversations</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClear()}
                  className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-medium cursor-pointer"
                >
                  {clearing ? 'Clearing...' : 'Confirm Clear All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] cursor-pointer"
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
