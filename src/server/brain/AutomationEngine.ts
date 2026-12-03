import crypto from 'node:crypto';
import type { AutomationCadence, AutomationWorkflow, TaskRecord } from '../../shared/types.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import { sanitizeString } from '../validation.ts';
import type { TaskManager } from './TaskManager.ts';

const CADENCES: AutomationCadence[] = ['manual', 'daily_morning', 'daily_evening', 'weekly'];

export class AutomationEngine {
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastTickHourKey = '';

  constructor(
    private readonly storage: StorageAdapter,
    private readonly taskManager: TaskManager,
  ) {}

  startScheduler(): void {
    if (this.timer) return;
    // Lightweight minute check while server process is running
    this.timer = setInterval(() => {
      void this.tick().catch(() => {});
    }, 60_000);
  }

  stopScheduler(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    const now = new Date();
    const hourKey = `${now.toISOString().slice(0, 13)}`;
    if (hourKey === this.lastTickHourKey) return;
    this.lastTickHourKey = hourKey;

    const hour = now.getHours();
    const day = now.getDay(); // 1 = Monday
    const automations = await this.storage.listAutomations();

    for (const auto of automations) {
      if (!auto.enabled || auto.cadence === 'manual') continue;
      const shouldRun =
        (auto.cadence === 'daily_morning' && hour === 8) ||
        (auto.cadence === 'daily_evening' && hour === 19) ||
        (auto.cadence === 'weekly' && day === 1 && hour === 9);

      if (shouldRun) {
        await this.runNow(auto.id).catch(() => {});
      }
    }
  }

  async listAutomations(): Promise<AutomationWorkflow[]> {
    return this.storage.listAutomations();
  }

  async createAutomation(input: {
    name: string;
    description?: string;
    goalPrompt: string;
    cadence?: AutomationCadence;
  }): Promise<AutomationWorkflow> {
    const name = sanitizeString(input.name, 80);
    const description = sanitizeString(input.description, 280) || 'Reusable JARVIS workflow';
    const goalPrompt = sanitizeString(input.goalPrompt, 4000);
    if (!name || !goalPrompt) {
      throw new Error('Automation name and prompt are required.');
    }
    const cadence: AutomationCadence = CADENCES.includes(input.cadence as AutomationCadence)
      ? (input.cadence as AutomationCadence)
      : 'manual';

    const now = new Date().toISOString();
    const workflow: AutomationWorkflow = {
      id: `auto_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      name,
      description,
      goalPrompt,
      cadence,
      enabled: true,
      runCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    return this.storage.saveAutomation(workflow);
  }

  async toggleAutomation(id: string, enabled: boolean): Promise<AutomationWorkflow> {
    const item = await this.storage.getAutomation(id);
    if (!item) throw new Error('Automation not found.');
    item.enabled = Boolean(enabled);
    item.updatedAt = new Date().toISOString();
    return this.storage.saveAutomation(item);
  }

  async deleteAutomation(id: string): Promise<boolean> {
    return this.storage.deleteAutomation(id);
  }

  async runNow(id: string): Promise<{ automation: AutomationWorkflow; task: TaskRecord }> {
    const item = await this.storage.getAutomation(id);
    if (!item) throw new Error('Automation not found.');

    const task = await this.taskManager.createTask({
      title: item.name,
      goal: item.goalPrompt,
      autoPlan: true,
    });
    const started = await this.taskManager.startOrResume(task.id);

    item.runCount += 1;
    item.lastRunAt = new Date().toISOString();
    item.lastTaskId = started.id;
    item.updatedAt = item.lastRunAt;
    const saved = await this.storage.saveAutomation(item);

    return { automation: saved, task: started };
  }
}
