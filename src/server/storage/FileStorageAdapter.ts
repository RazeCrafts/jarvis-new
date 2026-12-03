import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_HOME_WIDGETS,
  DEFAULT_ROUTING_RULES,
  DEFAULT_USER_SETTINGS,
  type AutomationWorkflow,
  type Conversation,
  type ConversationSummary,
  type CustomProviderConfig,
  type CustomSkill,
  type DesktopPairingRecord,
  type MemoryItem,
  type TaskRecord,
  type TaskSummary,
  type UsageRecord,
  type UserSettings,
} from '../../shared/types.ts';
import { normalizeThemeMode } from '../validation.ts';
import type { ExportBundle, StorageAdapter, StorageMetadata } from './StorageAdapter.ts';

interface PersistedDatabase {
  version: number;
  settings: UserSettings;
  conversations: Record<string, Conversation>;
  tasks: Record<string, TaskRecord>;
  memories: Record<string, MemoryItem>;
  skills: Record<string, CustomSkill>;
  automations: Record<string, AutomationWorkflow>;
  usage: UsageRecord[];
  pairings: Record<string, DesktopPairingRecord>;
  customProviders: Record<string, CustomProviderConfig>;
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
        version: 4,
        settings: this.normalizeSettings(parsed.settings),
        conversations: parsed.conversations ?? {},
        tasks: parsed.tasks ?? {},
        memories: parsed.memories ?? {},
        skills: parsed.skills ?? {},
        automations: parsed.automations ?? {},
        usage: Array.isArray(parsed.usage) ? parsed.usage.slice(-200) : [],
        pairings: parsed.pairings ?? {},
        customProviders: parsed.customProviders ?? {},
      };
    } catch {
      this.cache = {
        version: 4,
        settings: {
          ...DEFAULT_USER_SETTINGS,
          routingRules: DEFAULT_ROUTING_RULES.map((r) => ({ ...r })),
          homeWidgets: DEFAULT_HOME_WIDGETS.map((w) => ({ ...w })),
          updatedAt: new Date().toISOString(),
        },
        conversations: {},
        tasks: {},
        memories: {},
        skills: {},
        automations: {},
        usage: [],
        pairings: {},
        customProviders: {},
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

    const mergedRules =
      Array.isArray(input?.routingRules) && input.routingRules.length > 0
        ? DEFAULT_ROUTING_RULES.map((def) => {
            const match = input.routingRules!.find((r) => r.taskType === def.taskType);
            return {
              ...def,
              providerId:
                match && typeof match.providerId === 'string' && match.providerId.trim()
                  ? match.providerId.trim()
                  : def.providerId,
              model:
                match && typeof match.model === 'string' && match.model.trim()
                  ? match.model.trim()
                  : def.model,
            };
          })
        : DEFAULT_ROUTING_RULES.map((r) => ({ ...r }));

    return {
      ...DEFAULT_USER_SETTINGS,
      ...input,
      theme: normalizeThemeMode(input?.theme ?? DEFAULT_USER_SETTINGS.theme),
      fontStyle:
        input?.fontStyle === 'editorial' || input?.fontStyle === 'technical'
          ? input.fontStyle
          : 'modern',
      approvalMode: input?.approvalMode === 'strict' ? 'strict' : 'balanced',
      preferredProvider:
        typeof input?.preferredProvider === 'string' && input.preferredProvider.trim()
          ? input.preferredProvider
          : 'auto',
      preferredModel:
        typeof input?.preferredModel === 'string' && input.preferredModel.trim()
          ? input.preferredModel
          : 'auto',
      routingMode:
        input?.routingMode === 'ask_confirm' || input?.routingMode === 'manual'
          ? input.routingMode
          : 'auto_route',
      autoFailover:
        typeof input?.autoFailover === 'boolean' ? input.autoFailover : true,
      routingRules: mergedRules,
      memoryEnabled:
        typeof input?.memoryEnabled === 'boolean' ? input.memoryEnabled : true,
      voiceEnabled:
        typeof input?.voiceEnabled === 'boolean' ? input.voiceEnabled : true,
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
      routingRules: db.settings.routingRules.map((r) => ({ ...r })),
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

  async listMemories(): Promise<MemoryItem[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.memories)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((m) => ({ ...m }));
  }

  async saveMemory(memory: MemoryItem): Promise<MemoryItem> {
    const db = await this.ensureLoaded();
    db.memories[memory.id] = { ...memory };
    await this.flush();
    return { ...db.memories[memory.id] };
  }

  async deleteMemory(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.memories[id]) return false;
    delete db.memories[id];
    await this.flush();
    return true;
  }

  async listSkills(): Promise<CustomSkill[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.skills)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((s) => ({ ...s }));
  }

  async saveSkill(skill: CustomSkill): Promise<CustomSkill> {
    const db = await this.ensureLoaded();
    db.skills[skill.id] = { ...skill };
    await this.flush();
    return { ...db.skills[skill.id] };
  }

  async deleteSkill(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.skills[id]) return false;
    delete db.skills[id];
    await this.flush();
    return true;
  }

  async listAutomations(): Promise<AutomationWorkflow[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.automations)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((a) => ({ ...a }));
  }

  async getAutomation(id: string): Promise<AutomationWorkflow | null> {
    const db = await this.ensureLoaded();
    const item = db.automations[id];
    return item ? { ...item } : null;
  }

  async saveAutomation(automation: AutomationWorkflow): Promise<AutomationWorkflow> {
    const db = await this.ensureLoaded();
    db.automations[automation.id] = { ...automation };
    await this.flush();
    return { ...db.automations[automation.id] };
  }

  async deleteAutomation(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.automations[id]) return false;
    delete db.automations[id];
    await this.flush();
    return true;
  }

  async listUsage(limit = 50): Promise<UsageRecord[]> {
    const db = await this.ensureLoaded();
    return db.usage
      .slice(-Math.max(1, Math.min(200, limit)))
      .reverse()
      .map((u) => ({ ...u }));
  }

  async recordUsage(entry: UsageRecord): Promise<void> {
    const db = await this.ensureLoaded();
    db.usage.push({ ...entry });
    if (db.usage.length > 200) {
      db.usage = db.usage.slice(-200);
    }
    await this.flush();
  }

  async listPairings(): Promise<DesktopPairingRecord[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.pairings)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => ({
        ...p,
        allowedCapabilities: [...p.allowedCapabilities],
      }));
  }

  async savePairing(pairing: DesktopPairingRecord): Promise<DesktopPairingRecord> {
    const db = await this.ensureLoaded();
    db.pairings[pairing.id] = {
      ...pairing,
      allowedCapabilities: [...pairing.allowedCapabilities],
    };
    await this.flush();
    return {
      ...db.pairings[pairing.id],
      allowedCapabilities: [...db.pairings[pairing.id].allowedCapabilities],
    };
  }

  async deletePairing(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.pairings[id]) return false;
    delete db.pairings[id];
    await this.flush();
    return true;
  }

  async listCustomProviders(): Promise<CustomProviderConfig[]> {
    const db = await this.ensureLoaded();
    return Object.values(db.customProviders)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((p) => ({
        ...p,
        models: [...p.models],
        capabilities: [...p.capabilities],
      }));
  }

  async saveCustomProvider(provider: CustomProviderConfig): Promise<CustomProviderConfig> {
    const db = await this.ensureLoaded();
    db.customProviders[provider.id] = {
      ...provider,
      models: [...provider.models],
      capabilities: [...provider.capabilities],
    };
    await this.flush();
    return {
      ...db.customProviders[provider.id],
      models: [...db.customProviders[provider.id].models],
      capabilities: [...db.customProviders[provider.id].capabilities],
    };
  }

  async deleteCustomProvider(id: string): Promise<boolean> {
    const db = await this.ensureLoaded();
    if (!db.customProviders[id]) return false;
    delete db.customProviders[id];
    await this.flush();
    return true;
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
      memories: await this.listMemories(),
      skills: await this.listSkills(),
      automations: await this.listAutomations(),
      customProviders: await this.listCustomProviders(),
    };
  }

  getMetadata(): StorageMetadata {
    return {
      adapterName: 'FileStorageAdapter (JSON)',
      location: './data/jarvis-db.json',
    };
  }
}
