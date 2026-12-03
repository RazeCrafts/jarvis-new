import type {
  AutomationWorkflow,
  Conversation,
  ConversationSummary,
  CustomProviderConfig,
  CustomSkill,
  DesktopPairingRecord,
  MemoryItem,
  TaskRecord,
  TaskSummary,
  UsageRecord,
  UserSettings,
} from '../../shared/types.ts';

export interface ExportBundle {
  exportedAt: string;
  adapter: string;
  settings: UserSettings;
  conversations: Conversation[];
  tasks: TaskRecord[];
  memories: MemoryItem[];
  skills: CustomSkill[];
  automations: AutomationWorkflow[];
  customProviders: CustomProviderConfig[];
}

export interface StorageMetadata {
  adapterName: string;
  location: string;
}

/**
 * Storage abstraction so file-based persistence can swap cleanly
 * to Firestore or local SQLite (Tauri) without changing API or brain routes.
 */
export interface StorageAdapter {
  init(): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<UserSettings>;

  listConversations(): Promise<ConversationSummary[]>;
  getConversation(id: string): Promise<Conversation | null>;
  createConversation(id: string, title?: string): Promise<Conversation>;
  saveConversation(conversation: Conversation): Promise<Conversation>;
  deleteConversation(id: string): Promise<boolean>;
  clearAllConversations(): Promise<void>;

  listTasks(): Promise<TaskSummary[]>;
  getTask(id: string): Promise<TaskRecord | null>;
  saveTask(task: TaskRecord): Promise<TaskRecord>;
  deleteTask(id: string): Promise<boolean>;
  clearAllTasks(): Promise<void>;

  listMemories(): Promise<MemoryItem[]>;
  saveMemory(memory: MemoryItem): Promise<MemoryItem>;
  deleteMemory(id: string): Promise<boolean>;

  listSkills(): Promise<CustomSkill[]>;
  saveSkill(skill: CustomSkill): Promise<CustomSkill>;
  deleteSkill(id: string): Promise<boolean>;

  listAutomations(): Promise<AutomationWorkflow[]>;
  getAutomation(id: string): Promise<AutomationWorkflow | null>;
  saveAutomation(automation: AutomationWorkflow): Promise<AutomationWorkflow>;
  deleteAutomation(id: string): Promise<boolean>;

  listUsage(limit?: number): Promise<UsageRecord[]>;
  recordUsage(entry: UsageRecord): Promise<void>;

  listPairings(): Promise<DesktopPairingRecord[]>;
  savePairing(pairing: DesktopPairingRecord): Promise<DesktopPairingRecord>;
  deletePairing(id: string): Promise<boolean>;

  listCustomProviders(): Promise<CustomProviderConfig[]>;
  saveCustomProvider(provider: CustomProviderConfig): Promise<CustomProviderConfig>;
  deleteCustomProvider(id: string): Promise<boolean>;

  exportAll(): Promise<ExportBundle>;
  getMetadata(): StorageMetadata;
}
