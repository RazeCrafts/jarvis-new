import type {
  ChatMessage,
  GroundingMode,
  GroundingSource,
  MemoryItem,
  ReasoningDepth,
  RoutingTaskType,
  UserSettings,
} from '../../shared/types.ts';

export interface StreamChatParams {
  messages: ChatMessage[];
  settings: UserSettings;
  memories?: MemoryItem[];
  providerId?: string;
  model?: string;
  taskType?: RoutingTaskType;
  groundingMode?: GroundingMode;
  userLocation?: { latitude: number; longitude: number };
  signal?: AbortSignal;
}

export interface StreamCallbacks {
  onDelta: (chunk: string) => void;
  onGrounding?: (sources: GroundingSource[]) => void;
}

export interface StreamResult {
  text: string;
  model: string;
  providerId: string;
  latencyMs: number;
  aborted: boolean;
  failoverFrom?: string;
  failoverReason?: string;
  routedTaskType?: RoutingTaskType;
  groundingSources?: GroundingSource[];
}

export interface GenerateTextParams {
  prompt: string;
  systemInstruction?: string;
  reasoningDepth?: ReasoningDepth;
  providerId?: string;
  model?: string;
  taskType?: RoutingTaskType;
  signal?: AbortSignal;
}

export interface GenerateJsonParams {
  prompt: string;
  systemInstruction?: string;
  responseSchema: Record<string, unknown>;
  reasoningDepth?: ReasoningDepth;
  providerId?: string;
  model?: string;
  taskType?: RoutingTaskType;
  signal?: AbortSignal;
}

export interface ProviderHealthResult {
  ok: boolean;
  configured: boolean;
  providerId: string;
  model: string;
  latencyMs?: number;
  message: string;
  code?:
    | 'MISSING_KEY'
    | 'API_KEY_INVALID'
    | 'PERMISSION_DENIED'
    | 'RESOURCE_EXHAUSTED'
    | 'NOT_FOUND'
    | 'SERVICE_UNAVAILABLE'
    | 'UNKNOWN';
}

export interface ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly defaultModel: string;
  readonly models: string[];
  readonly apiFormat: 'gemini' | 'openai' | 'anthropic';
  readonly envKeyHint: string;
  readonly requiresApiKey: boolean;
  readonly speedTier: 'fast' | 'balanced' | 'deep';
  readonly isCustom?: boolean;
  readonly capabilities: string[];
  isConfigured(): boolean;
  healthCheck(model?: string): Promise<ProviderHealthResult>;
  listModels?(): Promise<string[]>;
  streamChat(params: StreamChatParams, callbacks: StreamCallbacks): Promise<StreamResult>;
  generateText(
    params: GenerateTextParams,
  ): Promise<{ text: string; model: string; providerId: string; latencyMs: number }>;
  generateJson<T>(
    params: GenerateJsonParams,
  ): Promise<{ data: T; model: string; providerId: string; latencyMs: number }>;
}

export function formatMemoriesContext(memories?: MemoryItem[]): string {
  if (!memories || memories.length === 0) return '';
  const active = memories.filter((m) => m.enabled).slice(0, 20);
  if (active.length === 0) return '';
  const lines = active.map((m) => `- [${m.category}] ${m.title}: ${m.content}`);
  return `User-approved Long-Term Memory:\n${lines.join('\n')}`;
}
