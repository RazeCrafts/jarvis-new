import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUp,
  CheckSquare,
  Compass,
  Gamepad2,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Workflow,
  X,
} from 'lucide-react';
import { jarvisApi } from '../client/api';
import type {
  AutomationWorkflow,
  ConversationSummary,
  CustomSkill,
  HealthInfo,
  HomeWidgetConfig,
  MemoryItem,
  NavSection,
  ProviderStatus,
  RouteDecision,
  RoutingTaskType,
  TaskSummary,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface HomeViewProps {
  settings: UserSettings;
  health: HealthInfo | null;
  providers: ProviderStatus[];
  conversations: ConversationSummary[];
  tasks: TaskSummary[];
  memories: MemoryItem[];
  skills: CustomSkill[];
  automations: AutomationWorkflow[];
  onStartPrompt: (
    prompt: string,
    providerId?: string,
    model?: string,
    taskType?: RoutingTaskType,
  ) => void;
  onStartTask: (goal: string) => void;
  onOpenConversation: (id: string) => void;
  onOpenTask: (id: string) => void;
  onNavigate: (section: NavSection) => void;
  onUpdateWidgets: (widgets: HomeWidgetConfig[]) => void;
}

const QUICK_STARTS = [
  {
    title: 'Summarize workspace priorities',
    prompt: 'Review my recent threads and outline the key priorities I should tackle next.',
    mode: 'assistant' as const,
  },
  {
    title: 'Create a structured execution brief',
    prompt:
      'Create a structured 30-day execution checklist for launching a personal productivity workspace and save it as a downloadable markdown deliverable.',
    mode: 'task' as const,
  },
  {
    title: 'Compare architectural trade-offs',
    prompt:
      'Compare local SQLite versus cloud document storage for a desktop personal assistant, covering latency, privacy, and sync.',
    mode: 'assistant' as const,
  },
  {
    title: 'Draft a recurring morning briefing workflow',
    prompt:
      'Inspect my saved conversations, summarize open questions, and produce a concise morning action report as a markdown artifact.',
    mode: 'task' as const,
  },
];

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechConstructor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function HomeView({
  settings,
  health,
  providers,
  conversations,
  tasks,
  memories,
  skills,
  automations,
  onStartPrompt,
  onStartTask,
  onOpenConversation,
  onOpenTask,
  onNavigate,
  onUpdateWidgets,
}: HomeViewProps) {
  const [promptInput, setPromptInput] = useState('');
  const [composerMode, setComposerMode] = useState<'assistant' | 'task'>('assistant');
  const [selectedProvider, setSelectedProvider] = useState<string>(
    settings.preferredProvider || 'auto',
  );
  const [selectedModel, setSelectedModel] = useState<string>(
    settings.preferredModel || 'auto',
  );
  const [routePromptPending, setRoutePromptPending] = useState<{
    prompt: string;
    decision: RouteDecision;
  } | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [customizing, setCustomizing] = useState(false);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechConstructor()), []);
  const activeProviderObj = useMemo(
    () => providers.find((p) => p.id === selectedProvider),
    [providers, selectedProvider],
  );

  useEffect(() => {
    setSelectedProvider(settings.preferredProvider || 'auto');
    setSelectedModel(settings.preferredModel || 'auto');
  }, [settings.preferredProvider, settings.preferredModel]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const enabledWidgets = new Set(
    settings.homeWidgets.filter((w) => w.enabled).map((w) => w.id),
  );

  const toggleWidget = (id: HomeWidgetConfig['id']) => {
    onUpdateWidgets(
      settings.homeWidgets.map((w) => (w.id === id ? { ...w, enabled: !w.enabled } : w)),
    );
  };

  const handleSubmit = async () => {
    const trimmed = promptInput.trim();
    if (!trimmed || routeLoading) return;

    if (composerMode === 'task') {
      setPromptInput('');
      setRoutePromptPending(null);
      onStartTask(trimmed);
      return;
    }

    if (settings.routingMode === 'ask_confirm') {
      setRouteLoading(true);
      try {
        const decision = await jarvisApi.recommendRoute({
          prompt: trimmed,
          providerId: selectedProvider !== 'auto' ? selectedProvider : undefined,
          model: selectedModel !== 'auto' ? selectedModel : undefined,
        });
        setPromptInput('');
        setRoutePromptPending({ prompt: trimmed, decision });
        return;
      } catch {
        // Fall through to stream so server surfaces a clear missing-secret message if unconfigured
      } finally {
        setRouteLoading(false);
      }
    }

    setPromptInput('');
    setRoutePromptPending(null);
    onStartPrompt(
      trimmed,
      selectedProvider,
      selectedModel !== 'auto' ? selectedModel : undefined,
    );
  };

  const handleToggleVoice = () => {
    const Ctor = getSpeechConstructor();
    if (!Ctor) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new Ctor();
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript ?? '')
        .join(' ')
        .trim();
      if (transcript) {
        setPromptInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const configuredProviders = providers.filter((p) => p.configured);
  const activeMemoriesCount = memories.filter((m) => m.enabled).length;
  const activeSkillsCount = skills.filter((s) => s.enabled).length;
  const activeAutosCount = automations.filter((a) => a.enabled).length;

  return (
    <div className="flex-1 overflow-y-auto studio-ambient">
      <div className="max-w-4xl mx-auto px-5 sm:px-8 pt-10 pb-16 space-y-12">
        {/* Centered Open-Assistant Focal Canvas */}
        <section className="max-w-3xl mx-auto pt-4 space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <AssistantAvatar
              styleId={settings.avatarStyle}
              name={settings.assistantName}
              size="lg"
            />
            <h2 className="font-display text-3xl sm:text-[34px] font-semibold tracking-tight text-balance text-[var(--text-primary)]">
              What are we moving forward?
            </h2>
            <p className="text-sm text-[var(--text-secondary)] max-w-xl">
              {settings.assistantName} routes across your configured models, checks long-term
              memory, and plans verifiable tasks under your approval rules.
            </p>
          </div>

          {/* Spatial Prompt Dock */}
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] shadow-lg overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[var(--border-hairline)]">
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-elevated)]">
                <button
                  type="button"
                  onClick={() => setComposerMode('assistant')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    composerMode === 'assistant'
                      ? 'bg-[var(--surface-bg)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Ask Assistant</span>
                </button>
                <button
                  type="button"
                  onClick={() => setComposerMode('task')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    composerMode === 'task'
                      ? 'bg-[var(--surface-bg)] text-[var(--text-primary)] shadow-xs'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Plan Task</span>
                </button>
              </div>

              {composerMode === 'assistant' && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedProvider}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedProvider(next);
                      setSelectedModel('auto');
                    }}
                    aria-label="Select model provider"
                    className="text-xs bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none cursor-pointer"
                  >
                    <option value="auto" className="bg-[var(--surface-bg)]">
                      {settings.routingMode === 'ask_confirm'
                        ? 'Ask First (Recommend)'
                        : `Auto Router (${health?.activeModel || 'Best Match'})`}
                    </option>
                    {providers
                      .filter((p) => p.id !== 'windows-agent')
                      .map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          disabled={!p.configured}
                          className="bg-[var(--surface-bg)]"
                        >
                          {p.name}
                          {p.configured ? ` · ${p.model}` : ' (Not set)'}
                        </option>
                      ))}
                  </select>

                  {selectedProvider !== 'auto' && activeProviderObj && (
                    <select
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value)}
                      aria-label="Select model"
                      className="text-xs font-mono bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none cursor-pointer max-w-[160px]"
                    >
                      <option value="auto" className="bg-[var(--surface-bg)]">
                        {activeProviderObj.model}
                      </option>
                      {activeProviderObj.models
                        .filter((m) => m !== activeProviderObj.model)
                        .map((m) => (
                          <option key={m} value={m} className="bg-[var(--surface-bg)]">
                            {m}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              )}
            </div>

            <div className="p-4">
              <textarea
                rows={3}
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder={
                  composerMode === 'task'
                    ? `Describe a multi-step goal for ${settings.assistantName} to plan, execute, and verify...`
                    : `Ask ${settings.assistantName} anything, brainstorm, or inspect a topic...`
                }
                className="w-full resize-none bg-transparent text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none leading-relaxed"
              />

              <div className="mt-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                  <span>
                    {settings.memoryEnabled
                      ? `${activeMemoriesCount} active memories`
                      : 'Memory paused'}
                  </span>
                  <span>·</span>
                  <span>
                    {configuredProviders.length > 0
                      ? `${configuredProviders.length} provider${configuredProviders.length === 1 ? '' : 's'} ready`
                      : 'Set API secret to run'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {settings.voiceEnabled && speechSupported && (
                    <button
                      type="button"
                      onClick={handleToggleVoice}
                      className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border border-[var(--border-hairline)] transition-colors cursor-pointer ${
                        listening
                          ? 'text-red-400 border-red-500/40 bg-red-500/10'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                      }`}
                      title={listening ? 'Stop voice dictation' : 'Voice dictation'}
                      aria-label={listening ? 'Stop voice dictation' : 'Voice dictation'}
                    >
                      {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleSubmit()}
                    disabled={!promptInput.trim() || routeLoading}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-opacity whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: 'var(--accent-color)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <span>
                      {routeLoading
                        ? 'Picking model...'
                        : composerMode === 'task'
                          ? 'Plan Task'
                          : settings.routingMode === 'ask_confirm'
                            ? 'Suggest & Send'
                            : 'Send'}
                    </span>
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Ask-Before-Send Route Confirmation Prompt */}
          {routePromptPending && (
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 space-y-3 shadow-md">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <Sparkles
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--accent-color)' }}
                    />
                    <span>
                      Choose model for {routePromptPending.decision.taskType.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {routePromptPending.decision.reason}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRoutePromptPending(null)}
                  className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  aria-label="Cancel route choice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pending = routePromptPending;
                    setRoutePromptPending(null);
                    onStartPrompt(
                      pending.prompt,
                      pending.decision.providerId,
                      pending.decision.model,
                      pending.decision.taskType,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <span>
                    Use Recommended: {routePromptPending.decision.providerName} ·{' '}
                    {routePromptPending.decision.model}
                  </span>
                </button>

                {routePromptPending.decision.candidates
                  .filter((c) => c.providerId !== routePromptPending.decision.providerId)
                  .slice(0, 4)
                  .map((c) => (
                    <button
                      key={c.providerId}
                      type="button"
                      onClick={() => {
                        const pending = routePromptPending;
                        setRoutePromptPending(null);
                        onStartPrompt(
                          pending.prompt,
                          c.providerId,
                          c.model,
                          pending.decision.taskType,
                        );
                      }}
                      className="px-3 py-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-primary)] cursor-pointer"
                    >
                      {c.providerName} · {c.model}
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Quick Starts */}
          {enabledWidgets.has('quick_actions') && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {QUICK_STARTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      item.mode === 'task'
                        ? onStartTask(item.prompt)
                        : onStartPrompt(item.prompt, selectedProvider)
                    }
                    className="group flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)]/70 hover:bg-[var(--surface-elevated)] text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5 line-clamp-1">
                        {item.mode === 'task' ? 'Task Plan' : 'Conversation'} · {item.prompt}
                      </p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] shrink-0 mt-0.5 transition-colors" />
                  </button>
                ))}
              </div>

              {/* Dedicated AI Studios Launchpad */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(
                  [
                    {
                      section: 'live' as NavSection,
                      title: 'Live & Audio',
                      sub: 'Voice, Translate, TTS',
                      icon: Radio,
                    },
                    {
                      section: 'studio' as NavSection,
                      title: 'Media & Docs',
                      sub: 'Image, Music, Video',
                      icon: Sparkles,
                    },
                    {
                      section: 'research' as NavSection,
                      title: 'Research & Decide',
                      sub: 'Deep Agent, Scoring',
                      icon: Compass,
                    },
                    {
                      section: 'maps' as NavSection,
                      title: 'Maps & Places',
                      sub: 'Routes & Grounding',
                      icon: MapPin,
                    },
                    {
                      section: 'worlds' as NavSection,
                      title: '3D & Worlds',
                      sub: 'Game, Craft, Genie 4',
                      icon: Gamepad2,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.section}
                      type="button"
                      onClick={() => onNavigate(item.section)}
                      className="flex flex-col items-start gap-1 p-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)]/60 hover:bg-[var(--surface-elevated)] text-left transition-colors cursor-pointer"
                    >
                      <span style={{ color: 'var(--accent-color)' }}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="text-xs font-medium text-[var(--text-primary)] mt-1">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] line-clamp-1">
                        {item.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Studio Digest Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
            <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Workspace Overview
            </h3>
            <button
              type="button"
              onClick={() => setCustomizing((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{customizing ? 'Done' : 'Customize layout'}</span>
            </button>
          </div>

          {customizing && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pb-2">
              {settings.homeWidgets.map((w) => (
                <label
                  key={w.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)]">{w.label}</p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {w.description}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={w.enabled}
                    onChange={() => toggleWidget(w.id)}
                    className="h-4 w-4 accent-[var(--accent-color)]"
                  />
                </label>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Active & Recent Tasks */}
            {enabledWidgets.has('active_tasks') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Recent Tasks
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Open Tasks
                  </button>
                </div>

                {tasks.length === 0 ? (
                  <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-muted)]">
                    No tasks planned yet. Switch the prompt dock to Plan Task to run a structured
                    workflow.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                    {tasks.slice(0, 4).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onOpenTask(t.id)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-elevated)]/60 text-left transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                            {t.title}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] tabular-nums mt-0.5">
                            {t.status.replace(/_/g, ' ')} · {t.completedSteps}/{t.totalSteps} steps
                            {t.artifactCount > 0 ? ` · ${t.artifactCount} files` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                          {formatRelativeTime(t.updatedAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Recent Conversations */}
            {enabledWidgets.has('recent_conversations') && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    Recent Threads
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('assistant')}
                    className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Open Assistant
                  </button>
                </div>

                {conversations.length === 0 ? (
                  <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-muted)]">
                    No saved conversations yet. Send a message above to start your first thread.
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                    {conversations.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onOpenConversation(c.id)}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-elevated)]/60 text-left transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                            {c.title}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                            {c.messageCount} messages · {c.lastMessagePreview || 'Empty thread'}
                          </p>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                          {formatRelativeTime(c.updatedAt)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Compact System Readiness Strip */}
          {enabledWidgets.has('system_readiness') && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-4 px-4 py-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[var(--text-secondary)]">
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">Models:</strong>{' '}
                  {configuredProviders.length > 0
                    ? configuredProviders.map((p) => p.name).join(', ')
                    : 'Not configured'}
                </span>
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">Memory:</strong>{' '}
                  <span className="tabular-nums">{activeMemoriesCount}</span> active
                </span>
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">Skills:</strong>{' '}
                  <span className="tabular-nums">{activeSkillsCount}</span> active
                </span>
                <span>
                  <strong className="font-medium text-[var(--text-primary)]">Workflows:</strong>{' '}
                  <span className="tabular-nums">{activeAutosCount}</span> enabled
                </span>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('automations')}
                  className="inline-flex items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Workflow className="w-3.5 h-3.5" />
                  <span>Automations</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('connections')}
                  className="font-medium cursor-pointer"
                  style={{ color: 'var(--accent-color)' }}
                >
                  Manage connections
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
