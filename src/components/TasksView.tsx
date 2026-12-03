import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  TaskRecord,
  TaskState,
  TaskStep,
  TaskSummary,
  ToolInfo,
  UserSettings,
} from '../shared/types';
import { SafeMarkdown } from './SafeMarkdown';

interface TasksViewProps {
  settings: UserSettings;
  tasks: TaskSummary[];
  activeTask: TaskRecord | null;
  tools: ToolInfo[];
  taskBusy: boolean;
  taskError: string | null;
  onSelectTask: (id: string) => void;
  onCreateTask: (goal: string, autoStart: boolean) => Promise<void>;
  onStartTask: (id: string) => Promise<void>;
  onPlanTask: (id: string) => Promise<void>;
  onApproveStep: (id: string, approve: boolean) => Promise<void>;
  onPauseTask: (id: string) => Promise<void>;
  onCancelTask: (id: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onDismissError: () => void;
}

type TaskFilter = 'all' | 'active' | 'approval' | 'completed';

function statusMeta(status: TaskState): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case 'running':
      return {
        label: 'Running',
        dotClass: 'bg-blue-500 animate-pulse',
        textClass: 'text-blue-600 dark:text-blue-400',
      };
    case 'waiting_for_approval':
      return {
        label: 'Waiting for Approval',
        dotClass: 'bg-amber-500',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'completed':
      return {
        label: 'Completed',
        dotClass: 'bg-emerald-500',
        textClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'paused':
      return {
        label: 'Paused',
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-600 dark:text-slate-300',
      };
    case 'failed':
      return {
        label: 'Failed',
        dotClass: 'bg-red-500',
        textClass: 'text-red-600 dark:text-red-400',
      };
    case 'cancelled':
      return {
        label: 'Cancelled',
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-500 dark:text-slate-400',
      };
    case 'planned':
      return {
        label: 'Planned',
        dotClass: 'bg-indigo-500',
        textClass: 'text-indigo-600 dark:text-indigo-400',
      };
    case 'draft':
    default:
      return {
        label: 'Draft',
        dotClass: 'bg-slate-400',
        textClass: 'text-slate-500 dark:text-slate-400',
      };
  }
}

function permissionLabel(level: TaskStep['permissionLevel']): string {
  switch (level) {
    case 'read_only':
      return 'Read-only';
    case 'prepare_only':
      return 'Prepare-only';
    case 'approved_execution':
      return 'Approved execution';
    case 'explicit_confirmation':
      return 'Explicit confirmation';
  }
}

function formatTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export function TasksView({
  settings,
  tasks,
  activeTask,
  tools,
  taskBusy,
  taskError,
  onSelectTask,
  onCreateTask,
  onStartTask,
  onPlanTask,
  onApproveStep,
  onPauseTask,
  onCancelTask,
  onDeleteTask,
  onDismissError,
}: TasksViewProps) {
  const [goalInput, setGoalInput] = useState('');
  const [autoStart, setAutoStart] = useState(true);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [showLogs, setShowLogs] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const compact = settings.density === 'compact';

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'active') {
      return t.status === 'running' || t.status === 'planned' || t.status === 'draft';
    }
    if (filter === 'approval') {
      return t.status === 'waiting_for_approval';
    }
    if (filter === 'completed') {
      return t.status === 'completed';
    }
    return true;
  });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = goalInput.trim();
    if (!clean || taskBusy) return;
    setGoalInput('');
    await onCreateTask(clean, autoStart);
  };

  const toggleStep = (stepId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  const pendingApprovalStep = activeTask?.steps.find(
    (s) => s.status === 'waiting_for_approval',
  );

  const completedCount = activeTask
    ? activeTask.steps.filter((s) => s.status === 'completed').length
    : 0;
  const totalCount = activeTask?.steps.length ?? 0;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden">
      {/* Left Column: Task List */}
      <div className="w-[300px] shrink-0 border-r border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0E1117] flex flex-col min-h-0">
        <div className="p-3.5 border-b border-slate-200/80 dark:border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tasks
            </h1>
            <button
              type="button"
              onClick={() => setShowTools((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] cursor-pointer"
              title="Inspect registered Phase 2 tools"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Tools ({tools.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'active', label: 'Active' },
                { id: 'approval', label: 'Approval' },
                { id: 'completed', label: 'Done' },
              ] as { id: TaskFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  filter === tab.id
                    ? 'bg-white dark:bg-white/[0.1] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredTasks.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              {tasks.length === 0
                ? 'No tasks yet. Describe a goal on the right to plan and execute.'
                : 'No tasks match this filter.'}
            </div>
          ) : (
            filteredTasks.map((t) => {
              const active = activeTask?.id === t.id;
              const meta = statusMeta(t.status);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTask(t.id)}
                  className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#171B24] border border-slate-200 dark:border-white/10'
                      : 'hover:bg-slate-200/50 dark:hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {t.title}
                    </span>
                    <span className={`w-2 h-2 rounded-full shrink-0 ${meta.dotClass}`} />
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    <span className={meta.textClass}>{meta.label}</span>
                    <span>
                      {t.completedSteps}/{t.totalSteps} steps
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Column: Goal Composer & Active Task Workspace */}
      <div className="flex-1 overflow-y-auto">
        <div
          className={`max-w-4xl mx-auto px-6 ${
            compact ? 'py-5 space-y-5' : 'py-8 space-y-6'
          }`}
        >
          {/* Error Banner */}
          {taskError && (
            <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 px-4 py-3 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{taskError}</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs text-red-600 dark:text-red-300 hover:underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Optional Registered Tools Drawer */}
          {showTools && (
            <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Registered Phase 2 Tools
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Safe server-side tools available to the JARVIS Task Planner.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTools(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {tools.map((tool) => (
                  <div
                    key={tool.name}
                    className="rounded-lg border border-slate-200/80 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0E1117] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {tool.label}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {permissionLabel(tool.permissionLevel)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {tool.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* New Task Goal Composer */}
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="task-goal-input"
                className="text-sm font-semibold text-slate-900 dark:text-white"
              >
                New Goal for {settings.assistantName}
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Approval policy: {settings.approvalMode}
              </span>
            </div>
            <textarea
              id="task-goal-input"
              rows={2}
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="e.g., Compare Tauri vs Electron for our Windows desktop roadmap and produce a Markdown decision checklist..."
              className="w-full resize-none rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0D11] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="rounded border-slate-300 dark:border-white/20"
                />
                <span>Start execution automatically after planning</span>
              </label>

              <button
                type="submit"
                disabled={!goalInput.trim() || taskBusy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-opacity cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: 'var(--accent-color)',
                  color: 'var(--accent-fg)',
                }}
              >
                {taskBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>{autoStart ? 'Plan & Run Task' : 'Create Plan Only'}</span>
              </button>
            </div>
          </form>

          {/* Active Task Inspection Workspace */}
          {!activeTask ? (
            <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Select a task or create a new goal above
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                The JARVIS Brain breaks complex goals into inspectable steps, checks permissions, executes safe tools, and verifies outputs before completion.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Task Summary Card */}
              <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-medium ${statusMeta(activeTask.status).textClass}`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${statusMeta(activeTask.status).dotClass}`}
                        />
                        {statusMeta(activeTask.status).label}
                      </span>
                      <span className="text-xs text-slate-400">·</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {completedCount} of {totalCount} steps complete
                      </span>
                      {activeTask.model && (
                        <>
                          <span className="text-xs text-slate-400">·</span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {activeTask.model}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {activeTask.title}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activeTask.goal}
                    </p>
                  </div>

                  {/* Lifecycle Controls */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(activeTask.status === 'planned' ||
                      activeTask.status === 'draft' ||
                      activeTask.status === 'paused') && (
                      <button
                        type="button"
                        onClick={() => onStartTask(activeTask.id)}
                        disabled={taskBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{activeTask.status === 'paused' ? 'Resume' : 'Start'}</span>
                      </button>
                    )}

                    {activeTask.status === 'failed' && (
                      <button
                        type="button"
                        onClick={() => onStartTask(activeTask.id)}
                        disabled={taskBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    )}

                    {(activeTask.status === 'planned' ||
                      activeTask.status === 'draft' ||
                      activeTask.status === 'paused' ||
                      activeTask.status === 'failed') && (
                      <button
                        type="button"
                        onClick={() => onPlanTask(activeTask.id)}
                        disabled={taskBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer disabled:opacity-40"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Re-plan</span>
                      </button>
                    )}

                    {activeTask.status === 'running' && (
                      <button
                        type="button"
                        onClick={() => onPauseTask(activeTask.id)}
                        disabled={taskBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    )}

                    {(activeTask.status === 'running' ||
                      activeTask.status === 'paused' ||
                      activeTask.status === 'waiting_for_approval' ||
                      activeTask.status === 'planned') && (
                      <button
                        type="button"
                        onClick={() => onCancelTask(activeTask.id)}
                        disabled={taskBusy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Cancel</span>
                      </button>
                    )}

                    {confirmDeleteId !== activeTask.id ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(activeTask.id)}
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 text-slate-400 hover:text-red-500 cursor-pointer"
                        title="Delete task"
                        aria-label="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmDeleteId(null);
                            await onDeleteTask(activeTask.id);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-red-600 text-white hover:bg-red-700 cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Keep
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {totalCount > 0 && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full transition-all duration-300 rounded-full"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor:
                            activeTask.status === 'failed'
                              ? '#ef4444'
                              : activeTask.status === 'completed'
                                ? '#10b981'
                                : 'var(--accent-color)',
                        }}
                      />
                    </div>
                  </div>
                )}

                {activeTask.errorMessage && (
                  <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                    {activeTask.errorMessage}
                  </div>
                )}
              </section>

              {/* Pending Approval Gate */}
              {activeTask.status === 'waiting_for_approval' && pendingApprovalStep && (
                <section className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/25 p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 flex-1">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Approval Required: {pendingApprovalStep.title}
                      </h3>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {pendingApprovalStep.description}
                      </p>
                      <div className="text-xs text-slate-600 dark:text-slate-400 font-mono pt-1">
                        Tool: {pendingApprovalStep.toolName} · Level:{' '}
                        {permissionLabel(pendingApprovalStep.permissionLevel)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pl-8">
                    <button
                      type="button"
                      onClick={() => onApproveStep(activeTask.id, true)}
                      disabled={taskBusy}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium text-white cursor-pointer"
                      style={{ backgroundColor: 'var(--accent-color)' }}
                    >
                      Approve &amp; Continue
                    </button>
                    <button
                      type="button"
                      onClick={() => onApproveStep(activeTask.id, false)}
                      disabled={taskBusy}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-medium border border-slate-300 dark:border-white/15 bg-white dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Decline &amp; Pause
                    </button>
                  </div>
                </section>
              )}

              {/* Execution Plan Steps */}
              <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Execution Plan
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {activeTask.steps.map((step) => {
                    const isOpen = expandedSteps[step.id] ?? step.status === 'failed';
                    return (
                      <div key={step.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                        <button
                          type="button"
                          onClick={() => toggleStep(step.id)}
                          className="w-full flex items-start justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-0.5 shrink-0">
                              {step.status === 'completed' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                              ) : step.status === 'running' ? (
                                <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
                              ) : step.status === 'waiting_for_approval' ? (
                                <ShieldAlert className="w-4 h-4 text-amber-500" />
                              ) : step.status === 'failed' ? (
                                <AlertCircle className="w-4 h-4 text-red-500" />
                              ) : (
                                <Clock className="w-4 h-4 text-slate-400" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {step.index + 1}. {step.title}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {step.description}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-xs text-slate-400">
                            <span className="hidden sm:inline font-mono">
                              {step.toolName}
                            </span>
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </div>
                        </button>

                        {isOpen && (
                          <div className="pl-6.5 space-y-2">
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              Permission: {permissionLabel(step.permissionLevel)} · Status:{' '}
                              {step.status}
                            </div>
                            {step.output && (
                              <div className="rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0D11] p-3 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                                {step.output}
                              </div>
                            )}
                            {step.error && (
                              <div className="rounded-lg border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300">
                                {step.error}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Artifacts */}
              {activeTask.artifacts.length > 0 && (
                <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Generated Deliverables
                  </h3>
                  <div className="space-y-2">
                    {activeTask.artifacts.map((art) => (
                      <div
                        key={art.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0E1117] px-4 py-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <FileText
                            className="w-4 h-4 shrink-0"
                            style={{ color: 'var(--accent-color)' }}
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-white truncate">
                              {art.title}
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              {art.filename} · {art.content.length} chars
                            </div>
                          </div>
                        </div>
                        <a
                          href={`/api/tasks/${encodeURIComponent(activeTask.id)}/artifacts/${encodeURIComponent(art.id)}`}
                          download={art.filename}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.1] whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Verified Outcome Summary */}
              {(activeTask.finalSummary || activeTask.verification) && (
                <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className={`w-4 h-4 ${
                          activeTask.verification?.passed
                            ? 'text-emerald-500'
                            : 'text-amber-500'
                        }`}
                      />
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Verified Outcome
                      </h3>
                    </div>
                    {activeTask.verification && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {activeTask.verification.summary}
                      </span>
                    )}
                  </div>

                  {activeTask.finalSummary && (
                    <div className="pt-1">
                      <SafeMarkdown content={activeTask.finalSummary} />
                    </div>
                  )}

                  {activeTask.verification && (
                    <div className="pt-3 border-t border-slate-100 dark:border-white/[0.06] space-y-1.5">
                      {activeTask.verification.checks.map((chk, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300"
                        >
                          {chk.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 text-red-500 shrink-0 mt-0.5" />
                          )}
                          <span>
                            {chk.label}
                            {chk.detail ? ` — ${chk.detail}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Progressive Disclosure: Execution Audit Logs */}
              <section className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#12151C]">
                <button
                  type="button"
                  onClick={() => setShowLogs((prev) => !prev)}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-xl cursor-pointer"
                >
                  <span>
                    Execution &amp; Audit Logs ({activeTask.logs.length})
                  </span>
                  {showLogs ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
                {showLogs && (
                  <div className="px-5 pb-4 pt-1 border-t border-slate-100 dark:border-white/[0.06] space-y-1.5 max-h-72 overflow-y-auto font-mono text-xs">
                    {activeTask.logs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-start gap-2.5 text-slate-600 dark:text-slate-300"
                      >
                        <span className="text-slate-400 tabular-nums shrink-0">
                          {formatTime(log.timestamp)}
                        </span>
                        <span
                          className={`uppercase shrink-0 ${
                            log.level === 'error'
                              ? 'text-red-500'
                              : log.level === 'warn' || log.level === 'approval'
                                ? 'text-amber-500'
                                : 'text-slate-400'
                          }`}
                        >
                          [{log.level}]
                        </span>
                        <span className="break-words">
                          {log.message}
                          {log.details ? ` (${log.details})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
