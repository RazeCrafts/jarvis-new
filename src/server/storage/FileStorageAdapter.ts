import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_HOME_WIDGETS,
  DEFAULT_USER_SETTINGS,
  type Conversation,
  type ConversationSummary,
  type TaskRecord,
  type TaskSummary,
  type UserSettings,
} from '../../shared/types.ts';
import type { ExportBundle, StorageAdapter, StorageMetadata } from './StorageAdapter.ts';

interface PersistedDatabase {
  version: number;
  settings: UserSettings;
  conversations: Record<string, Conversation>;
  tasks: Record<string, TaskRecord>;
}

const DB_FILENAME = 'jarvis-db.json';

function summarizeConversation(conv: Conversation): ConversationSummary {
  const lastMsg = conv.messages[conv.messages.length - 1];
  const rawPreview = lastMsg ? lastMsg.content.replace(/\s+/g, ' ').trim() : '';
  const lastMessagePreview =
    rawPreview.length > 110 ? `${rawPreview.slice(0, 107)}...` : rawPreview;
  return {
    id: conv.id,
    title: conv.title,
    createdAt: conv.createdAt,
    updatedAt: conv.updatedAt,
    messageCount: conv.messages.length,
    lastMessagePreview,
  };
}

function summarizeTask(task: TaskRecord): TaskSummary {
  const completedSteps = task.steps.filter((s) => s.status === 'completed').length;
  const activeStep =
    task.steps.find(
      (s) => s.status === 'running' || s.status === 'waiting_for_approval',
    ) ?? task.steps[task.currentStepIndex];

  return {
    id: task.id,
    title: task.title,
    goal: task.goal,
    status: task.status,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    totalSteps: task.steps.length,
    completedSteps,
    currentStepTitle: activeStep?.title,
    needsApproval: task.status === 'waiting_for_approval',
    artifactCount: task.artifacts.length,
    errorMessage: task.errorMessage,
  };
}

function cloneTask(task: TaskRecord): TaskRecord {
  return {
    ...task,
    steps: task.steps.map((s) => ({
      ...s,
      toolInput: { ...s.toolInput },
    })),
    artifacts: task.artifacts.map((a) => ({ ...a })),
    logs: task.logs.map((l) => ({ ...l })),
    verification: task.verification
      ? {
          ...task.verification,
          checks: task.verification.checks.map((c) => ({ ...c })),
        }
      : undefined,
  };
}

export class FileStorageAdapter implements StorageAdapter {
  private readonly dataDir: string;
  private readonly dbPath: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private cache: PersistedDatabase | null = null;

  constructor(baseDir: string = process.cwd()) {
    this.dataDir = path.resolve(baseDir, 'data');
    const resolvedDb = path.resolve(this.dataDir, DB_FILENAME);
    if (!resolvedDb.startsWith(this.dataDir + path.sep)) {
      throw new Error('Invalid storage path configuration.');
    }
    this.dbPath = resolvedDb;
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    try {
      const raw = await fs.readFile(this.dbPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
      this.cache = {
        version: 2,
        settings: this.normalizeSettings(parsed.settings),
        conversations: parsed.conversations ?? {},
        tasks: parsed.tasks ?? {},
      };
    } catch {
      this.cache = {
        version: 2,
        settings: {
          ...DEFAULT_USER_SETTINGS,
          homeWidgets: DEFAULT_HOME_WIDGETS.map((w) => ({ ...w })),
          updatedAt: new Date().toISOString(),
        },
        conversations: {},
        tasks: {},
      };
      await this.flush();
    }
  }

  private normalizeSettings(input?: Partial<UserSettings>): UserSettings {
    const mergedWidgets =
      Array.isArray(input?.homeWidgets) && input.homeWidgets.length > 0
        ? input.homeWidgets
            .filter((w) => DEFAULT_HOME_WIDGETS.some((def) => def.id === w.id))
            .map((w) => {
              const def = DEFAULT_HOME_WIDGETS.find((d) => d.id === w.id)!;
              return {
                id: def.id,
                label: def.label,
                description: def.description,
                enabled: typeof w.enabled === 'boolean' ? w.enabled : def.enabled,
              };
            })
        : DEFAULT_HOME_WIDGETS.map((w) => ({ ...w }));

    for (const def of DEFAULT_HOME_WIDGETS) {
      if (!mergedWidgets.some((w) => w.id === def.id)) {
        if (def.id === 'active_tasks') {
          mergedWidgets.unshift({ ...def });
        } else {
          mergedWidgets.push({ ...def });
        }
      }
    }

    return {
      ...DEFAULT_USER_SETTINGS,
      ...input,
      approvalMode: input?.approvalMode === 'strict' ? 'strict' : 'balanced',
      homeWidgets: mergedWidgets,
      updatedAt: input?.updatedAt ?? new Date().toISOString(),
    };
  }

  private async ensureLoaded(): Promise<PersistedDatabase> {
    if (!this.cache) {
      await this.init();
    }
    return this.cache!;
  }

  private async flush(): Promise<void> {
    const snapshot = JSON.stringify(this.cache, null, 2);
    const tmpPath = path.resolve(this.dataDir, `${DB_FILENAME}.tmp`);
    if (!tmpPath.startsWith(this.dataDir + path.sep)) {
      throw new Error('Invalid temporary storage path.');
    }

    this.writeQueue = this.writeQueue.then(async () => {
      await fs.mkdir(this.dataDir, { recursive: true });
      await fs.writeFile(tmpPath, snapshot, 'utf-8');
      await fs.rename(tmpPath, this.dbPath);
    });

    return this.writeQueue;
  }

  async getSettings(): Promise<UserSettings> {
    const db = await this.ensureLoaded();
    return {
      ...db.settings,
      homeWidgets: db.settings.homeWidgets.map((w) => ({ ...w })),
    };
  }

  async saveSettings(settings: UserSettings): Promise<UserSettings> {
    const db = await this.ensureLoaded();
    db.settings = {
      ...this.normalizeSettings(settings),
      updatedAt: new Date().toISOString(),
    };
    await this.flush();
    return this.getSettings();
  }

  async listConversations(): Promise<ConversationSummary[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.conversations)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(summarizeConversation);
  }

