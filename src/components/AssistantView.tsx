import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Copy,
  Edit3,
  Info,
  MessageSquare,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import type {
  ChatMessage,
  Conversation,
  ConversationSummary,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';
import { SafeMarkdown } from './SafeMarkdown';

interface AssistantViewProps {
  settings: UserSettings;
  conversations: ConversationSummary[];
  activeConversation: Conversation | null;
  isStreaming: boolean;
  streamError: string | null;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => Promise<void>;
  onDeleteConversation: (id: string) => Promise<void>;
  onSendMessage: (message: string) => void;
  onCreateTaskFromPrompt: (goal: string, sourceConversationId?: string) => void;
  onStopGeneration: () => void;
  onRegenerate: () => void;
  onDismissError: () => void;
}

const STARTER_PROMPTS = [
  'Summarize the pros and cons of using Tauri vs Electron for a Windows desktop assistant.',
  'Help me design a clear weekly schedule for deep engineering work.',
  'Explain how to structure a modular TypeScript backend for multiple AI providers.',
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function AssistantView({
  settings,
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
  onStopGeneration,
  onRegenerate,
  onDismissError,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [historyOpen, setHistoryOpen] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const compact = settings.density === 'compact';

  const messages = activeConversation?.messages ?? [];
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, messages[messages.length - 1]?.content]);

  const filteredConversations = conversations.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.title.toLowerCase().includes(q) ||
      c.lastMessagePreview.toLowerCase().includes(q)
    );
  });

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput('');
    onSendMessage(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const startRename = (conv: ConversationSummary) => {
    setEditingId(conv.id);
    setEditTitle(conv.title);
    setConfirmDeleteId(null);
  };

  const commitRename = async (id: string) => {
    const trimmed = editTitle.trim();
    setEditingId(null);
    if (trimmed) {
      await onRenameConversation(id, trimmed);
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Conversation History Column */}
      {historyOpen && (
        <div className="w-[272px] shrink-0 border-r border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0E1117] flex flex-col min-h-0">
          <div className="p-3 border-b border-slate-200/80 dark:border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-600 dark:text-slate-300 tracking-wide">
                Conversations
              </h2>
              <button
                type="button"
                onClick={onNewConversation}
                disabled={isStreaming}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/[0.1] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search threads..."
                className="w-full pl-8 pr-3 py-1.5 rounded-md text-xs bg-white dark:bg-[#141821] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[var(--accent-color)]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredConversations.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {conversations.length === 0
                  ? 'No saved conversations yet.'
                  : 'No matching conversations.'}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isActive = activeConversation?.id === conv.id;
                const isEditing = editingId === conv.id;
                const isDeleting = confirmDeleteId === conv.id;

                return (
                  <div
                    key={conv.id}
                    className={`group rounded-lg transition-colors ${
                      isActive
                        ? 'bg-white dark:bg-[#171B24] border border-slate-200 dark:border-white/10'
                        : 'hover:bg-slate-200/50 dark:hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    {isEditing ? (
                      <div className="p-2">
                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(conv.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          onBlur={() => commitRename(conv.id)}
                          autoFocus
                          className="w-full px-2 py-1 text-xs rounded border border-slate-300 dark:border-white/20 bg-white dark:bg-[#0B0D11] text-slate-900 dark:text-white focus:outline-none"
                        />
                      </div>
                    ) : isDeleting ? (
                      <div className="p-2.5 space-y-2">
                        <div className="text-xs text-slate-700 dark:text-slate-200">
                          Delete this conversation?
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              setConfirmDeleteId(null);
                              await onDeleteConversation(conv.id);
                            }}
                            className="px-2.5 py-1 rounded text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded text-xs font-medium bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-1 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => onSelectConversation(conv.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {conv.title}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                            {conv.messageCount} messages
                          </div>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => startRename(conv)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            title="Rename"
                            aria-label="Rename conversation"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(conv.id)}
                            disabled={isStreaming && isActive}
                            className="p-1 rounded text-slate-400 hover:text-red-500 disabled:opacity-30 cursor-pointer"
                            title="Delete"
                            aria-label="Delete conversation"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Main Assistant Thread */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Workspace Toolbar */}
        <div className="h-14 px-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-4 shrink-0 bg-white/70 dark:bg-[#0B0D11]/90">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer shrink-0"
              title={historyOpen ? 'Hide conversation list' : 'Show conversation list'}
              aria-label="Toggle conversation history"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {activeConversation?.title ?? 'New conversation'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                <span>gemini-4-hydrogen</span>
                <span aria-hidden="true">·</span>
                <span>Reasoning: {settings.reasoningDepth}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Info className="w-3.5 h-3.5" />
            <span>Session details</span>
          </button>
        </div>

        {/* Expandable Session Details (Progressive Disclosure) */}
        {detailsOpen && (
          <div className="px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#11141B] text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-6 gap-y-1.5 tabular-nums">
            <div>
              <span className="text-slate-400 dark:text-slate-500">Thread ID: </span>
              <span className="font-mono">{activeConversation?.id ?? 'unsaved'}</span>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500">Provider: </span>
              <span>Google Gemini (Server-Side)</span>
            </div>
            <div>
              <span className="text-slate-400 dark:text-slate-500">Messages: </span>
              <span>{messages.length}</span>
            </div>
            {lastAssistantMsg?.latencyMs !== undefined && (
              <div>
                <span className="text-slate-400 dark:text-slate-500">Last response: </span>
                <span>{lastAssistantMsg.latencyMs} ms</span>
              </div>
            )}
          </div>
        )}

        {/* Messages Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
          <div className={`max-w-3xl mx-auto ${compact ? 'space-y-4' : 'space-y-6'}`}>
            {messages.length === 0 ? (
              <div className="py-12 text-center space-y-6">
                <div className="flex justify-center">
                  <AssistantAvatar
                    styleId={settings.avatarStyle}
                    name={settings.assistantName}
                    size="lg"
                  />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                    How can {settings.assistantName} help?
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Ask a question, work through an engineering problem, or draft structured plans with real-time Gemini 4 Hydrogen streaming.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2.5 max-w-xl mx-auto text-left">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendMessage(prompt)}
                      className="flex items-center gap-3 px-4 py-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] hover:border-slate-300 dark:hover:border-white/20 text-sm text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      <MessageSquare
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--accent-color)' }}
                      />
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant =
                  !isUser && idx === messages.length - 1;

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3.5 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="pt-0.5 shrink-0">
                        <AssistantAvatar
                          styleId={settings.avatarStyle}
                          name={settings.assistantName}
                          size="sm"
                        />
                      </div>
                    )}

                    <div
                      className={`min-w-0 ${
                        isUser
                          ? 'max-w-[82%] rounded-2xl px-4 py-3 bg-slate-900 text-white dark:bg-[#1E2430] dark:text-slate-100'
                          : 'flex-1'
                      }`}
                    >
                      {isUser ? (
                        <div className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {msg.content ? (
                            <SafeMarkdown content={msg.content} />
                          ) : msg.status === 'streaming' ? (
                            <div className="text-sm text-slate-500 dark:text-slate-400">
                              Thinking...
                            </div>
                          ) : msg.status === 'error' ? (
                            <div className="text-sm text-red-600 dark:text-red-400">
                              {msg.errorMessage ?? 'Response failed.'}
                            </div>
                          ) : null}

                          {msg.status !== 'streaming' && (
                            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-slate-400 dark:text-slate-500">
                              <span className="tabular-nums">{formatTime(msg.createdAt)}</span>
                              {msg.model && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{msg.model}</span>
                                </>
                              )}
                              {msg.latencyMs !== undefined && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{msg.latencyMs} ms</span>
                                </>
                              )}
                              {msg.status === 'stopped' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-amber-600 dark:text-amber-400">
                                    Stopped
                                  </span>
                                </>
                              )}
                              {msg.content && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyMessage(msg)}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                                >
                                  {copiedMsgId === msg.id ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedMsgId === msg.id ? 'Copied' : 'Copy'}</span>
                                </button>
                              )}
                              {isLastAssistant && !isStreaming && (
                                <button
                                  type="button"
                                  onClick={onRegenerate}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Regenerate</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Error Notice */}
        {streamError && (
          <div className="px-4 sm:px-8 pb-2">
            <div className="max-w-3xl mx-auto rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{streamError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={onRegenerate}
                    className="px-2.5 py-1 rounded text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer whitespace-nowrap"
                  >
                    Retry
                  </button>
                )}
                <button
                  type="button"
                  onClick={onDismissError}
                  className="text-xs text-red-600 dark:text-red-300 hover:underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="p-4 sm:px-8 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0D11] shrink-0">
          <form onSubmit={handleSubmit} className="max-w-3xl mx-auto">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#12151C] p-2.5 focus-within:ring-2 focus-within:ring-[var(--accent-color)]">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                placeholder={`Message ${settings.assistantName}...`}
                className="w-full resize-none bg-transparent px-2 py-1 text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-3 pt-2 px-1">
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  Enter to send · Shift+Enter for new line
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {!isStreaming && input.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        const goal = input.trim();
                        if (!goal) return;
                        setInput('');
                        onCreateTaskFromPrompt(goal, activeConversation?.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Plan as Task</span>
                    </button>
                  )}
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopGeneration}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-color)',
                        color: 'var(--accent-fg)',
                      }}
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
