import crypto from 'node:crypto';
import type {
  TaskExecutionLog,
  TaskRecord,
  TaskSummary,
  UserSettings,
} from '../../shared/types.ts';
import type { ModelProvider } from '../providers/ModelProvider.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import type { ToolRegistry } from '../tools/ToolRegistry.ts';
import { PermissionBroker } from './PermissionBroker.ts';
import { Planner } from './Planner.ts';
import { VerificationService } from './VerificationService.ts';

function createLog(
  level: TaskExecutionLog['level'],
  message: string,
  stepId?: string,
  details?: string,
): TaskExecutionLog {
  return {
    id: `log_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
    timestamp: new Date().toISOString(),
    level,
    stepId,
    message,
    details,
  };
}

export class TaskManager {
  private readonly planner: Planner;
  private readonly permissions = new PermissionBroker();
  private readonly verifier: VerificationService;
  private readonly activeControllers = new Map<string, AbortController>();
  private readonly activeActions = new Map<string, 'pause' | 'cancel'>();

  constructor(
    private readonly storage: StorageAdapter,
    private readonly provider: ModelProvider,
    private readonly registry: ToolRegistry,
  ) {
    this.planner = new Planner(provider, registry, storage);
    this.verifier = new VerificationService(provider);
  }

  /**
   * On server startup, any task left in "running" state from a previous process
   * is safely transitioned to "paused" so it can be inspected or resumed.
   */
  async recoverInterruptedTasks(): Promise<void> {
    const summaries = await this.storage.listTasks();
    for (const s of summaries) {
      if (s.status === 'running') {
        const task = await this.storage.getTask(s.id);
        if (!task) continue;
        task.status = 'paused';
        task.updatedAt = new Date().toISOString();
        for (const step of task.steps) {
          if (step.status === 'running') {
            step.status = 'pending';
          }
        }
        task.logs.push(
          createLog(
            'warn',
            'Server restarted while task was running; safely paused for recovery.',
          ),
        );
        await this.storage.saveTask(task);
      }
    }
  }

  async listTasks(): Promise<TaskSummary[]> {
    return this.storage.listTasks();
  }

  async getTask(id: string): Promise<TaskRecord | null> {
    return this.storage.getTask(id);
  }

  async createTask(params: {
    goal: string;
    title?: string;
    sourceConversationId?: string;
    autoPlan?: boolean;
  }): Promise<TaskRecord> {
    const goal = params.goal.trim();
    if (!goal || goal.length > 8000) {
      throw new Error('Task goal must be between 1 and 8,000 characters.');
    }

    const now = new Date().toISOString();
    const task: TaskRecord = {
      id: `task_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      title: (params.title?.trim() || goal.slice(0, 56)).slice(0, 80),
      goal,
      status: 'draft',
      sourceConversationId: params.sourceConversationId,
      createdAt: now,
      updatedAt: now,
      currentStepIndex: 0,
      steps: [],
      artifacts: [],
      logs: [createLog('info', 'Task created in draft state.')],
    };

    await this.storage.saveTask(task);

    if (params.autoPlan !== false) {
      return this.planTask(task.id);
    }

    return task;
  }

  async planTask(id: string): Promise<TaskRecord> {
    const task = await this.storage.getTask(id);
    if (!task) throw new Error('Task not found.');
    if (this.activeControllers.has(id)) {
      throw new Error('Cannot re-plan while task is actively running.');
    }

    const settings = await this.storage.getSettings();
    const plan = await this.planner.createPlan(task.goal, settings);

    task.title = plan.title;
    task.intentSummary = plan.intentSummary;
    task.steps = plan.steps;
    task.currentStepIndex = 0;
    task.status = 'planned';
    task.model = plan.model;
    task.providerId = plan.providerId;
    task.errorMessage = undefined;
    task.verification = undefined;
    task.finalSummary = undefined;
    task.updatedAt = new Date().toISOString();
    task.logs.push(
      createLog(
        'info',
        `Generated ${plan.steps.length}-step execution plan with ${plan.model}.`,
      ),
    );

    return this.storage.saveTask(task);
  }

  async startOrResume(id: string): Promise<TaskRecord> {
    const existing = await this.storage.getTask(id);
    if (!existing) throw new Error('Task not found.');
    if (this.activeControllers.has(id)) {
      return existing;
    }

    if (existing.status === 'cancelled' || existing.status === 'completed') {
      throw new Error(`Cannot start a task in "${existing.status}" state.`);
    }

    if (existing.steps.length === 0) {
      await this.planTask(id);
    }

    const task = await this.storage.getTask(id);
    if (!task) throw new Error('Task not found.');

    if (task.status === 'waiting_for_approval') {
      return task;
    }

    // If retrying from failed state, reset failed step to pending
    if (task.status === 'failed') {
      for (const step of task.steps) {
        if (step.status === 'failed') {
          step.status = 'pending';
          step.error = undefined;
        }
      }
      task.errorMessage = undefined;
    }

    const now = new Date().toISOString();
    task.status = 'running';
    task.startedAt = task.startedAt ?? now;
    task.updatedAt = now;
    task.logs.push(createLog('info', 'Task execution started.'));
    await this.storage.saveTask(task);

    // Run orchestrator loop in background so HTTP response returns immediately
    void this.executeLoop(id);

    return (await this.storage.getTask(id))!;
  }

  async approveCurrentStep(id: string, approve: boolean): Promise<TaskRecord> {
    const task = await this.storage.getTask(id);
    if (!task) throw new Error('Task not found.');
    if (task.status !== 'waiting_for_approval') {
      throw new Error('Task is not waiting for approval.');
    }

    const step =
      task.steps.find((s) => s.status === 'waiting_for_approval') ??
      task.steps[task.currentStepIndex];
    if (!step) {
      throw new Error('No pending approval step found.');
    }

    if (approve) {
      step.approved = true;
      step.status = 'pending';
      task.status = 'running';
      task.updatedAt = new Date().toISOString();
      task.logs.push(
        createLog('approval', `User approved step "${step.title}" (${step.toolName}).`, step.id),
      );
      await this.storage.saveTask(task);
      void this.executeLoop(id);
      return (await this.storage.getTask(id))!;
    } else {
      step.approved = false;
      step.status = 'pending';
      task.status = 'paused';
      task.updatedAt = new Date().toISOString();
      task.logs.push(
        createLog('approval', `User declined approval for "${step.title}"; task paused.`, step.id),
      );
      return this.storage.saveTask(task);
    }
  }

  async pauseTask(id: string): Promise<TaskRecord> {
    const task = await this.storage.getTask(id);
    if (!task) throw new Error('Task not found.');

    if (task.status !== 'running' && task.status !== 'waiting_for_approval') {
      throw new Error(`Cannot pause task in "${task.status}" state.`);
    }

    const controller = this.activeControllers.get(id);
    if (controller) {
      this.activeActions.set(id, 'pause');
      controller.abort();
    }

    task.status = 'paused';
    for (const step of task.steps) {
      if (step.status === 'running' || step.status === 'waiting_for_approval') {
        step.status = 'pending';
      }
    }
    task.updatedAt = new Date().toISOString();
    task.logs.push(createLog('warn', 'Task paused by user.'));
    return this.storage.saveTask(task);
  }

  async cancelTask(id: string): Promise<TaskRecord> {
    const task = await this.storage.getTask(id);
    if (!task) throw new Error('Task not found.');

    const controller = this.activeControllers.get(id);
    if (controller) {
      this.activeActions.set(id, 'cancel');
      controller.abort();
    }

    task.status = 'cancelled';
    for (const step of task.steps) {
      if (
        step.status === 'pending' ||
        step.status === 'running' ||
        step.status === 'waiting_for_approval'
      ) {
        step.status = 'skipped';
      }
    }
    task.updatedAt = new Date().toISOString();
    task.logs.push(createLog('warn', 'Task cancelled by user.'));
    return this.storage.saveTask(task);
  }

  async deleteTask(id: string): Promise<boolean> {
    const controller = this.activeControllers.get(id);
    if (controller) {
      this.activeActions.set(id, 'cancel');
      controller.abort();
    }
    return this.storage.deleteTask(id);
  }

  private async executeLoop(id: string): Promise<void> {
    const controller = new AbortController();
    this.activeControllers.set(id, controller);
    this.activeActions.delete(id);

    try {
      while (true) {
        if (controller.signal.aborted) break;

        const task = await this.storage.getTask(id);
        if (!task || task.status !== 'running') break;

        const settings: UserSettings = await this.storage.getSettings();
        const nextIdx = task.steps.findIndex((s) => s.status === 'pending');

        if (nextIdx === -1) {
          // All steps completed — run VerificationService before marking completed
          task.logs.push(createLog('info', 'Running post-execution verification checks...'));
          await this.storage.saveTask(task);

          const { verification, finalSummary } = await this.verifier.verifyTask(
            task,
            settings,
            controller.signal,
          );

          const refreshed = await this.storage.getTask(id);
          if (!refreshed || refreshed.status !== 'running') break;

          refreshed.verification = verification;
          refreshed.finalSummary = finalSummary;
          refreshed.completedAt = new Date().toISOString();
          refreshed.updatedAt = refreshed.completedAt;

          if (verification.passed) {
            refreshed.status = 'completed';
            refreshed.logs.push(
              createLog('info', `Verification passed: ${verification.summary}`),
            );
          } else {
            refreshed.status = 'failed';
            refreshed.errorMessage = verification.summary;
            refreshed.logs.push(
              createLog('error', `Verification failed: ${verification.summary}`),
            );
          }
          await this.storage.saveTask(refreshed);
          break;
        }

        task.currentStepIndex = nextIdx;
        const step = task.steps[nextIdx];

        const decision = this.permissions.evaluateStep(step, settings);
        if (!decision.allowed && decision.requiresApproval) {
          step.status = 'waiting_for_approval';
          task.status = 'waiting_for_approval';
          task.updatedAt = new Date().toISOString();
          task.logs.push(
            createLog(
              'approval',
              `Paused for user approval before "${step.title}" (${step.toolName}).`,
              step.id,
              decision.reason,
            ),
          );
          await this.storage.saveTask(task);
          break;
        }

        const tool = this.registry.get(step.toolName);
        if (!tool) {
          step.status = 'failed';
          step.error = `Unknown tool: ${step.toolName}`;
          task.status = 'failed';
          task.errorMessage = step.error;
          task.updatedAt = new Date().toISOString();
          task.logs.push(createLog('error', step.error, step.id));
          await this.storage.saveTask(task);
          break;
        }

        step.status = 'running';
        step.startedAt = new Date().toISOString();
        task.updatedAt = step.startedAt;
        task.logs.push(
          createLog('info', `Executing step ${nextIdx + 1}: ${step.title}`, step.id, `Tool: ${tool.name}`),
        );
        await this.storage.saveTask(task);

        const priorOutputs = task.steps
          .slice(0, nextIdx)
          .filter((s) => s.status === 'completed' && s.output)
          .map((s) => ({
            stepTitle: s.title,
            toolName: s.toolName,
            output: s.output!,
          }));

        try {
          const result = await tool.execute(step.toolInput, {
            task,
            settings,
            storage: this.storage,
            provider: this.provider,
            priorOutputs,
            signal: controller.signal,
          });

          const after = await this.storage.getTask(id);
          if (!after || after.status !== 'running') {
            break;
          }

          const targetStep = after.steps[nextIdx];
          targetStep.status = 'completed';
          targetStep.output = result.output;
          targetStep.completedAt = new Date().toISOString();
          if (result.artifact) {
            after.artifacts.push(result.artifact);
          }
          after.updatedAt = targetStep.completedAt;
          after.logs.push(
            createLog(
              'info',
              `Completed step ${nextIdx + 1}: ${targetStep.title}`,
              targetStep.id,
            ),
          );
          await this.storage.saveTask(after);
        } catch (err) {
          const requestedAction = this.activeActions.get(id);
          if (controller.signal.aborted && requestedAction) {
            break;
          }

          const msg = err instanceof Error ? err.message : 'Step execution failed.';
          const after = await this.storage.getTask(id);
          if (!after || after.status !== 'running') break;

          const targetStep = after.steps[nextIdx];
          targetStep.status = 'failed';
          targetStep.error = msg;
          targetStep.completedAt = new Date().toISOString();
          after.status = 'failed';
          after.errorMessage = msg;
          after.updatedAt = targetStep.completedAt;
          after.logs.push(createLog('error', `Step failed: ${msg}`, targetStep.id));
          await this.storage.saveTask(after);
          break;
        }
      }
    } catch (err) {
      const requestedAction = this.activeActions.get(id);
      if (!(controller.signal.aborted && requestedAction)) {
        const msg = err instanceof Error ? err.message : 'Unexpected task execution failure.';
        const task = await this.storage.getTask(id);
        if (task && task.status === 'running') {
          task.status = 'failed';
          task.errorMessage = msg;
          task.updatedAt = new Date().toISOString();
          task.logs.push(createLog('error', msg));
          await this.storage.saveTask(task);
        }
      }
    } finally {
      this.activeControllers.delete(id);
      this.activeActions.delete(id);
    }
  }
}
