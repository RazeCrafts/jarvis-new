import type {
  Conversation,
  ConversationSummary,
  TaskRecord,
  TaskSummary,
  UserSettings,
} from '../../shared/types.ts';

export interface ExportBundle {
  exportedAt: string;
  adapter: string;
  settings: UserSettings;
  conversations: Conversation[];
  tasks: TaskRecord[];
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

  exportAll(): Promise<ExportBundle>;
  getMetadata(): StorageMetadata;
}
