import { useCallback, useEffect, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import { jarvisApi } from './client/api';
import { applyAppearance } from './client/theme';
import { AssistantView } from './components/AssistantView';
import { ConnectionsView } from './components/ConnectionsView';
import { HomeView } from './components/HomeView';
import { PlannedSectionView } from './components/PlannedSectionView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import {
  DEFAULT_USER_SETTINGS,
  type ChatMessage,
  type Conversation,
  type ConversationSummary,
  type HealthInfo,
  type HomeWidgetConfig,
  type NavSection,
  type ProviderStatus,
  type UserSettings,
} from './shared/types';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);

  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Apply theme & accent whenever settings change or system preference changes
  useEffect(() => {
    applyAppearance(settings.theme, settings.accentColor);
    if (settings.theme !== 'system' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyAppearance('system', settings.accentColor);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, [settings.theme, settings.accentColor]);

  const refreshConversations = useCallback(async () => {
    const res = await jarvisApi.listConversations();
    setConversations(res.conversations);
    return res.conversations;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const [loadedSettings, loadedHealth, loadedProviders, loadedConvs] =
          await Promise.all([
            jarvisApi.getSettings(),
            jarvisApi.getHealth(),
            jarvisApi.getProviders(),
            jarvisApi.listConversations(),
          ]);

        if (cancelled) return;
        setSettings(loadedSettings);
        setHealth(loadedHealth);
        setProviders(loadedProviders.providers);
        setConversations(loadedConvs.conversations);

        if (loadedConvs.conversations.length > 0) {
          const latest = await jarvisApi.getConversation(loadedConvs.conversations[0].id);
          if (!cancelled) setActiveConversation(latest);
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

  const handleUpdateSettings = async (patch: Partial<UserSettings>) => {
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    try {
      const saved = await jarvisApi.updateSettings(patch);
      setSettings(saved);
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

  const runStream = async (options: {
    conversationId?: string;
    message?: string;
    regenerate?: boolean;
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
        model: health?.activeModel ?? 'gemini-4-hydrogen',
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
          signal: controller.signal,
        },
        {
          onMeta: (meta) => {
            setActiveConversation((prev) =>
              prev
                ? {
                    ...prev,
                    id: meta.conversationId,
                    title: meta.conversationTitle,
                  }
                : prev,
            );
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
      await refreshConversations().catch(() => {});
    }
  };

  const handleStartPromptFromHome = (prompt: string) => {
    setActiveConversation(null);
    setActiveSection('assistant');
    void runStream({ message: prompt });
  };

  const handleSendInAssistant = (message: string) => {
    void runStream({
      conversationId: activeConversation?.id,
      message,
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

  if (bootLoading) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F8F9FB] dark:bg-[#0B0D11] text-slate-600 dark:text-slate-300 text-sm">
        Loading JARVIS workspace...
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#F8F9FB] dark:bg-[#0B0D11] p-6">
        <div className="max-w-md rounded-xl border border-red-200 dark:border-red-500/30 bg-white dark:bg-[#12151C] p-6 space-y-3">
          <h1 className="text-lg font-semibold text-slate-900 dark:text-white">
            Unable to connect to JARVIS server
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{bootError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg text-xs font-medium text-white cursor-pointer"
            style={{ backgroundColor: 'var(--accent-color)' }}
          >
            Reload workspace
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F8F9FB] dark:bg-[#0B0D11] text-slate-900 dark:text-slate-100">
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
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Narrow viewport mobile bar */}
        <div className="lg:hidden h-12 px-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between bg-white dark:bg-[#11141B] shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display font-semibold text-sm text-slate-900 dark:text-white">
            {settings.assistantName}
          </span>
          <div className="w-8" />
        </div>

        {activeSection === 'home' && (
          <HomeView
            settings={settings}
            health={health}
            conversations={conversations}
            onStartPrompt={handleStartPromptFromHome}
            onOpenConversation={handleSelectConversation}
            onNavigate={setActiveSection}
            onUpdateWidgets={handleUpdateWidgets}
          />
        )}

        {activeSection === 'assistant' && (
          <AssistantView
            settings={settings}
            conversations={conversations}
            activeConversation={activeConversation}
            isStreaming={isStreaming}
            streamError={streamError}
            onSelectConversation={handleSelectConversation}
            onNewConversation={handleNewConversation}
            onRenameConversation={handleRenameConversation}
            onDeleteConversation={handleDeleteConversation}
            onSendMessage={handleSendInAssistant}
            onStopGeneration={handleStopGeneration}
            onRegenerate={handleRegenerate}
            onDismissError={() => setStreamError(null)}
          />
        )}

        {(activeSection === 'tasks' ||
          activeSection === 'automations' ||
          activeSection === 'files') && (
          <PlannedSectionView
            section={activeSection}
            settings={settings}
            onStartPrompt={handleStartPromptFromHome}
          />
        )}

        {activeSection === 'connections' && (
          <ConnectionsView settings={settings} providers={providers} />
        )}

        {activeSection === 'settings' && (
          <SettingsView
            settings={settings}
            health={health}
            onUpdateSettings={handleUpdateSettings}
            onClearAllConversations={handleClearAllConversations}
          />
        )}
      </main>
    </div>
  );
}
