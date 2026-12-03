import type {
  Conversation,
  ConversationSummary,
  UserSettings,
} from '../../shared/types.ts';

export interface ExportBundle {
  exportedAt: string;
  adapter: string;
  settings: UserSettings;
  conversations: Conversation[];
}

export interface StorageMetadata {
  adapterName: string;
  location: string;
}

/**
 * Storage abstraction so Phase 1 file-based persistence can later swap
 * cleanly to Firestore or local SQLite (Tauri) without changing API routes.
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
  exportAll(): Promise<ExportBundle>;
  getMetadata(): StorageMetadata;
}
