import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Command, Menu, Palette, X } from 'lucide-react';
import { jarvisApi } from './client/api';
import { applyAppearance, THEME_PRESETS } from './client/theme';
import { AssistantView } from './components/AssistantView';
import { AutomationsView } from './components/AutomationsView';
import { CommandPalette } from './components/CommandPalette';
import { ConnectionsView } from './components/ConnectionsView';
import { CreativeStudioView } from './components/CreativeStudioView';
import { HomeView } from './components/HomeView';
import { LibraryMemoryView } from './components/LibraryMemoryView';
import { LiveStudioView } from './components/LiveStudioView';
import { MapsView } from './components/MapsView';
import { ModelsBar } from './components/ModelsBar';
import { ResearchDecideView } from './components/ResearchDecideView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { TasksView } from './components/TasksView';
import { WorldsStudioView } from './components/WorldsStudioView';
import { useFirebase } from './lib/firebase';
import {
  DEFAULT_USER_SETTINGS,
  type AutomationCadence,
  type AutomationWorkflow,
  type ChatMessage,
  type Conversation,
  type ConversationSummary,
  type CustomSkill,
  type DesktopPairingRecord,
  type GroundingMode,
  type HealthInfo,
  type HomeWidgetConfig,
  type MemoryCategory,
  type MemoryItem,
  type NavSection,
  type PermissionLevel,
  type ProviderStatus,
  type RoutingTaskType,
  type TaskRecord,
  type TaskSummary,
  type ThemeMode,
  type ToolInfo,
  type UsageRecord,
  type UserSettings,
} from './shared/types';

const SECTION_TITLES: Record<NavSection, string> = {
  home: 'Studio Home',
  assistant: 'Assistant',
  live: 'Live Voice, Translate & Audio',
  studio: 'Creative Media & Document Studio',
  research: 'Deep Research & Decisions',
  maps: 'Maps, Places & Routes',
  worlds: '3D Game, Craft & Genie Worlds',
  tasks: 'Task Orchestrator',
  automations: 'Automations & Briefings',
  library: 'Library, Memory & Smart Search',
  connections: 'Connections & Models',
  settings: 'Theme Studio & Settings',
};

