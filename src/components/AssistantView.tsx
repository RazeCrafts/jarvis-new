import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  BookmarkPlus,
  Brain,
  Check,
  CheckSquare,
  Columns2,
  Copy,
  ExternalLink,
  Globe,
  History,
  LocateFixed,
  MapPin,
  Mic,
  MicOff,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { jarvisApi, type CompareResultItem } from '../client/api';
import type {
  Conversation,
  ConversationSummary,
  GroundingMode,
  MemoryCategory,
  MemoryItem,
  ProviderStatus,
  RouteDecision,
  RoutingMode,
  RoutingTaskType,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';
import { SafeMarkdown } from './SafeMarkdown';

const GEMINI_TIER_PRESETS = [
  { id: 'gemini-4-hydrogen', label: '4 Hydrogen (Balanced)' },
  { id: 'gemini-4-carbon', label: '4 Carbon (Deep Think)' },
  { id: 'gemini-4-neon', label: '4 Neon (Agentic)' },
  { id: 'gemini-3.1-flash-lite', label: '3.1 Flash Lite (Fast)' },
] as const;

interface AssistantViewProps {
  settings: UserSettings;
  providers: ProviderStatus[];
  memories: MemoryItem[];
  conversations: ConversationSummary[];
  activeConversation: Conversation | null;
  isStreaming: boolean;
  streamError: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onSendMessage: (
    message: string,
    providerId?: string,
    model?: string,
    taskType?: RoutingTaskType,
    groundingMode?: GroundingMode,
    userLocation?: { latitude: number; longitude: number },
  ) => void;
  onCreateTaskFromPrompt: (goal: string, conversationId?: string) => void;
  onSaveMemory: (input: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => Promise<unknown>;
  onToggleMemoryEnabled: (enabled: boolean) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => Promise<void>;
  onStopGeneration: () => void;
  onRegenerate: () => void;
  onDismissError: () => void;
}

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

export function AssistantView({
  settings,
  providers,
  memories,
  conversations,
  activeConversation,
  isStreaming,
  streamError,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onSendMessage,
  onCreateTaskFromPrompt,
  onSaveMemory,
  onToggleMemoryEnabled,
  onUpdateSettings,
  onStopGeneration,
  onRegenerate,
  onDismissError,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [threadsOpen, setThreadsOpen] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState(
    settings.preferredProvider || 'auto',
  );
  const [selectedModel, setSelectedModel] = useState(
    settings.preferredModel || 'auto',
  );
  const [routePromptPending, setRoutePromptPending] = useState<{
    prompt: string;
    decision: RouteDecision;
  } | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);

  // Side-by-side compare mode
  const [compareMode, setCompareMode] = useState(false);
  const [compareTargetA, setCompareTargetA] = useState('gemini');
  const [compareTargetB, setCompareTargetB] = useState('groq');
  const [compareBusy, setCompareBusy] = useState(false);
  const [comparePromptLabel, setComparePromptLabel] = useState<string | null>(null);
  const [compareResults, setCompareResults] = useState<CompareResultItem[] | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedMemId, setSavedMemId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [neuralSpeakingId, setNeuralSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const [groundingMode, setGroundingMode] = useState<GroundingMode>('none');
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locating, setLocating] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const neuralAudioRef = useRef<HTMLAudioElement | null>(null);

  const speechSupported = useMemo(() => Boolean(getSpeechConstructor()), []);
  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const aiProviders = useMemo(
    () => providers.filter((p) => p.id !== 'windows-agent'),
    [providers],
  );
  const readyProviders = useMemo(
    () => aiProviders.filter((p) => p.configured),
    [aiProviders],
  );
  const activeProviderObj = useMemo(
    () => aiProviders.find((p) => p.id === selectedProvider),
    [aiProviders, selectedProvider],
  );

  useEffect(() => {
    setSelectedProvider(settings.preferredProvider || 'auto');
    setSelectedModel(settings.preferredModel || 'auto');
  }, [settings.preferredProvider, settings.preferredModel]);

  useEffect(() => {
    if (readyProviders.length >= 2) {
      if (!readyProviders.some((p) => p.id === compareTargetA)) {
        setCompareTargetA(readyProviders[0].id);
      }
      if (!readyProviders.some((p) => p.id === compareTargetB)) {
        setCompareTargetB(readyProviders[1].id);
      }
    }
  }, [readyProviders, compareTargetA, compareTargetB]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: isStreaming ? 'auto' : 'smooth' });
  }, [activeConversation?.messages, isStreaming, compareResults]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      neuralAudioRef.current?.pause();
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [ttsSupported]);

  const handleRequestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setLocating(false);
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 7000 },
    );
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming || routeLoading || compareBusy) return;

    if (compareMode) {
      setInput('');
      setCompareBusy(true);
      setComparePromptLabel(trimmed);
      try {
        const res = await jarvisApi.compareModels({
          prompt: trimmed,
          targets: [
            { providerId: compareTargetA },
            { providerId: compareTargetB },
          ],
        });
        setCompareResults(res.results);
      } catch (err) {
        setCompareResults([
          {
            providerId: compareTargetA,
            model: 'compare',
            latencyMs: 0,
            error: err instanceof Error ? err.message : 'Comparison failed.',
          },
        ]);
      } finally {
        setCompareBusy(false);
      }
      return;
    }

    const effectiveProvider =
      groundingMode !== 'none' ? 'gemini' : selectedProvider;
    const effectiveModel =
      groundingMode !== 'none' && selectedProvider !== 'gemini'
        ? 'gemini-4-hydrogen'
        : selectedModel !== 'auto'
          ? selectedModel
          : undefined;

    if (settings.routingMode === 'ask_confirm' && groundingMode === 'none') {
      setRouteLoading(true);
      try {
        const decision = await jarvisApi.recommendRoute({
          prompt: trimmed,
          providerId: selectedProvider !== 'auto' ? selectedProvider : undefined,
          model: selectedModel !== 'auto' ? selectedModel : undefined,
        });
        setInput('');
        setRoutePromptPending({ prompt: trimmed, decision });
        return;
      } catch {
        // Fall through to stream so server surfaces missing-secret notice cleanly
      } finally {
        setRouteLoading(false);
      }
    }

    setInput('');
    setRoutePromptPending(null);
    onSendMessage(
      trimmed,
      effectiveProvider,
      effectiveModel,
      undefined,
      groundingMode,
      groundingMode === 'google_maps' && userLocation ? userLocation : undefined,
    );
  };

  const handleCopy = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleRememberMessage = async (msgId: string, text: string) => {
    const snippet = text.replace(/\s+/g, ' ').trim();
    if (!snippet) return;
    const title = snippet.slice(0, 64);
    await onSaveMemory({
      category: 'fact',
      title: title.length === 64 ? `${title}...` : title,
      content: snippet.slice(0, 1400),
    });
    setSavedMemId(msgId);
    setTimeout(() => setSavedMemId(null), 2000);
  };

  const handleSpeak = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    if (speakingId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#`*]/g, ''));
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  const handleNeuralSpeak = async (msgId: string, text: string) => {
    if (neuralSpeakingId === msgId) {
      neuralAudioRef.current?.pause();
      neuralAudioRef.current = null;
      setNeuralSpeakingId(null);
      return;
    }
    neuralAudioRef.current?.pause();
    neuralAudioRef.current = null;
    setNeuralSpeakingId(msgId);
    try {
      const clean = text.replace(/[#`*]/g, '').slice(0, 1200);
      const res = await jarvisApi.synthesizeSpeech({
        text: clean,
        voiceName: 'Zephyr',
        model: 'gemini-3.8-flash-lite-tts',
      });
      const audio = new Audio(res.audioDataUrl);
      neuralAudioRef.current = audio;
      audio.onended = () => setNeuralSpeakingId(null);
      audio.onerror = () => setNeuralSpeakingId(null);
      await audio.play();
    } catch {
      setNeuralSpeakingId(null);
      handleSpeak(msgId, text);
    }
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
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const messages = activeConversation?.messages ?? [];
  const lastAssistantIdx = messages.map((m) => m.role).lastIndexOf('assistant');
  const activeMemoriesCount = memories.filter((m) => m.enabled).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Contextual Top Bar inside Assistant Studio */}
      <div className="h-12 px-4 lg:px-6 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--canvas-bg)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setThreadsOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] hover:bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5" />
            <span>Threads ({conversations.length})</span>
          </button>

          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
            {activeConversation?.title || 'New thread'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleMemoryEnabled(!settings.memoryEnabled)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              settings.memoryEnabled
                ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] text-[var(--text-muted)]'
            }`}
            title="Toggle long-term memory injection"
          >
            <Brain className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              Memory {settings.memoryEnabled ? `(${activeMemoriesCount})` : 'Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setCompareMode((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              compareMode
                ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
            title="Compare two AI models side-by-side"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Compare</span>
          </button>

          <select
            value={settings.routingMode}
            onChange={(e) =>
              void onUpdateSettings({ routingMode: e.target.value as RoutingMode })
            }
            aria-label="Routing mode"
            className="hidden sm:inline-block px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none cursor-pointer"
          >
            <option value="auto_route">Auto Route</option>
            <option value="ask_confirm">Ask First</option>
            <option value="manual">Pinned</option>
          </select>

          <select
            value={selectedProvider}
            onChange={(e) => {
              const next = e.target.value;
              setSelectedProvider(next);
              setSelectedModel('auto');
            }}
            aria-label="Select AI model provider"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none cursor-pointer max-w-[140px] sm:max-w-[180px]"
          >
            <option value="auto">Auto Router</option>
            {aiProviders.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.configured}>
                {p.name}
                {p.configured ? '' : ' (Not set)'}
              </option>
            ))}
          </select>

          {selectedProvider !== 'auto' && activeProviderObj && (
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              aria-label="Select model ID"
              className="hidden lg:inline-block px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus:outline-none cursor-pointer max-w-[170px]"
            >
              <option value="auto">{activeProviderObj.model}</option>
              {activeProviderObj.models
                .filter((m) => m !== activeProviderObj.model)
                .map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            onClick={onNewConversation}
            disabled={isStreaming}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--accent-color)',
              color: 'var(--accent-fg)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New</span>
          </button>
        </div>
      </div>

      {/* Main Centered Message Canvas */}
      <div className="flex-1 overflow-y-auto">
        {messages.length === 0 ? (
          <div className="max-w-2xl mx-auto px-5 pt-16 pb-12 text-center space-y-5">
            <div className="flex justify-center">
              <AssistantAvatar
                styleId={settings.avatarStyle}
                name={settings.assistantName}
                size="lg"
              />
            </div>
            <h2 className="font-display text-2xl font-semibold text-[var(--text-primary)]">
              Open Assistant Workspace
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Switch effortlessly across Gemini 4 tiers or external AI providers, toggle live Google
              Search &amp; Google Maps grounding, or promote a request into a verifiable task.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {GEMINI_TIER_PRESETS.map((tier) => {
                const active = selectedProvider === 'gemini' && selectedModel === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => {
                      setSelectedProvider('gemini');
                      setSelectedModel(tier.id);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                      active
                        ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tier.label}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-8">
            {messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = idx === lastAssistantIdx;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl px-4 py-3 bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[15px] leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                      {msg.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <AssistantAvatar
                    styleId={settings.avatarStyle}
                    name={settings.assistantName}
                    size="sm"
                  />
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                      <span className="font-medium text-[var(--text-primary)]">
                        {settings.assistantName}
                      </span>
                      {msg.providerId && (
                        <>
                          <span>·</span>
                          <span>{msg.providerId}</span>
                        </>
                      )}
                      {msg.model && (
                        <>
                          <span>·</span>
                          <span className="font-mono">{msg.model}</span>
                        </>
                      )}
                      {msg.routedTaskType && (
                        <>
                          <span>·</span>
                          <span>{msg.routedTaskType.replace(/_/g, ' ')}</span>
                        </>
                      )}
                      {msg.latencyMs !== undefined && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">{(msg.latencyMs / 1000).toFixed(1)}s</span>
                        </>
                      )}
                      {msg.failoverFrom && (
                        <>
                          <span>·</span>
                          <span className="text-amber-400">
                            Switched from {msg.failoverFrom}
                            {msg.failoverReason ? ` (${msg.failoverReason})` : ''}
                          </span>
                        </>
                      )}
                      {msg.status === 'streaming' && (
                        <>
                          <span>·</span>
                          <span style={{ color: 'var(--accent-color)' }}>Streaming...</span>
                        </>
                      )}
                      {msg.status === 'stopped' && (
                        <>
                          <span>·</span>
                          <span>Stopped</span>
                        </>
                      )}
                    </div>

                    {msg.content ? (
                      <SafeMarkdown content={msg.content} />
                    ) : msg.status === 'streaming' ? (
                      <p className="text-sm text-[var(--text-muted)]">Thinking...</p>
                    ) : null}

                    {msg.errorMessage && (
                      <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                        {msg.errorMessage}
                      </div>
                    )}

                    {msg.groundingSources && msg.groundingSources.length > 0 && (
                      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-3 space-y-1.5">
                        <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                          Grounded Sources
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {msg.groundingSources.map((src, sIdx) => (
                            <a
                              key={`${src.uri}-${sIdx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] hover:border-[var(--accent-color)] text-xs text-[var(--text-primary)]"
                            >
                              <span className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                                {src.kind}
                              </span>
                              <span className="truncate max-w-[200px]">{src.title}</span>
                              <ExternalLink className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.status !== 'streaming' && msg.content && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[var(--text-muted)]">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleRememberMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>
                            {savedMemId === msg.id ? 'Saved to Memory' : 'Remember'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleNeuralSpeak(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          title="Read aloud with Gemini Neural TTS"
                        >
                          {neuralSpeakingId === msg.id ? (
                            <VolumeX className="w-3.5 h-3.5" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {neuralSpeakingId === msg.id ? 'Stop Neural TTS' : 'Neural Voice'}
                          </span>
                        </button>

                        {settings.voiceEnabled && ttsSupported && (
                          <button
                            type="button"
                            onClick={() => handleSpeak(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            {speakingId === msg.id ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>{speakingId === msg.id ? 'Stop voice' : 'Quick Read'}</span>
                          </button>
                        )}

                        {isLastAssistant && (
                          <button
                            type="button"
                            onClick={onRegenerate}
                            disabled={isStreaming}
                            className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {compareResults && (
              <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      Side-by-Side Comparison
                    </p>
                    {comparePromptLabel && (
                      <p className="text-xs text-[var(--text-muted)] truncate max-w-xl">
                        Prompt: {comparePromptLabel}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCompareResults(null)}
                    className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    aria-label="Close comparison"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {compareResults.map((res, idx) => (
                    <div
                      key={`${res.providerId}-${idx}`}
                      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] p-4 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--text-primary)]">
                            {res.providerId} · <span className="font-mono">{res.model}</span>
                          </span>
                          <span className="text-[var(--text-muted)] tabular-nums">
                            {(res.latencyMs / 1000).toFixed(1)}s
                          </span>
                        </div>
                        {res.error ? (
                          <p className="text-xs text-red-400">{res.error}</p>
                        ) : (
                          <SafeMarkdown content={res.text || ''} />
                        )}
                      </div>

                      {res.text && (
                        <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleCopy(`cmp-${idx}`, res.text || '')}
                            className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            {copiedId === `cmp-${idx}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedId === `cmp-${idx}` ? 'Copied' : 'Copy'}</span>
                          </button>

                          {comparePromptLabel && (
                            <button
                              type="button"
                              onClick={() => {
                                const prompt = comparePromptLabel;
                                setCompareMode(false);
                                setCompareResults(null);
                                onSendMessage(prompt, res.providerId, res.model);
                              }}
                              className="font-medium cursor-pointer"
                              style={{ color: 'var(--accent-color)' }}
                            >
                              Continue with {res.providerId}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        )}
      </div>

      {/* Centered Composer Dock */}
      <div className="px-4 sm:px-6 pb-5 pt-2 bg-gradient-to-t from-[var(--canvas-bg)] via-[var(--canvas-bg)] to-transparent shrink-0">
        <div className="max-w-3xl mx-auto space-y-2.5">
          {streamError && (
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
              <span>{streamError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="p-0.5 hover:opacity-80 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {routePromptPending && (
            <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 space-y-2.5 shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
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
                  aria-label="Cancel route selection"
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
                    onSendMessage(
                      pending.prompt,
                      pending.decision.providerId,
                      pending.decision.model,
                      pending.decision.taskType,
                    );
                  }}
                  className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  Use Recommended: {routePromptPending.decision.providerName} ·{' '}
                  {routePromptPending.decision.model}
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
                        onSendMessage(
                          pending.prompt,
                          c.providerId,
                          c.model,
                          pending.decision.taskType,
                        );
                      }}
                      className="px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-primary)] cursor-pointer"
                    >
                      {c.providerName} · {c.model}
                    </button>
                  ))}
              </div>
            </div>
          )}

          {compareMode && (
            <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                Compare 2 Models Side-by-Side
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={compareTargetA}
                  onChange={(e) => setCompareTargetA(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  {aiProviders.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.configured}>
                      A: {p.name} ({p.configured ? p.model : 'Not set'})
                    </option>
                  ))}
                </select>
                <span className="text-[var(--text-muted)]">vs</span>
                <select
                  value={compareTargetB}
                  onChange={(e) => setCompareTargetB(e.target.value)}
                  className="px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-xs text-[var(--text-primary)]"
                >
                  {aiProviders.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.configured}>
                      B: {p.name} ({p.configured ? p.model : 'Not set'})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Grounding Mode Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGroundingMode('none')}
                className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                  groundingMode === 'none'
                    ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[var(--text-secondary)]'
                }`}
              >
                Standard Chat
              </button>
              <button
                type="button"
                onClick={() => setGroundingMode('google_search')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                  groundingMode === 'google_search'
                    ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[var(--text-secondary)]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Google Search</span>
              </button>
              <button
                type="button"
                onClick={() => setGroundingMode('google_maps')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                  groundingMode === 'google_maps'
                    ? 'border-[var(--accent-color)] bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-bg)] text-[var(--text-secondary)]'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Google Maps</span>
              </button>

              {groundingMode === 'google_maps' && (
                <button
                  type="button"
                  disabled={locating}
                  onClick={handleRequestLocation}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <LocateFixed className="w-3 h-3" />
                  <span>
                    {locating
                      ? 'Locating...'
                      : userLocation
                        ? `${userLocation.latitude.toFixed(2)}, ${userLocation.longitude.toFixed(2)}`
                        : 'Attach GPS'}
                  </span>
                </button>
              )}
            </div>

            {groundingMode !== 'none' && (
              <span className="text-[11px] text-[var(--text-muted)]">
                Grounded via Gemini with live citations
              </span>
            )}
          </div>

          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] px-4 py-3 shadow-lg flex items-end gap-2.5">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                compareMode
                  ? `Compare ${compareTargetA} vs ${compareTargetB} on a prompt...`
                  : groundingMode === 'google_search'
                    ? 'Ask with live Google Search grounding...'
                    : groundingMode === 'google_maps'
                      ? 'Ask for nearby places, hours, ratings, or routes...'
                      : `Message ${settings.assistantName}...`
              }
              className="flex-1 resize-none bg-transparent text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none leading-relaxed max-h-40"
            />

            <div className="flex items-center gap-1.5 shrink-0">
              {input.trim().length > 12 && !isStreaming && (
                <button
                  type="button"
                  onClick={() => {
                    const goal = input.trim();
                    setInput('');
                    onCreateTaskFromPrompt(goal, activeConversation?.id);
                  }}
                  className="hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
                  title="Plan and execute this as a structured multi-step task"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>As Task</span>
                </button>
              )}

              {settings.voiceEnabled && speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  className={`w-9 h-9 rounded-xl inline-flex items-center justify-center border border-[var(--border-hairline)] transition-colors cursor-pointer ${
                    listening
                      ? 'text-red-400 border-red-500/40 bg-red-500/10'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                  }`}
                  title={listening ? 'Stop dictation' : 'Voice dictation'}
                  aria-label="Voice dictation"
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopGeneration}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!input.trim() || routeLoading || compareBusy}
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-opacity"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                  aria-label="Send message"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Slide-Over Threads Drawer */}
      {threadsOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setThreadsOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-[var(--surface-bg)] border-r border-[var(--border-strong)] flex flex-col shadow-2xl">
            <div className="h-13 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <span className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Conversation Threads
              </span>
              <button
                type="button"
                onClick={() => setThreadsOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="Close threads"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 border-b border-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => {
                  onNewConversation();
                  setThreadsOpen(false);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Thread</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {conversations.length === 0 ? (
                <p className="px-3 py-6 text-xs text-[var(--text-muted)] text-center">
                  No saved threads yet.
                </p>
              ) : (
                conversations.map((conv) => {
                  const active = activeConversation?.id === conv.id;
                  const editing = editingId === conv.id;
                  return (
                    <div
                      key={conv.id}
                      className={`group rounded-xl px-3 py-2.5 transition-colors ${
                        active
                          ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--surface-hover)]/60 text-[var(--text-secondary)]'
                      }`}
                    >
                      {editing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && editingTitle.trim()) {
                                void onRenameConversation(conv.id, editingTitle.trim());
                                setEditingId(null);
                              } else if (e.key === 'Escape') {
                                setEditingId(null);
                              }
                            }}
                            autoFocus
                            className="flex-1 bg-[var(--canvas-bg)] border border-[var(--border-strong)] rounded px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (editingTitle.trim()) {
                                void onRenameConversation(conv.id, editingTitle.trim());
                              }
                              setEditingId(null);
                            }}
                            className="p-1 text-[var(--text-primary)] cursor-pointer"
                            aria-label="Save title"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(conv.id);
                              setThreadsOpen(false);
                            }}
                            className="flex-1 min-w-0 text-left cursor-pointer"
                          >
                            <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {conv.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5 tabular-nums">
                              {conv.messageCount} msgs ·{' '}
                              {conv.lastMessagePreview || 'Empty thread'}
                            </p>
                          </button>

                          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(conv.id);
                                setEditingTitle(conv.title);
                              }}
                              className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                              title="Rename"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteConversation(conv.id)}
                              className="p-1 rounded hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400 cursor-pointer"
                              title="Delete"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
