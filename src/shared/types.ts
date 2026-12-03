export type NavSection =
  | 'home'
  | 'assistant'
  | 'tasks'
  | 'automations'
  | 'connections'
  | 'files'
  | 'settings';

export type ThemeMode = 'dark' | 'light' | 'system';

export type AccentColorId = 'cobalt' | 'emerald' | 'amber' | 'indigo' | 'crimson';

export type InterfaceDensity = 'comfortable' | 'compact';

export type AvatarStyleId = 'monogram' | 'compass' | 'rings' | 'hex';

export type CommunicationStyle = 'concise' | 'balanced' | 'detailed';

export type ReasoningDepth = 'low' | 'medium' | 'high';

export type HomeWidgetId = 'quick_actions' | 'recent_conversations' | 'system_readiness';

export interface HomeWidgetConfig {
  id: HomeWidgetId;
  label: string;
  description: string;
  enabled: boolean;
}

export interface UserSettings {
  theme: ThemeMode;
  accentColor: AccentColorId;
  density: InterfaceDensity;
  sidebarCollapsed: boolean;
  avatarStyle: AvatarStyleId;
  assistantName: string;
  communicationStyle: CommunicationStyle;
  reasoningDepth: ReasoningDepth;
  customInstructions: string;
  homeWidgets: HomeWidgetConfig[];
  updatedAt: string;
}

export type MessageRole = 'user' | 'assistant';

export type MessageStatus = 'complete' | 'streaming' | 'stopped' | 'error';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  status: MessageStatus;
  model?: string;
  providerId?: string;
  latencyMs?: number;
  errorMessage?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessagePreview: string;
}

export interface ProviderStatus {
  id: string;
  name: string;
  model: string;
  phase: number;
  status: 'ready' | 'unconfigured' | 'connected' | 'error' | 'planned';
  summary: string;
  latencyMs?: number;
  checkedAt?: string;
}

export interface HealthInfo {
  ok: boolean;
  appName: string;
  phase: string;
  storageAdapter: string;
  storageLocation: string;
  geminiConfigured: boolean;
  activeModel: string;
  timestamp: string;
}

/**
 * Architectural contracts reserved for Phase 2+ task orchestration and permissions.
 */
export type PlannedTaskState =
  | 'draft'
  | 'planned'
  | 'waiting_for_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type PermissionLevel =
  | 'read_only'
  | 'prepare_only'
  | 'approved_execution'
  | 'explicit_confirmation';

export const DEFAULT_HOME_WIDGETS: HomeWidgetConfig[] = [
  {
    id: 'quick_actions',
    label: 'Quick Starts',
    description: 'Prompt shortcuts that open a live Assistant session',
    enabled: true,
  },
  {
    id: 'recent_conversations',
    label: 'Recent Conversations',
    description: 'Resume your latest threads with JARVIS',
    enabled: true,
  },
  {
    id: 'system_readiness',
    label: 'System Readiness',
    description: 'Live model connection, storage backend, and roadmap scope',
    enabled: true,
  },
];

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'dark',
  accentColor: 'cobalt',
  density: 'comfortable',
  sidebarCollapsed: false,
  avatarStyle: 'monogram',
  assistantName: 'JARVIS',
  communicationStyle: 'balanced',
  reasoningDepth: 'medium',
  customInstructions: '',
  homeWidgets: DEFAULT_HOME_WIDGETS,
  updatedAt: new Date(0).toISOString(),
};