export default function App() {
  const { syncThemeToCloud } = useFirebase();
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [gmpQuotaMessage, setGmpQuotaMessage] = useState<string | null>(null);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);

  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [activeTask, setActiveTask] = useState<TaskRecord | null>(null);
  const [taskBusy, setTaskBusy] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);

  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [skills, setSkills] = useState<CustomSkill[]>([]);
  const [automations, setAutomations] = useState<AutomationWorkflow[]>([]);
  const [usage, setUsage] = useState<UsageRecord[]>([]);
  const [pairings, setPairings] = useState<DesktopPairingRecord[]>([]);

  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Google Maps Platform quota / auth warning banner listener
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      setGmpQuotaMessage(
        detail?.message ||
          'Google Maps Platform quota or API key authorization limit reached. Check billing or key restrictions in Google Cloud Console.',
      );
    };
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Apply theme, accent & typography tokens whenever appearance settings change
  useEffect(() => {
    applyAppearance(settings.theme, settings.accentColor, settings.fontStyle);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () =>
      applyAppearance('system', settings.accentColor, settings.fontStyle);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, [settings.theme, settings.accentColor, settings.fontStyle]);

  // Global Cmd/Ctrl+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshConversations = useCallback(async () => {
    const res = await jarvisApi.listConversations();
    setConversations(res.conversations);
    return res.conversations;
  }, []);

  const refreshTasks = useCallback(async (selectedTaskId?: string) => {
    const res = await jarvisApi.listTasks();
    setTasks(res.tasks);
    if (selectedTaskId) {
      const full = await jarvisApi.getTask(selectedTaskId).catch(() => null);
      if (full) setActiveTask(full);
    }
    return res.tasks;
  }, []);

  const refreshConnections = useCallback(async () => {
    const [h, p, u] = await Promise.all([
      jarvisApi.getHealth(),
      jarvisApi.getProviders(),
      jarvisApi.listUsage(),
    ]);
    setHealth(h);
    setProviders(p.providers);
    setUsage(u.usage);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [
          loadedSettings,
          loadedHealth,
          loadedProviders,
          loadedConvs,
          loadedTasks,
          loadedTools,
          loadedMemories,
          loadedSkills,
          loadedAutomations,
          loadedUsage,
          loadedPairings,
        ] = await Promise.all([
          jarvisApi.getSettings(),
          jarvisApi.getHealth(),
          jarvisApi.getProviders(),
          jarvisApi.listConversations(),
          jarvisApi.listTasks(),
          jarvisApi.getTools(),
          jarvisApi.listMemories(),
          jarvisApi.listSkills(),
          jarvisApi.listAutomations(),
          jarvisApi.listUsage(),
          jarvisApi.listPairings(),
        ]);

        if (cancelled) return;
        setSettings(loadedSettings);
        setHealth(loadedHealth);
        setProviders(loadedProviders.providers);
        setConversations(loadedConvs.conversations);
        setTasks(loadedTasks.tasks);
        setTools(loadedTools.tools);
        setMemories(loadedMemories.memories);
        setSkills(loadedSkills.skills);
        setAutomations(loadedAutomations.automations);
        setUsage(loadedUsage.usage);
        setPairings(loadedPairings.pairings);

        if (loadedConvs.conversations.length > 0) {
          const latest = await jarvisApi.getConversation(loadedConvs.conversations[0].id);
          if (!cancelled) setActiveConversation(latest);
        }
        if (loadedTasks.tasks.length > 0) {
          const latestTask = await jarvisApi.getTask(loadedTasks.tasks[0].id);
          if (!cancelled) setActiveTask(latestTask);
        }
      } catch (error) {
        if (!cancelled) {
          setBootError(
            error instanceof Error
              ? error.message
              : 'Unable to reach JARVIS backend server.',
          );
        }
      } finally {
        if (!cancelled) setBootLoading(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll live running tasks
  const hasRunningTask =
    activeTask?.status === 'running' || tasks.some((t) => t.status === 'running');

  useEffect(() => {
    if (!hasRunningTask) return;
    const activeId = activeTask?.id;
    const timer = setInterval(() => {
      void refreshTasks(activeId).catch(() => {});
    }, 1200);
    return () => clearInterval(timer);
  }, [hasRunningTask, activeTask?.id, refreshTasks]);

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    try {
      const saved = await jarvisApi.updateSettings(patch);
      setSettings(saved);
      if (patch.theme) {
        void syncThemeToCloud(patch.theme).catch(() => {});
      }
    } catch (error) {
      setStreamError(
        error instanceof Error ? error.message : 'Failed to save settings.',
      );
    }
  };

  const handleUpdateWidgets = async (homeWidgets: HomeWidgetConfig[]) => {
    await handleUpdateSettings({ homeWidgets });
  };

  const handleSelectConversation = async (id: string) => {
    setStreamError(null);
    try {
      const conv = await jarvisApi.getConversation(id);
      setActiveConversation(conv);
      setActiveSection('assistant');
    } catch (error) {
      setStreamError(
        error instanceof Error ? error.message : 'Failed to load conversation.',
      );
    }
  };

  const handleNewConversation = () => {
    if (isStreaming) return;
    setStreamError(null);
    setActiveConversation(null);
    setActiveSection('assistant');
  };

  const handleRenameConversation = async (id: string, title: string) => {
    const updated = await jarvisApi.renameConversation(id, title);
    if (activeConversation?.id === id) {
      setActiveConversation(updated);
    }
    await refreshConversations();
  };

  const handleDeleteConversation = async (id: string) => {
    await jarvisApi.deleteConversation(id);
    if (activeConversation?.id === id) {
      setActiveConversation(null);
    }
    await refreshConversations();
  };

  const handleClearAllConversations = async () => {
    await jarvisApi.clearAllConversations();
    setActiveConversation(null);
    setConversations([]);
  };

  // --- Task Actions ---
  const handleSelectTask = async (id: string) => {
    setTaskError(null);
    try {
      const full = await jarvisApi.getTask(id);
      setActiveTask(full);
      setActiveSection('tasks');
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to load task.',
      );
    }
  };

  const handleCreateTask = async (
    goal: string,
    autoStart = true,
    sourceConversationId?: string,
  ) => {
    setTaskError(null);
    setTaskBusy(true);
    setActiveSection('tasks');
    try {
      const created = await jarvisApi.createTask({
        goal,
        sourceConversationId,
        autoPlan: true,
        autoStart,
      });
      setActiveTask(created);
      await refreshTasks(created.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to create task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handleStartTask = async (id: string) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      const updated = await jarvisApi.startTask(id);
      setActiveTask(updated);
      await refreshTasks(updated.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to start task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handlePlanTask = async (id: string) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      const updated = await jarvisApi.planTask(id);
      setActiveTask(updated);
      await refreshTasks(updated.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to re-plan task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handleApproveStep = async (id: string, approve: boolean) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      const updated = await jarvisApi.approveTaskStep(id, approve);
      setActiveTask(updated);
      await refreshTasks(updated.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to submit approval.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handlePauseTask = async (id: string) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      const updated = await jarvisApi.pauseTask(id);
      setActiveTask(updated);
      await refreshTasks(updated.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to pause task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handleCancelTask = async (id: string) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      const updated = await jarvisApi.cancelTask(id);
      setActiveTask(updated);
      await refreshTasks(updated.id);
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to cancel task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  const handleDeleteTask = async (id: string) => {
    setTaskError(null);
    setTaskBusy(true);
    try {
      await jarvisApi.deleteTask(id);
      if (activeTask?.id === id) {
        setActiveTask(null);
      }
      const remaining = await refreshTasks();
      if (remaining.length > 0 && activeTask?.id === id) {
        const next = await jarvisApi.getTask(remaining[0].id).catch(() => null);
        if (next) setActiveTask(next);
      }
    } catch (error) {
      setTaskError(
        error instanceof Error ? error.message : 'Failed to delete task.',
      );
    } finally {
      setTaskBusy(false);
    }
  };

  // --- Memories, Skills, Automations, Pairings ---
  const handleCreateMemory = async (payload: {
    category: MemoryCategory;
    title: string;
    content: string;
  }) => {
    const created = await jarvisApi.createMemory(payload);
    setMemories((prev) => [created, ...prev]);
    return created;
  };

  const handleUpdateMemory = async (
    id: string,
    patch: Partial<Pick<MemoryItem, 'category' | 'title' | 'content' | 'enabled'>>,
  ) => {
    const updated = await jarvisApi.updateMemory(id, patch);
    setMemories((prev) => prev.map((m) => (m.id === id ? updated : m)));
  };

  const handleDeleteMemory = async (id: string) => {
    await jarvisApi.deleteMemory(id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const handleCreateSkill = async (payload: {
    label: string;
    description: string;
    instructionTemplate: string;
    permissionLevel?: PermissionLevel;
  }) => {
    const created = await jarvisApi.createSkill(payload);
    setSkills((prev) => [created, ...prev]);
    const refreshedTools = await jarvisApi.getTools();
    setTools(refreshedTools.tools);
  };

  const handleToggleSkill = async (id: string, enabled: boolean) => {
    const updated = await jarvisApi.toggleSkill(id, enabled);
    setSkills((prev) => prev.map((s) => (s.id === id ? updated : s)));
    const refreshedTools = await jarvisApi.getTools();
    setTools(refreshedTools.tools);
  };

  const handleDeleteSkill = async (id: string) => {
    await jarvisApi.deleteSkill(id);
    setSkills((prev) => prev.filter((s) => s.id !== id));
    const refreshedTools = await jarvisApi.getTools();
    setTools(refreshedTools.tools);
  };

  const handleCreateAutomation = async (payload: {
    name: string;
    description?: string;
    goalPrompt: string;
    cadence?: AutomationCadence;
  }) => {
    const created = await jarvisApi.createAutomation(payload);
    setAutomations((prev) => [created, ...prev]);
  };

  const handleToggleAutomation = async (id: string, enabled: boolean) => {
    const updated = await jarvisApi.toggleAutomation(id, enabled);
    setAutomations((prev) => prev.map((a) => (a.id === id ? updated : a)));
  };

  const handleRunAutomation = async (id: string) => {
    const res = await jarvisApi.runAutomation(id);
    setAutomations((prev) => prev.map((a) => (a.id === id ? res.automation : a)));
    setActiveTask(res.task);
    await refreshTasks(res.task.id);
    setActiveSection('tasks');
  };

  const handleDeleteAutomation = async (id: string) => {
    await jarvisApi.deleteAutomation(id);
    setAutomations((prev) => prev.filter((a) => a.id !== id));
  };

  const handleCreatePairing = async (deviceName: string, allowedCapabilities: string[]) => {
    const res = await jarvisApi.createPairing({ deviceName, allowedCapabilities });
    setPairings((prev) => [res.pairing, ...prev]);
    return res.oneTimeToken;
  };

  const handleDeletePairing = async (id: string) => {
    await jarvisApi.deletePairing(id);
    setPairings((prev) => prev.filter((p) => p.id !== id));
  };

  // --- Assistant Streaming ---
  const runStream = async (options: {
    conversationId?: string;
    message?: string;
    regenerate?: boolean;
    providerId?: string;
    model?: string;
    taskType?: RoutingTaskType;
    groundingMode?: GroundingMode;
    userLocation?: { latitude: number; longitude: number };
  }) => {
    if (isStreaming) return;
    setStreamError(null);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const now = new Date().toISOString();
    const tempConvId = options.conversationId ?? `pending_${Date.now()}`;
    const tempAssistantId = `temp_asst_${Date.now()}`;

    setActiveConversation((prev) => {
      const base: Conversation = prev
        ? { ...prev, messages: [...prev.messages] }
        : {
            id: tempConvId,
            title: options.message
              ? options.message.slice(0, 52)
              : 'New conversation',
            createdAt: now,
            updatedAt: now,
            messages: [],
          };

      if (options.regenerate) {
        const last = base.messages[base.messages.length - 1];
        if (last && last.role === 'assistant') {
          base.messages.pop();
        }
      } else if (options.message) {
        const userMsg: ChatMessage = {
          id: `temp_usr_${Date.now()}`,
          role: 'user',
          content: options.message,
          createdAt: now,
          status: 'complete',
        };
        base.messages.push(userMsg);
      }

      const placeholderAssistant: ChatMessage = {
        id: tempAssistantId,
        role: 'assistant',
        content: '',
        createdAt: now,
        status: 'streaming',
        providerId:
          options.providerId && options.providerId !== 'auto'
            ? options.providerId
            : undefined,
        model:
          options.model && options.model !== 'auto'
            ? options.model
            : health?.activeModel ?? 'gemini-4-hydrogen',
        groundingMode: options.groundingMode,
      };
      base.messages.push(placeholderAssistant);
      return base;
    });

    try {
      await jarvisApi.streamAssistant(
        {
          conversationId: options.conversationId,
          message: options.message,
          regenerate: options.regenerate,
          providerId: options.providerId,
          model: options.model,
          taskType: options.taskType,
          groundingMode: options.groundingMode,
          userLocation: options.userLocation,
          signal: controller.signal,
        },
        {
          onMeta: (meta) => {
            setActiveConversation((prev) => {
              if (!prev) return prev;
              const nextMessages = [...prev.messages];
              const lastIdx = nextMessages.length - 1;
              if (lastIdx >= 0 && nextMessages[lastIdx].role === 'assistant') {
                nextMessages[lastIdx] = {
                  ...nextMessages[lastIdx],
                  providerId: meta.providerId,
                  model: meta.model,
                };
              }
              return {
                ...prev,
                id: meta.conversationId,
                title: meta.conversationTitle,
                messages: nextMessages,
              };
            });
          },
          onDelta: (delta) => {
            setActiveConversation((prev) => {
              if (!prev) return prev;
              const nextMessages = [...prev.messages];
              const lastIdx = nextMessages.length - 1;
              if (lastIdx >= 0 && nextMessages[lastIdx].role === 'assistant') {
                nextMessages[lastIdx] = {
                  ...nextMessages[lastIdx],
                  content: nextMessages[lastIdx].content + delta,
                };
              }
              return { ...prev, messages: nextMessages };
            });
          },
          onGrounding: (sources) => {
            setActiveConversation((prev) => {
              if (!prev) return prev;
              const nextMessages = [...prev.messages];
              const lastIdx = nextMessages.length - 1;
              if (lastIdx >= 0 && nextMessages[lastIdx].role === 'assistant') {
                nextMessages[lastIdx] = {
                  ...nextMessages[lastIdx],
                  groundingSources: sources,
                };
              }
              return { ...prev, messages: nextMessages };
            });
          },
          onDone: (done) => {
            setActiveConversation(done.conversation);
          },
          onError: (err) => {
            setStreamError(err.error);
            if (err.conversation) {
              setActiveConversation(err.conversation);
            }
          },
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        setActiveConversation((prev) => {
          if (!prev) return prev;
          const nextMessages = [...prev.messages];
          const lastIdx = nextMessages.length - 1;
          if (lastIdx >= 0 && nextMessages[lastIdx].role === 'assistant') {
            if (!nextMessages[lastIdx].content.trim()) {
              nextMessages.pop();
            } else {
              nextMessages[lastIdx] = {
                ...nextMessages[lastIdx],
                status: 'stopped',
              };
            }
          }
          return { ...prev, messages: nextMessages };
        });
      } else {
        const msg =
          error instanceof Error ? error.message : 'Streaming connection failed.';
        setStreamError(msg);
        setActiveConversation((prev) => {
          if (!prev) return prev;
          const nextMessages = [...prev.messages];
          const lastIdx = nextMessages.length - 1;
          if (
            lastIdx >= 0 &&
            nextMessages[lastIdx].role === 'assistant' &&
            nextMessages[lastIdx].status === 'streaming'
          ) {
            nextMessages[lastIdx] = {
              ...nextMessages[lastIdx],
              status: 'error',
              errorMessage: msg,
            };
          }
          return { ...prev, messages: nextMessages };
        });
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
      await Promise.all([
        refreshConversations().catch(() => {}),
        refreshConnections().catch(() => {}),
      ]);
    }
  };

  const handleStartPromptFromHome = (
    prompt: string,
    providerId?: string,
    model?: string,
    taskType?: RoutingTaskType,
  ) => {
    setActiveConversation(null);
    setActiveSection('assistant');
    void runStream({ message: prompt, providerId, model, taskType });
  };

  const handleSendInAssistant = (
    message: string,
    providerId?: string,
    model?: string,
    taskType?: RoutingTaskType,
    groundingMode?: GroundingMode,
    userLocation?: { latitude: number; longitude: number },
  ) => {
    void runStream({
      conversationId: activeConversation?.id,
      message,
      providerId,
      model,
      taskType,
      groundingMode,
      userLocation,
    });
  };

  const handleRegenerate = () => {
    if (!activeConversation) return;
    void runStream({
      conversationId: activeConversation.id,
      regenerate: true,
    });
  };

  const handleStopGeneration = () => {
    abortRef.current?.abort();
  };

  const activeTaskBadgeCount = tasks.filter(
    (t) => t.status === 'running' || t.status === 'waiting_for_approval',
  ).length;

  const activeThemeLabel =
    THEME_PRESETS.find((t) => t.id === settings.theme)?.label ?? 'Obsidian';

  const densityClass =
    settings.density === 'compact'
      ? 'text-[13.5px]'
      : settings.density === 'spacious'
        ? 'text-[15px]'
        : 'text-[14px]';

  if (bootLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--canvas-bg)] text-[var(--text-secondary)] text-sm">
        Opening JARVIS studio...
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[var(--canvas-bg)] p-6">
        <div className="max-w-md rounded-2xl border border-red-500/30 bg-[var(--surface-bg)] p-6 space-y-3">
          <h1 className="text-lg font-display font-semibold text-[var(--text-primary)]">
            Unable to connect to JARVIS server
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">{bootError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl text-xs font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)', color: 'var(--accent-fg)' }}
          >
            Reload workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`h-screen w-screen overflow-hidden flex bg-[var(--canvas-bg)] text-[var(--text-primary)] ${densityClass}`}
    >
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        onNewConversation={handleNewConversation}
        collapsed={settings.sidebarCollapsed}
        onToggleCollapse={() =>
          void handleUpdateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })
        }
        assistantName={settings.assistantName}
        avatarStyle={settings.avatarStyle}
        activeTaskBadgeCount={activeTaskBadgeCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0 relative">
        {/* Minimal Open-Assistant Top Bar */}
        <header className="h-13 px-4 lg:px-6 border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 bg-[var(--canvas-bg)]/90 backdrop-blur-sm shrink-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              aria-label="Open navigation"
            >
              <Menu className="w-4.5 h-4.5" />
            </button>
            <h1 className="font-display font-medium text-sm tracking-tight text-[var(--text-primary)] truncate">
              {SECTION_TITLES[activeSection]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <ModelsBar
              settings={settings}
              providers={providers}
              health={health}
              onUpdateSettings={handleUpdateSettings}
              onRefreshConnections={refreshConnections}
              onNavigate={setActiveSection}
            />

            <div className="relative">
              <button
                type="button"
                onClick={() => setThemeMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Switch theme"
              >
                <Palette className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{activeThemeLabel}</span>
              </button>

              {themeMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setThemeMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-bg)] shadow-xl p-1.5 z-40">
                    {THEME_PRESETS.map((preset) => {
                      const active = settings.theme === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            void handleUpdateSettings({ theme: preset.id as ThemeMode });
                            setThemeMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-medium'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-[var(--border-strong)] shrink-0"
                            style={{ background: preset.previewBg }}
                          />
                          <span className="truncate">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] hover:bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open Command Palette (Ctrl/Cmd + K)"
            >
              <Command className="w-3 h-3" />
              <span className="hidden sm:inline">Command</span>
              <span className="font-mono text-[10px] text-[var(--text-muted)]">⌘K</span>
            </button>
          </div>
        </header>

        {gmpQuotaMessage && (
          <div className="px-4 lg:px-6 py-2.5 bg-amber-500/15 border-b border-amber-500/35 flex items-center justify-between gap-3 text-xs text-amber-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="truncate">{gmpQuotaMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setGmpQuotaMessage(null)}
              className="p-1 rounded hover:bg-amber-500/20 cursor-pointer shrink-0"
              aria-label="Dismiss Maps warning"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 flex flex-col">
          {activeSection === 'home' && (
            <HomeView
              settings={settings}
              health={health}
              providers={providers}
              conversations={conversations}
              tasks={tasks}
              memories={memories}
              skills={skills}
              automations={automations}
              onStartPrompt={handleStartPromptFromHome}
              onStartTask={(goal) => void handleCreateTask(goal, true)}
              onOpenConversation={handleSelectConversation}
              onOpenTask={(id) => void handleSelectTask(id)}
              onNavigate={setActiveSection}
              onUpdateWidgets={handleUpdateWidgets}
            />
          )}

          {activeSection === 'assistant' && (
            <AssistantView
              settings={settings}
              providers={providers}
              memories={memories}
              conversations={conversations}
              activeConversation={activeConversation}
              isStreaming={isStreaming}
              streamError={streamError}
              onSelectConversation={handleSelectConversation}
              onNewConversation={handleNewConversation}
              onRenameConversation={handleRenameConversation}
              onDeleteConversation={handleDeleteConversation}
              onSendMessage={handleSendInAssistant}
              onCreateTaskFromPrompt={(goal, convId) =>
                void handleCreateTask(goal, true, convId)
              }
              onSaveMemory={handleCreateMemory}
              onToggleMemoryEnabled={(enabled) =>
                void handleUpdateSettings({ memoryEnabled: enabled })
              }
              onUpdateSettings={handleUpdateSettings}
              onStopGeneration={handleStopGeneration}
              onRegenerate={handleRegenerate}
              onDismissError={() => setStreamError(null)}
            />
          )}

          {activeSection === 'live' && <LiveStudioView />}
          {activeSection === 'studio' && <CreativeStudioView />}
          {activeSection === 'research' && <ResearchDecideView />}
          {activeSection === 'maps' && <MapsView />}
          {activeSection === 'worlds' && <WorldsStudioView />}

          {activeSection === 'tasks' && (
            <TasksView
              settings={settings}
              tasks={tasks}
              activeTask={activeTask}
              tools={tools}
              taskBusy={taskBusy}
              taskError={taskError}
              onSelectTask={(id) => void handleSelectTask(id)}
              onCreateTask={(goal, startNow) => handleCreateTask(goal, startNow)}
              onStartTask={handleStartTask}
              onPlanTask={handlePlanTask}
              onApproveStep={handleApproveStep}
              onPauseTask={handlePauseTask}
              onCancelTask={handleCancelTask}
              onDeleteTask={handleDeleteTask}
              onDismissError={() => setTaskError(null)}
            />
          )}

          {activeSection === 'automations' && (
            <AutomationsView
              automations={automations}
              onCreateAutomation={handleCreateAutomation}
              onToggleAutomation={handleToggleAutomation}
              onRunAutomation={handleRunAutomation}
              onDeleteAutomation={handleDeleteAutomation}
              onOpenTask={(id) => void handleSelectTask(id)}
            />
          )}

          {activeSection === 'library' && (
            <LibraryMemoryView
              memories={memories}
              skills={skills}
              tasks={tasks}
              onCreateMemory={handleCreateMemory}
              onUpdateMemory={handleUpdateMemory}
              onDeleteMemory={handleDeleteMemory}
              onCreateSkill={handleCreateSkill}
              onToggleSkill={handleToggleSkill}
              onDeleteSkill={handleDeleteSkill}
              onOpenTask={(id) => void handleSelectTask(id)}
            />
          )}

          {activeSection === 'connections' && (
            <ConnectionsView
              settings={settings}
              providers={providers}
              usage={usage}
              pairings={pairings}
              onRefreshConnections={refreshConnections}
              onUpdateSettings={handleUpdateSettings}
              onCreatePairing={handleCreatePairing}
              onDeletePairing={handleDeletePairing}
            />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              health={health}
              providers={providers}
              onUpdateSettings={handleUpdateSettings}
              onClearAllConversations={handleClearAllConversations}
              onNavigate={setActiveSection}
            />
          )}
        </div>
      </main>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActiveSection}
        onNewConversation={handleNewConversation}
        onSelectConversation={(id) => void handleSelectConversation(id)}
        onSelectTask={(id) => void handleSelectTask(id)}
        onSelectTheme={(theme) => void handleUpdateSettings({ theme })}
        conversations={conversations}
        tasks={tasks}
      />
    </div>
  );
}
