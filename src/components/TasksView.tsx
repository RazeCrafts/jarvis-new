import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ListChecks,
  Pause,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  TaskRecord,
  TaskState,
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

function statusLabel(status: TaskState): { text: string; tone: string } {
  switch (status) {
    case 'completed':
      return { text: 'Completed', tone: 'text-emerald-400' };
    case 'running':
      return { text: 'Executing', tone: 'text-sky-400' };
    case 'waiting_for_approval':
      return { text: 'Approval Required', tone: 'text-amber-400' };
    case 'paused':
      return { text: 'Paused', tone: 'text-[var(--text-secondary)]' };
    case 'failed':
      return { text: 'Failed', tone: 'text-red-400' };
    case 'cancelled':
      return { text: 'Cancelled', tone: 'text-[var(--text-muted)]' };
    case 'planned':
      return { text: 'Planned', tone: 'text-[var(--text-primary)]' };
    default:
      return { text: 'Draft', tone: 'text-[var(--text-muted)]' };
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
  const [listOpen, setListOpen] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  const handleCreate = async (autoStart: boolean) => {
    const clean = goalInput.trim();
    if (!clean || taskBusy) return;
    setGoalInput('');
    await onCreateTask(clean, autoStart);
  };

  const toggleStep = (stepId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  const approvalStep = activeTask?.steps.find((s) => s.status === 'waiting_for_approval');

  return (
    <div className="flex-1 flex flex-col min-h-0 relative">
      {/* Contextual Top Bar */}
      <div className="h-12 px-4 lg:px-6 border-b border-[var(--border-hairline)] flex items-center justify-between gap-3 bg-[var(--canvas-bg)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setListOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-bg)] hover:bg-[var(--surface-elevated)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Tasks ({tasks.length})</span>
          </button>
          <span className="text-xs font-medium text-[var(--text-primary)] truncate">
            {activeTask ? activeTask.title : 'Plan a new task'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowTools((prev) => !prev)}
          className="text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
        >
          {showTools ? 'Hide Registered Tools' : `Registered Tools (${tools.length})`}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-8">
          {/* Task Planner Input */}
          <section className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface-bg)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                New Multi-Step Task Goal · Approval mode: {settings.approvalMode}
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreate(true);
                  }
                }}
                placeholder="Describe an outcome to plan, delegate to specialists, execute, and verify..."
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)] text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)]"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!goalInput.trim() || taskBusy}
                  onClick={() => void handleCreate(false)}
                  className="px-3.5 py-2.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  Plan Only
                </button>
                <button
                  type="button"
                  disabled={!goalInput.trim() || taskBusy}
                  onClick={() => void handleCreate(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap"
                  style={{
                    backgroundColor: 'var(--accent-color)',
                    color: 'var(--accent-fg)',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{taskBusy ? 'Planning...' : 'Plan & Run'}</span>
                </button>
              </div>
            </div>
          </section>

          {taskError && (
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
              <span>{taskError}</span>
              <button
                type="button"
                onClick={onDismissError}
                className="p-0.5 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {showTools && (
            <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
              <div className="px-4 py-3 text-xs font-medium text-[var(--text-muted)] uppercase tracking-wider">
                Available Tools & Custom Skills
              </div>
              {tools.map((t) => (
                <div key={t.name} className="px-4 py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {t.label}{' '}
                      <span className="font-mono text-xs text-[var(--text-muted)] font-normal">
                        ({t.name})
                      </span>
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                      {t.description}
                    </p>
                  </div>
                  <span className="text-xs text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                    {t.category} · {t.permissionLevel.replace(/_/g, ' ')}
                  </span>
                </div>
              ))}
            </section>
          )}

          {/* Active Task Workspace */}
          {!activeTask ? (
            <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-10 text-center space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">No task selected</p>
              <p className="text-xs text-[var(--text-muted)]">
                Enter a goal above or open an existing task from the Tasks drawer.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Task Summary Header */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`font-semibold ${statusLabel(activeTask.status).tone}`}>
                        {statusLabel(activeTask.status).text}
                      </span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span className="text-[var(--text-muted)] tabular-nums">
                        {activeTask.steps.filter((s) => s.status === 'completed').length}/
                        {activeTask.steps.length} steps
                      </span>
                      {activeTask.model && (
                        <>
                          <span className="text-[var(--text-muted)]">·</span>
                          <span className="font-mono text-[var(--text-muted)]">
                            {activeTask.providerId ? `${activeTask.providerId} · ` : ''}
                            {activeTask.model}
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                      {activeTask.title}
                    </h2>
                    <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                      {activeTask.goal}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(activeTask.status === 'planned' ||
                      activeTask.status === 'paused' ||
                      activeTask.status === 'failed' ||
                      activeTask.status === 'draft') && (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onStartTask(activeTask.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>
                          {activeTask.status === 'paused'
                            ? 'Resume'
                            : activeTask.status === 'failed'
                              ? 'Retry'
                              : 'Execute'}
                        </span>
                      </button>
                    )}

                    {(activeTask.status === 'planned' ||
                      activeTask.status === 'paused' ||
                      activeTask.status === 'failed') && (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onPlanTask(activeTask.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Re-plan</span>
                      </button>
                    )}

                    {activeTask.status === 'running' && (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onPauseTask(activeTask.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                      >
                        <Pause className="w-3.5 h-3.5" />
                        <span>Pause</span>
                      </button>
                    )}

                    {(activeTask.status === 'running' ||
                      activeTask.status === 'waiting_for_approval' ||
                      activeTask.status === 'paused') && (
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onCancelTask(activeTask.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] text-xs text-[var(--text-secondary)] cursor-pointer whitespace-nowrap"
                      >
                        <Square className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={taskBusy}
                      onClick={() => void onDeleteTask(activeTask.id)}
                      className="p-1.5 rounded-xl border border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      title="Delete task"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Approval Gate Banner */}
                {activeTask.status === 'waiting_for_approval' && approvalStep && (
                  <div className="p-4 rounded-xl border border-amber-500/35 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          Approval required for Step {approvalStep.index + 1}:{' '}
                          {approvalStep.title}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          Tool: <span className="font-mono">{approvalStep.toolName}</span> ·
                          Permission: {approvalStep.permissionLevel.replace(/_/g, ' ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onApproveStep(activeTask.id, false)}
                        className="px-3 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap"
                      >
                        Pause Instead
                      </button>
                      <button
                        type="button"
                        disabled={taskBusy}
                        onClick={() => void onApproveStep(activeTask.id, true)}
                        className="px-3.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: 'var(--accent-color)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        Approve & Continue
                      </button>
                    </div>
                  </div>
                )}

                {activeTask.errorMessage && (
                  <div className="px-3.5 py-2.5 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                    {activeTask.errorMessage}
                  </div>
                )}
              </section>

              {/* Specialist Steps Timeline */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                <div className="px-5 py-3 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Execution Plan & Specialist Delegation
                </div>

                {activeTask.steps.map((step) => {
                  const open =
                    expandedSteps[step.id] ??
                    (step.status === 'completed' || step.status === 'failed');
                  return (
                    <div key={step.id} className="px-5 py-4 space-y-2.5">
                      <button
                        type="button"
                        onClick={() => toggleStep(step.id)}
                        className="w-full flex items-start justify-between gap-4 text-left cursor-pointer"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="mt-0.5 text-xs font-mono tabular-nums text-[var(--text-muted)] w-5 shrink-0">
                            {String(step.index + 1).padStart(2, '0')}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {step.title}
                            </p>
                            <p className="text-xs text-[var(--text-muted)]">
                              {step.specialist || 'Analyst'} ·{' '}
                              <span className="font-mono">{step.toolName}</span> ·{' '}
                              {step.permissionLevel.replace(/_/g, ' ')} ·{' '}
                              <span
                                className={
                                  step.status === 'completed'
                                    ? 'text-emerald-400'
                                    : step.status === 'failed'
                                      ? 'text-red-400'
                                      : step.status === 'running'
                                        ? 'text-sky-400'
                                        : step.status === 'waiting_for_approval'
                                          ? 'text-amber-400'
                                          : ''
                                }
                              >
                                {step.status.replace(/_/g, ' ')}
                              </span>
                            </p>
                          </div>
                        </div>

                        <span className="text-[var(--text-muted)] shrink-0 mt-1">
                          {open ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </span>
                      </button>

                      {open && (
                        <div className="pl-8 space-y-2.5">
                          <p className="text-xs text-[var(--text-secondary)]">
                            {step.description}
                          </p>
                          {step.error && (
                            <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-400">
                              {step.error}
                            </div>
                          )}
                          {step.output && (
                            <div className="p-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--canvas-bg)]">
                              <SafeMarkdown content={step.output} />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>

              {/* Deliverables */}
              {activeTask.artifacts.length > 0 && (
                <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] divide-y divide-[var(--border-hairline)]">
                  <div className="px-5 py-3 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Deliverables ({activeTask.artifacts.length})
                  </div>
                  {activeTask.artifacts.map((art) => (
                    <div
                      key={art.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {art.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                          {art.filename} · {art.content.length} chars
                        </p>
                      </div>
                      <a
                        href={`/api/tasks/${encodeURIComponent(activeTask.id)}/artifacts/${encodeURIComponent(art.id)}`}
                        download={art.filename}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </a>
                    </div>
                  ))}
                </section>
              )}

              {/* Final Summary & Verification */}
              {(activeTask.finalSummary || activeTask.verification) && (
                <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)] p-5 space-y-4">
                  {activeTask.verification && (
                    <div className="space-y-2 pb-3 border-b border-[var(--border-hairline)]">
                      <div className="flex items-center gap-2 text-xs font-medium">
                        {activeTask.verification.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-400" />
                        )}
                        <span className="text-[var(--text-primary)]">
                          Verification: {activeTask.verification.summary}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-6">
                        {activeTask.verification.checks.map((chk, idx) => (
                          <p key={idx} className="text-xs text-[var(--text-secondary)]">
                            {chk.passed ? '✓' : '✕'} {chk.label}
                          </p>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeTask.finalSummary && (
                    <div className="space-y-1.5">
                      <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                        Verified Outcome
                      </h3>
                      <SafeMarkdown content={activeTask.finalSummary} />
                    </div>
                  )}
                </section>
              )}

              {/* Execution Log */}
              <section className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--surface-bg)]">
                <button
                  type="button"
                  onClick={() => setShowLogs((prev) => !prev)}
                  className="w-full px-5 py-3 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <span>Execution Log ({activeTask.logs.length})</span>
                  {showLogs ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronRight className="w-4 h-4" />
                  )}
                </button>
                {showLogs && (
                  <div className="px-5 pb-4 space-y-1.5 border-t border-[var(--border-hairline)] pt-3 max-h-64 overflow-y-auto font-mono text-[11px]">
                    {activeTask.logs.map((log) => (
                      <div key={log.id} className="flex items-start gap-2.5 text-[var(--text-secondary)]">
                        <span className="text-[var(--text-muted)] tabular-nums shrink-0">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                        <span className="uppercase text-[10px] text-[var(--text-muted)] w-14 shrink-0">
                          {log.level}
                        </span>
                        <span>{log.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Slide-Over Tasks Drawer */}
      {listOpen && (
        <div className="fixed inset-0 z-40 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setListOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-[var(--surface-bg)] border-r border-[var(--border-strong)] flex flex-col shadow-2xl">
            <div className="h-13 px-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <span className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Task History
              </span>
              <button
                type="button"
                onClick={() => setListOpen(false)}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {tasks.length === 0 ? (
                <p className="px-3 py-6 text-xs text-[var(--text-muted)] text-center">
                  No tasks yet.
                </p>
              ) : (
                tasks.map((t) => {
                  const selected = activeTask?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectTask(t.id);
                        setListOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--surface-hover)]/60 text-[var(--text-secondary)]'
                      }`}
                    >
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {t.title}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                        {statusLabel(t.status).text} · {t.completedSteps}/{t.totalSteps} steps
                      </p>
                    </button>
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
