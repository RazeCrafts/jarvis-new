import { useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Code2,
  FileText,
  Lightbulb,
  MessageSquare,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ConversationSummary,
  HealthInfo,
  HomeWidgetConfig,
  NavSection,
  TaskSummary,
  UserSettings,
} from '../shared/types';
import { AssistantAvatar } from './AssistantAvatar';

interface HomeViewProps {
  settings: UserSettings;
  health: HealthInfo | null;
  conversations: ConversationSummary[];
  tasks: TaskSummary[];
  onStartPrompt: (prompt: string) => void;
  onStartTask: (goal: string) => void;
  onOpenConversation: (conversationId: string) => void;
  onOpenTask: (taskId: string) => void;
  onNavigate: (section: NavSection) => void;
  onUpdateWidgets: (widgets: HomeWidgetConfig[]) => void;
}

const QUICK_STARTS = [
  {
    id: 'research',
    title: 'Research a topic',
    description: 'Break down concepts, compare trade-offs, and synthesize clear notes.',
    icon: Search,
    prompt:
      'Help me research a topic. Ask what subject I want to explore, then outline key angles, trade-offs, and practical takeaways.',
  },
  {
    id: 'draft',
    title: 'Draft or edit writing',
    description: 'Write structured memos, proposals, emails, or documentation.',
    icon: FileText,
    prompt:
      'I need help writing or refining a document. Ask me for the audience, goal, and rough points so we can draft it together.',
  },
  {
    id: 'code',
    title: 'Plan or debug code',
    description: 'Design architecture, review logic, or troubleshoot technical errors.',
    icon: Code2,
    prompt:
      'Help me solve a software engineering problem. Let me share the stack, goal, or error I am seeing.',
  },
  {
    id: 'plan',
    title: 'Structure a goal',
    description: 'Turn a complex objective into clear milestones and next steps.',
    icon: Lightbulb,
    prompt:
      'Help me turn a broad goal into a practical step-by-step plan. Ask me what I want to accomplish and any constraints.',
  },
];

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