  async getConversation(id: string): Promise<Conversation | null> {
    const db = await this.ensureLoaded();
    const conv = db.conversations[id];
    if (!conv) return null;
    return {
      ...conv,
      messages: conv.messages.map((m) => ({ ...m })),
    };
  }

  async createConversation(id: string, title = 'New conversation'): Promise<Conversation> {
    const db = await this.ensureLoaded();
    const now = new Date().toISOString();
    const conversation: Conversation = {
      id,
      title,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    db.conversations[id] = conversation;
    await this.flush();
    return { ...conversation, messages: [] };
  }

  async saveConversation(conversation: Conversation): Promise<Conversation> {
    const db = await this.ensureLoaded();
    db.conversations[conversation.id] = {
      ...conversation,
      messages: conversation.messages.map((m) => ({ ...m })),
    };
    await this.flush();
    return {
      ...db.conversations[conversation.id],
      messages: db.conversations[conversation.id].messages.map((m) => ({ ...m })),
    };
  }

  async deleteConversation(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.conversations[id]) return false;
    delete db.conversations[id];
    await this.flush();
    return true;
  }

  async clearAllConversations(): Promise<void> {
    const db = await this.ensureLoaded();
    db.conversations = {};
    await this.flush();
  }

  async listTasks(): Promise<TaskSummary[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.tasks)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(summarizeTask);
  }

  async getTask(id: string): Promise<TaskRecord | null> {
    const db = await this.ensureLoaded();
    const task = db.tasks[id];
    if (!task) return null;
    return cloneTask(task);
  }

  async saveTask(task: TaskRecord): Promise<TaskRecord> {
    const db = await this.ensureLoaded();
    db.tasks[task.id] = cloneTask(task);
    await this.flush();
    return cloneTask(db.tasks[task.id]);
  }

  async deleteTask(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.tasks[id]) return false;
    delete db.tasks[id];
    await this.flush();
    return true;
  }

  async clearAllTasks(): Promise<void> {
    const db = await this.ensureLoaded();
    db.tasks = {};
    await this.flush();
  }

  async exportAll(): Promise<ExportBundle> {
    const db = await this.ensureLoaded();
    return {
      exportedAt: new Date().toISOString(),
      adapter: 'FileStorageAdapter',
      settings: await this.getSettings(),
      conversations: Object.values(db.conversations).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      ),
      tasks: Object.values(db.tasks)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map(cloneTask),
    };
  }

  getMetadata(): StorageMetadata {
    return {
      adapterName: 'FileStorageAdapter (JSON)',
      location: './data/jarvis-db.json',
    };
  }
}
