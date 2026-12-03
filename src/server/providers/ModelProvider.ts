import type { ChatMessage, ReasoningDepth, UserSettings } from '../../shared/types.ts';

export interface StreamChatParams {
  messages: ChatMessage[];
  settings: UserSettings;
  signal?: AbortSignal;
}

export interface StreamCallbacks {
  onDelta: (chunk: string) => void;
}

export interface StreamResult {
  text: string;
  model: string;
  latencyMs: number;
  aborted: boolean;
}

export interface GenerateTextParams {
  prompt: string;
  systemInstruction?: string;
  reasoningDepth?: ReasoningDepth;
  signal?: AbortSignal;
}

export interface GenerateJsonParams {
  prompt: string;
  systemInstruction?: string;
  responseSchema: Record<string, unknown>;
  reasoningDepth?: ReasoningDepth;
  signal?: AbortSignal;
}

export interface ProviderHealthResult {
  ok: boolean;
  configured: boolean;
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
  isConfigured(): boolean;
  healthCheck(): Promise<ProviderHealthResult>;
  streamChat(params: StreamChatParams, callbacks: StreamCallbacks): Promise<StreamResult>;
  generateText(params: GenerateTextParams): Promise<{ text: string; model: string; latencyMs: number }>;
  generateJson<T>(params: GenerateJsonParams): Promise<{ data: T; model: string; latencyMs: number }>;
}