export function HomeView({
  settings,
  health,
  conversations,
  tasks,
  onStartPrompt,
  onStartTask,
  onOpenConversation,
  onOpenTask,
  onNavigate,
  onUpdateWidgets,
}: HomeViewProps) {
  const [commandInput, setCommandInput] = useState('');
  const [customizing, setCustomizing] = useState(false);

  const compact = settings.density === 'compact';
  const sectionPadding = compact ? 'p-4' : 'p-6';

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed) return;
    setCommandInput('');
    onStartPrompt(trimmed);
  };

  const handlePlanAsTask = () => {
    const trimmed = commandInput.trim();
    if (!trimmed) return;
    setCommandInput('');
    onStartTask(trimmed);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const toggleWidget = (index: number) => {
    const next = settings.homeWidgets.map((w, idx) =>
      idx === index ? { ...w, enabled: !w.enabled } : { ...w },
    );
    onUpdateWidgets(next);
  };

  const moveWidget = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= settings.homeWidgets.length) return;
    const next = settings.homeWidgets.map((w) => ({ ...w }));
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    onUpdateWidgets(next);
  };

  return (
    <div className="flex-1 overflow-y-auto">
      <div className={`max-w-5xl mx-auto px-6 ${compact ? 'py-6 space-y-6' : 'py-10 space-y-8'}`}>
        {/* Greeting Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <AssistantAvatar
              styleId={settings.avatarStyle}
              name={settings.assistantName}
              size="lg"
            />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                {settings.assistantName} Workspace
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Start a conversation, launch a structured task, or resume recent work.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCustomizing((prev) => !prev)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 bg-white dark:bg-[#12151C] hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{customizing ? 'Done customizing' : 'Customize home'}</span>
          </button>
        </div>

        {/* Customize Home Drawer */}
        {customizing && (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12151C] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Home Sections
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Toggle visibility or change display order
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {settings.homeWidgets.map((widget, idx) => (
                <div
                  key={widget.id}
                  className="py-2.5 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {widget.label}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {widget.description}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveWidget(idx, -1)}
                      disabled={idx === 0}
                      className="p-1.5 rounded border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer disabled:cursor-default"
                      aria-label={`Move ${widget.label} up`}
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(idx, 1)}
                      disabled={idx === settings.homeWidgets.length - 1}
                      className="p-1.5 rounded border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 disabled:opacity-30 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer disabled:cursor-default"
                      aria-label={`Move ${widget.label} down`}
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleWidget(idx)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        widget.enabled
                          ? 'text-white'
                          : 'bg-slate-100 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400'
                      }`}
                      style={
                        widget.enabled
                          ? { backgroundColor: 'var(--accent-color)' }
                          : undefined
                      }
                    >
                      {widget.enabled ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary Command Area */}
        <form
          onSubmit={handleSubmit}
          className={`rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#12151C] ${sectionPadding}`}
        >
          <label
            htmlFor="home-command-input"
            className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-2.5"
          >
            What would you like {settings.assistantName} to do?
          </label>
          <textarea
            id="home-command-input"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            placeholder="Ask a question, draft a plan, analyze an idea, or launch a multi-step task..."
            className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D11] px-4 py-3 text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Model: {health?.activeModel ?? 'gemini-4-hydrogen'}</span>
              <span aria-hidden="true">·</span>
              <span>Style: {settings.communicationStyle}</span>
              <span aria-hidden="true">·</span>
              <span>Press Enter to chat</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handlePlanAsTask}
                disabled={!commandInput.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                <CheckSquare className="w-4 h-4" />
                <span>Plan as Task</span>
              </button>
              <button
                type="submit"
                disabled={!commandInput.trim()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                <span>Send to Assistant</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {/* Customizable Widgets */}
        {settings.homeWidgets
          .filter((w) => w.enabled)
          .map((widget) => {
            if (widget.id === 'active_tasks') {
              const recentTasks = tasks.slice(0, 4);
              return (
                <section key={widget.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Active &amp; Recent Tasks
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('tasks')}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-color)' }}
                    >
                      Open Tasks workspace
                    </button>
                  </div>

                  {recentTasks.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-5 flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          No orchestrated tasks yet
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          Use &ldquo;Plan as Task&rdquo; above or visit Tasks to break down multi-step goals with approvals and verification.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate('tasks')}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Go to Tasks
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {recentTasks.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onOpenTask(t.id)}
                          className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl"
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <span className="mt-0.5 shrink-0">
                              {t.status === 'waiting_for_approval' ? (
                                <ShieldAlert className="w-4 h-4 text-amber-500" />
                              ) : t.status === 'completed' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                              ) : (
                                <CheckSquare
                                  className="w-4 h-4"
                                  style={{ color: 'var(--accent-color)' }}
                                />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {t.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {t.needsApproval
                                  ? 'Waiting for your approval'
                                  : t.currentStepTitle
                                    ? `Step: ${t.currentStepTitle}`
                                    : t.goal}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            <span className="capitalize">
                              {t.status.replace(/_/g, ' ')}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {t.completedSteps}/{t.totalSteps} steps
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(t.updatedAt)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === 'quick_actions') {
              return (
                <section key={widget.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Quick Starts
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Opens a live Assistant conversation
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    {QUICK_STARTS.map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.id}
                          type="button"
                          onClick={() => onStartPrompt(action.prompt)}
                          className="text-left rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-4 hover:border-slate-300 dark:hover:border-white/20 transition-colors cursor-pointer group"
                        >
                          <div
                            className="w-8 h-8 rounded-lg flex items-center justify-center mb-3 bg-slate-100 dark:bg-white/[0.06]"
                            style={{ color: 'var(--accent-color)' }}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-white group-hover:underline underline-offset-2">
                            {action.title}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                            {action.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            }

            if (widget.id === 'recent_conversations') {
              const recent = conversations.slice(0, 5);
              return (
                <section key={widget.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      Recent Conversations
                    </h2>
                    {conversations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigate('assistant')}
                        className="text-xs font-medium hover:underline cursor-pointer"
                        style={{ color: 'var(--accent-color)' }}
                      >
                        Open Assistant workspace
                      </button>
                    )}
                  </div>

                  {recent.length === 0 ? (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 text-center">
                      <MessageSquare className="w-6 h-6 mx-auto text-slate-400 dark:text-slate-500 mb-2" />
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        No conversations yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Send an instruction above or choose a quick start to begin.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {recent.map((conv) => (
                        <button
                          key={conv.id}
                          type="button"
                          onClick={() => onOpenConversation(conv.id)}
                          className="w-full text-left px-4 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-white/[0.03] transition-colors cursor-pointer first:rounded-t-xl last:rounded-b-xl"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {conv.title}
                            </div>
                            {conv.lastMessagePreview && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {conv.lastMessagePreview}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                            <span>{conv.messageCount} msgs</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatRelativeTime(conv.updatedAt)}</span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.id === 'system_readiness') {
              return (
                <section key={widget.id} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      System Readiness
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('connections')}
                      className="text-xs font-medium hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-color)' }}
                    >
                      Inspect connections
                    </button>
                  </div>
                  <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-white/[0.06]">
                    <div className="p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Primary AI Model
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                        {health?.activeModel ?? 'gemini-4-hydrogen'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {health?.geminiConfigured
                          ? 'Server API key configured'
                          : 'API key pending in Secrets'}
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Persistence Layer
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                        {health?.storageAdapter ?? 'FileStorageAdapter'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Conversations, settings &amp; task state persisted
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Orchestrator &amp; Desktop
                      </div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white mt-1">
                        Phase 2 Brain Active
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Planner, permissions &amp; tools live; Windows agent Phase 3
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            return null;
          })}
      </div>
    </div>
  );
}
