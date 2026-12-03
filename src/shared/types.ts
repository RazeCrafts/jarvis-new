export type NavSection =
  | 'home'
  | 'assistant'
  | 'live'
  | 'studio'
  | 'research'
  | 'maps'
  | 'worlds'
  | 'tasks'
  | 'library'
  | 'automations'
  | 'connections'
  | 'settings';

export type GroundingMode = 'none' | 'google_search' | 'google_maps';

export interface GroundingSource {
  kind: 'web' | 'maps' | 'review';
  title: string;
  uri: string;
  snippet?: string;
}

export type ThemeMode =
  | 'obsidian'
  | 'midnight'
  | 'forest'
  | 'paper'
  | 'nordic'
  | 'system'
  | 'dark'
  | 'light';

export type AccentColorId =
  | 'cobalt'
  | 'emerald'
  | 'amber'
  | 'indigo'
  | 'crimson'
  | 'teal'
  | 'violet'
  | 'copper';

export type InterfaceDensity = 'comfortable' | 'compact' | 'spacious';

export type FontStyleId = 'modern' | 'editorial' | 'technical';

export type AvatarStyleId = 'monogram' | 'compass' | 'rings' | 'hex';

export type CommunicationStyle = 'concise' | 'balanced' | 'detailed';

export type ReasoningDepth = 'low' | 'medium' | 'high';

export type ApprovalMode = 'balanced' | 'strict';

export type RoutingMode = 'auto_route' | 'ask_confirm' | 'manual';

export type RoutingTaskType =
  | 'fast_chat'
  | 'complex_reasoning'
  | 'coding'
  | 'creative_writing'
  | 'planning_verification';

export interface RoutingRule {
  taskType: RoutingTaskType;
  label: string;
  description: string;
  providerId: string; // 'best_match' or specific provider id
  model: string; // 'auto' or specific model id
}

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
  fontStyle: FontStyleId;
  density: InterfaceDensity;
  sidebarCollapsed: boolean;
  avatarStyle: AvatarStyleId;
  assistantName: string;
  communicationStyle: CommunicationStyle;
  reasoningDepth: ReasoningDepth;
  approvalMode: ApprovalMode;
  preferredProvider: string;
  preferredModel: string;
  routingMode: RoutingMode;
  autoFailover: boolean;
  routingRules: RoutingRule[];
  memoryEnabled: boolean;
  voiceEnabled: boolean;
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
  failoverFrom?: string;
  failoverReason?: string;
  routedTaskType?: RoutingTaskType;
  groundingMode?: GroundingMode;
  groundingSources?: GroundingSource[];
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

export type ProviderFormat = 'gemini' | 'openai' | 'anthropic' | 'companion';

export interface CustomProviderConfig {
  id: string;
  name: string;
  apiFormat: 'openai' | 'anthropic' | 'gemini';
  baseUrl: string;
  defaultModel: string;
  models: string[];
  apiKeyEnvVar: string;
  requiresApiKey: boolean;
  capabilities: string[];
  speedTier: 'fast' | 'balanced' | 'deep';
  createdAt: string;
}

export interface ProviderStatus {
  id: string;
  name: string;
  model: string;
  models: string[];
  apiFormat: ProviderFormat;
  envKeyHint: string;
  requiresApiKey: boolean;
  isCustom?: boolean;
  speedTier: 'fast' | 'balanced' | 'deep';
  phase: number;
  configured: boolean;
  inCooldown?: boolean;
  cooldownUntil?: string;
  cooldownReason?: string;
  status: 'ready' | 'unconfigured' | 'connected' | 'cooldown' | 'error' | 'planned';
  summary: string;
  capabilities: string[];
  latencyMs?: number;
  checkedAt?: string;
}

export interface RouteDecision {
  taskType: RoutingTaskType;
  providerId: string;
  providerName: string;
  model: string;
  reason: string;
  candidates: {
    providerId: string;
    providerName: string;
    model: string;
    speedTier: 'fast' | 'balanced' | 'deep';
  }[];
}

