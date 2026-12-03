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

export type ApprovalMode = 'balanced' | 'strict';

export type HomeWidgetId =
  | 'active_tasks'
  | 'quick_actions'
  | 'recent_conversations'
  | 'system_readiness';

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
  approvalMode: ApprovalMode;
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
 * Phase 2: Task orchestration, tools, permissions, and verification contracts.
 */
export type TaskState =
  | 'draft'
  | 'planned'
  | 'waiting_for_approval'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type PlannedTaskState = TaskState;

export type PermissionLevel =
  | 'read_only'
  | 'prepare_only'
  | 'approved_execution'
  | 'explicit_confirmation';

export type TaskStepStatus =
  | 'pending'
  | 'waiting_for_approval'
  | 'running'
  | 'completed'
  | 'failed'
  | 'skipped';

export interface TaskStep {
  id: string;
  index: number;
  title: string;
  description: string;
  toolName: string;
  toolInput: Record<string, unknown>;
  permissionLevel: PermissionLevel;
  requiresApproval: boolean;
  approved?: boolean;
  status: TaskStepStatus;
  output?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface TaskArtifact {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  content: string;
  createdAt: string;
}

export interface TaskExecutionLog {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'approval';
  stepId?: string;
  message: string;
  details?: string;
}

export interface TaskVerificationResult {
  passed: boolean;
  summary: string;
  checkedAt: string;
  checks: {
    label: string;
    passed: boolean;
    detail?: string;
  }[];
}

export interface TaskRecord {
  id: string;
  title: string;
  goal: string;
  status: TaskState;
  intentSummary?: string;
  sourceConversationId?: string;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  currentStepIndex: number;
  steps: TaskStep[];
  artifacts: TaskArtifact[];
  logs: TaskExecutionLog[];
  verification?: TaskVerificationResult;
  finalSummary?: string;
  errorMessage?: string;
  model?: string;
}

export interface TaskSummary {
  id: string;
  title: string;
  goal: string;
  status: TaskState;
  createdAt: string;
  updatedAt: string;
  totalSteps: number;
  completedSteps: number;
  currentStepTitle?: string;
  needsApproval: boolean;
  artifactCount: number;
  errorMessage?: string;
}

export interface ToolInfo {
  name: string;
  label: string;
  description: string;
  category: 'workspace' | 'reasoning' | 'utility' | 'web';
  permissionLevel: PermissionLevel;
}

export interface IntentAnalysis {
  intent: 'conversation' | 'task';
  confidence: number;
  reason: string;
  suggestedTitle?: string;
}

export const DEFAULT_HOME_WIDGETS: HomeWidgetConfig[] = [
  {
    id: 'active_tasks',
    label: 'Active & Recent Tasks',
    description: 'Monitor running tasks, pending approvals, and verified outcomes',
    enabled: true,
  },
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
  approvalMode: 'balanced',
  customInstructions: '',
  homeWidgets: DEFAULT_HOME_WIDGETS,
  updatedAt: new Date(0).toISOString(),
};