export interface HealthInfo {
  ok: boolean;
  appName: string;
  phase: string;
  storageAdapter: string;
  storageLocation: string;
  geminiConfigured: boolean;
  configuredProviders: string[];
  activeModel: string;
  timestamp: string;
}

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

export type SpecialistRole =
  | 'Researcher'
  | 'Analyst'
  | 'Coder'
  | 'Writer'
  | 'Verifier'
  | 'Operator';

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
  specialist?: SpecialistRole;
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
  providerId?: string;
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
  category: 'workspace' | 'reasoning' | 'utility' | 'web' | 'skill';
  permissionLevel: PermissionLevel;
}

export interface IntentAnalysis {
  intent: 'conversation' | 'task';
  confidence: number;
  reason: string;
  suggestedTitle?: string;
}

export type MemoryCategory = 'preference' | 'project' | 'fact' | 'task_summary';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  title: string;
  content: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomSkill {
  id: string;
  name: string;
  label: string;
  description: string;
  instructionTemplate: string;
  permissionLevel: PermissionLevel;
  enabled: boolean;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export type AutomationCadence = 'manual' | 'daily_morning' | 'daily_evening' | 'weekly';

export interface AutomationWorkflow {
  id: string;
  name: string;
  description: string;
  goalPrompt: string;
  cadence: AutomationCadence;
  enabled: boolean;
  runCount: number;
  lastRunAt?: string;
  lastTaskId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UsageRecord {
  id: string;
  timestamp: string;
  providerId: string;
  model: string;
  operation: 'chat_stream' | 'task_plan' | 'task_step' | 'task_verify' | 'health_check' | 'compare';
  latencyMs: number;
  status: 'ok' | 'error';
  failoverFrom?: string;
}

export interface DesktopPairingRecord {
  id: string;
  deviceName: string;
  tokenPreview: string;
  status: 'pending_pairing' | 'revoked';
  allowedCapabilities: string[];
  createdAt: string;
}

export const DEFAULT_ROUTING_RULES: RoutingRule[] = [
  {
    taskType: 'fast_chat',
    label: 'Fast Chat & Live Assist',
    description: 'Quick Q&A, rapid brainstorming, and low-latency conversation',
    providerId: 'best_match',
    model: 'auto',
  },
  {
    taskType: 'complex_reasoning',
    label: 'Complex Analysis & Deep Reasoning',
    description: 'Architecture trade-offs, multi-factor research, and deep synthesis',
    providerId: 'best_match',
    model: 'auto',
  },
  {
    taskType: 'coding',
    label: 'Coding & Technical Debugging',
    description: 'Code generation, refactoring, scripts, and diagnostics',
    providerId: 'best_match',
    model: 'auto',
  },
  {
    taskType: 'creative_writing',
    label: 'Writing, Reports & Briefings',
    description: 'Long-form documents, emails, and polished deliverables',
    providerId: 'best_match',
    model: 'auto',
  },
  {
    taskType: 'planning_verification',
    label: 'Task Planning & Verification',
    description: 'Structured JSON task planning and goal-outcome verification',
    providerId: 'best_match',
    model: 'auto',
  },
];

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
    description: 'Live model connection, storage backend, and active capabilities',
    enabled: true,
  },
];

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'obsidian',
  accentColor: 'copper',
  fontStyle: 'modern',
  density: 'comfortable',
  sidebarCollapsed: false,
  avatarStyle: 'compass',
  assistantName: 'JARVIS',
  communicationStyle: 'balanced',
  reasoningDepth: 'medium',
  approvalMode: 'balanced',
  preferredProvider: 'auto',
  preferredModel: 'auto',
  routingMode: 'auto_route',
  autoFailover: true,
  routingRules: DEFAULT_ROUTING_RULES,
  memoryEnabled: true,
  voiceEnabled: true,
  customInstructions: '',
  homeWidgets: DEFAULT_HOME_WIDGETS,
  updatedAt: new Date(0).toISOString(),
};
