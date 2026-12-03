import type {
  AutomationCadence,
  AutomationWorkflow,
  Conversation,
  ConversationSummary,
  CustomProviderConfig,
  CustomSkill,
  DesktopPairingRecord,
  GroundingMode,
  GroundingSource,
  HealthInfo,
  IntentAnalysis,
  MemoryCategory,
  MemoryItem,
  PermissionLevel,
  ProviderStatus,
  RouteDecision,
  RoutingTaskType,
  TaskRecord,
  TaskSummary,
  ToolInfo,
  UsageRecord,
  UserSettings,
} from '../shared/types';

export interface SemanticMatchResult {
  id: string;
  kind: 'memory' | 'task' | 'conversation' | 'upload';
  title: string;
  subtitle?: string;
  excerpt: string;
  score: number;
}

export interface DecisionQuestionPayload {
  id: string;
  type: 'noul' | 'choice' | 'score';
  instructions: string;
  criteria?: Record<string, string> | string[];
}

export interface DeepResearchSnapshot {
  interactionId: string;
  status: string;
  reportText: string;
  thoughts: string[];
  images: { mimeType: string; dataUrl: string }[];
  isPlan: boolean;
  error?: string;
}

export interface StreamMetaEvent {
  conversationId: string;
  conversationTitle: string;
  assistantMessageId: string;
  model: string;
  providerId: string;
}

export interface StreamDoneEvent {
  status: 'complete' | 'stopped';
  latencyMs: number;
  conversation: Conversation;
}

export interface StreamErrorEvent {
  error: string;
  latencyMs?: number;
  conversation?: Conversation;
}

export interface ProviderCheckResult {
  ok: boolean;
  configured: boolean;
  providerId: string;
  model: string;
  latencyMs?: number;
  message: string;
  code?: string;
}

export interface CompareResultItem {
  providerId: string;
  model: string;
  latencyMs: number;
  text?: string;
  error?: string;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
    );
  }
  return data as T;
}

export const jarvisApi = {
  getHealth(): Promise<HealthInfo> {
    return requestJson<HealthInfo>('/api/health');
  },

  checkGeminiConnection(): Promise<ProviderCheckResult> {
    return this.checkProvider('gemini');
  },

  checkProvider(id: string, model?: string): Promise<ProviderCheckResult> {
    return fetch(`/api/health/provider/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(model ? { model } : {}),
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      return data as ProviderCheckResult;
    });
  },

  getProviders(): Promise<{ providers: ProviderStatus[] }> {
    return requestJson<{ providers: ProviderStatus[] }>('/api/providers');
  },

  discoverProviderModels(id: string): Promise<{ providerId: string; models: string[] }> {
    return requestJson<{ providerId: string; models: string[] }>(
      `/api/providers/${encodeURIComponent(id)}/models`,
    );
  },

  createCustomProvider(payload: {
    name: string;
    apiFormat: 'openai' | 'anthropic' | 'gemini';
    baseUrl: string;
    defaultModel: string;
    models: string[];
    apiKeyEnvVar: string;
    requiresApiKey: boolean;
    capabilities: string[];
    speedTier: 'fast' | 'balanced' | 'deep';
  }): Promise<{ provider: CustomProviderConfig; providers: ProviderStatus[] }> {
    return requestJson<{ provider: CustomProviderConfig; providers: ProviderStatus[] }>(
      '/api/providers/custom',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  deleteCustomProvider(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/providers/custom/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  recommendRoute(payload: {
    prompt: string;
    providerId?: string;
    model?: string;
  }): Promise<RouteDecision> {
    return requestJson<RouteDecision>('/api/brain/route', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  compareModels(payload: {
    prompt: string;
    targets: { providerId: string; model?: string }[];
  }): Promise<{ results: CompareResultItem[] }> {
    return requestJson<{ results: CompareResultItem[] }>('/api/assistant/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getTools(): Promise<{ tools: ToolInfo[] }> {
    return requestJson<{ tools: ToolInfo[] }>('/api/tools');
  },

  analyzeIntent(message: string): Promise<IntentAnalysis> {
    return requestJson<IntentAnalysis>('/api/brain/intent', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  },

  // --- Tasks ---
  listTasks(): Promise<{ tasks: TaskSummary[] }> {
    return requestJson<{ tasks: TaskSummary[] }>('/api/tasks');
  },

  createTask(payload: {
    goal: string;
    title?: string;
    sourceConversationId?: string;
    autoPlan?: boolean;
    autoStart?: boolean;
  }): Promise<TaskRecord> {
    return requestJson<TaskRecord>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getTask(id: string): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}`);
  },

  planTask(id: string): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/plan`, {
      method: 'POST',
    });
  },

  startTask(id: string): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/start`, {
      method: 'POST',
    });
  },

  approveTaskStep(id: string, approve: boolean): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ approve }),
    });
  },

  pauseTask(id: string): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/pause`, {
      method: 'POST',
    });
  },

  cancelTask(id: string): Promise<TaskRecord> {
    return requestJson<TaskRecord>(`/api/tasks/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    });
  },

  deleteTask(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/tasks/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // --- Memories ---
  listMemories(): Promise<{ memories: MemoryItem[] }> {
    return requestJson<{ memories: MemoryItem[] }>('/api/memories');
  },

  createMemory(payload: {
    category: MemoryCategory;
    title: string;
    content: string;
    enabled?: boolean;
  }): Promise<MemoryItem> {
    return requestJson<MemoryItem>('/api/memories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMemory(
    id: string,
    patch: Partial<Pick<MemoryItem, 'category' | 'title' | 'content' | 'enabled'>>,
  ): Promise<MemoryItem> {
    return requestJson<MemoryItem>(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },

  deleteMemory(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/memories/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // --- Custom Skills ---
  listSkills(): Promise<{ skills: CustomSkill[] }> {
    return requestJson<{ skills: CustomSkill[] }>('/api/skills');
  },

  createSkill(payload: {
    label: string;
    description: string;
    instructionTemplate: string;
    permissionLevel?: PermissionLevel;
  }): Promise<CustomSkill> {
    return requestJson<CustomSkill>('/api/skills', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleSkill(id: string, enabled: boolean): Promise<CustomSkill> {
    return requestJson<CustomSkill>(`/api/skills/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },

  deleteSkill(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/skills/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // --- Automations ---
  listAutomations(): Promise<{ automations: AutomationWorkflow[] }> {
    return requestJson<{ automations: AutomationWorkflow[] }>('/api/automations');
  },

  createAutomation(payload: {
    name: string;
    description?: string;
    goalPrompt: string;
    cadence?: AutomationCadence;
  }): Promise<AutomationWorkflow> {
    return requestJson<AutomationWorkflow>('/api/automations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleAutomation(id: string, enabled: boolean): Promise<AutomationWorkflow> {
    return requestJson<AutomationWorkflow>(`/api/automations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
  },

  runAutomation(id: string): Promise<{ automation: AutomationWorkflow; task: TaskRecord }> {
    return requestJson<{ automation: AutomationWorkflow; task: TaskRecord }>(
      `/api/automations/${encodeURIComponent(id)}/run`,
      { method: 'POST' },
    );
  },

  deleteAutomation(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/automations/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // --- Usage & Desktop Pairings ---
  listUsage(): Promise<{ usage: UsageRecord[] }> {
    return requestJson<{ usage: UsageRecord[] }>('/api/usage');
  },

  listPairings(): Promise<{ pairings: DesktopPairingRecord[] }> {
    return requestJson<{ pairings: DesktopPairingRecord[] }>('/api/pairings');
  },

  createPairing(payload: {
    deviceName: string;
    allowedCapabilities?: string[];
  }): Promise<{ pairing: DesktopPairingRecord; oneTimeToken: string }> {
    return requestJson<{ pairing: DesktopPairingRecord; oneTimeToken: string }>(
      '/api/pairings',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    );
  },

  deletePairing(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/pairings/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  // --- Settings & Conversations ---
  getSettings(): Promise<UserSettings> {
    return requestJson<UserSettings>('/api/settings');
  },

  updateSettings(patch: Partial<UserSettings>): Promise<UserSettings> {
    return requestJson<UserSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
  },

  listConversations(): Promise<{ conversations: ConversationSummary[] }> {
    return requestJson<{ conversations: ConversationSummary[] }>('/api/conversations');
  },

  createConversation(title?: string): Promise<Conversation> {
    return requestJson<Conversation>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
  },

  getConversation(id: string): Promise<Conversation> {
    return requestJson<Conversation>(`/api/conversations/${encodeURIComponent(id)}`);
  },

  renameConversation(id: string, title: string): Promise<Conversation> {
    return requestJson<Conversation>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },

  deleteConversation(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson<{ deleted: boolean; id: string }>(
      `/api/conversations/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
  },

  clearAllConversations(): Promise<{ cleared: boolean }> {
    return requestJson<{ cleared: boolean }>('/api/conversations', {
      method: 'DELETE',
    });
  },

  // --- Multimodal, Research, Decisions, Media, Audio & Worlds APIs ---
  analyzeDocument(payload: {
    fileName: string;
    mimeType: string;
    base64Data?: string;
    url?: string;
    prompt: string;
    outputMode?: 'summary' | 'qa' | 'structured';
  }): Promise<{ text: string; model: string }> {
    return requestJson('/api/docs/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  semanticSearch(payload: {
    queryText?: string;
    queryMedia?: { data: string; mimeType: string };
    extraCandidates?: {
      id: string;
      kind: 'upload';
      title: string;
      subtitle?: string;
      text: string;
    }[];
  }): Promise<{ matches: SemanticMatchResult[]; model: string }> {
    return requestJson('/api/search/semantic', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  evaluateDecision(payload: {
    inputText: string;
    inputMedia?: { data: string; mimeType: string; kind: 'image' | 'audio' | 'document' };
    questions: DecisionQuestionPayload[];
  }): Promise<{
    model: string;
    answers: Record<string, unknown>;
    usage?: unknown;
    promptFeedback?: unknown;
  }> {
    return requestJson('/api/decisions/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  startDeepResearch(payload: {
    input: string;
    collaborativePlanning?: boolean;
    visualization?: boolean;
    previousInteractionId?: string;
    toolScope?: 'all' | 'google_search' | 'url_context' | 'code_execution';
  }): Promise<DeepResearchSnapshot> {
    return requestJson('/api/research/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  pollDeepResearch(id: string, isPlan = false): Promise<DeepResearchSnapshot> {
    return requestJson(
      `/api/research/${encodeURIComponent(id)}?plan=${isPlan ? 'true' : 'false'}`,
    );
  },

  generateImage(payload: {
    prompt: string;
    model?: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1';
    aspectRatio?: string;
    imageSize?: '1K' | '2K' | '4K';
    useGoogleSearch?: boolean;
    useImageSearch?: boolean;
    referenceImage?: { data: string; mimeType: string };
  }): Promise<{ imageDataUrl: string; text: string; model: string }> {
    return requestJson('/api/media/image', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  generateMusic(payload: {
    prompt: string;
    model?: 'lyria-3-clip-preview' | 'lyria-3-pro-preview';
    referenceImage?: { data: string; mimeType: string };
  }): Promise<{ audioDataUrl: string; lyrics: string; model: string }> {
    return requestJson('/api/media/music', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  generateVideo(payload: {
    prompt: string;
    aspectRatio?: '16:9' | '9:16';
    duration?: string;
    resolution?: '360p' | '720p' | '1080p';
    referenceImage?: { data: string; mimeType: string };
  }): Promise<{ videoDataUrl: string; model: string }> {
    return requestJson('/api/media/video', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  transcribeAudio(payload: {
    base64Data: string;
    mimeType: string;
    prompt?: string;
  }): Promise<{ text: string; model: string }> {
    return requestJson('/api/audio/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  synthesizeSpeech(payload: {
    text: string;
    voiceName?: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
    style?: string;
    model?: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  }): Promise<{ audioDataUrl: string; model: string }> {
    return requestJson('/api/audio/tts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createWorldSession(): Promise<{ interactionId: string; authToken: string }> {
    return requestJson('/api/worlds/session', { method: 'POST' });
  },

  async streamAssistant(
    params: {
      conversationId?: string;
      message?: string;
      regenerate?: boolean;
      providerId?: string;
      model?: string;
      taskType?: RoutingTaskType;
      groundingMode?: GroundingMode;
      userLocation?: { latitude: number; longitude: number };
      signal: AbortSignal;
    },
    handlers: {
      onMeta: (meta: StreamMetaEvent) => void;
      onDelta: (text: string) => void;
      onGrounding?: (sources: GroundingSource[]) => void;
      onDone: (done: StreamDoneEvent) => void;
      onError: (err: StreamErrorEvent) => void;
    },
  ): Promise<void> {
    const res = await fetch('/api/assistant/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        conversationId: params.conversationId,
        message: params.message,
        regenerate: params.regenerate,
        providerId: params.providerId,
        model: params.model,
        taskType: params.taskType,
        groundingMode: params.groundingMode,
        userLocation: params.userLocation,
      }),
      signal: params.signal,
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        typeof errData?.error === 'string'
          ? errData.error
          : `Assistant request failed (${res.status})`,
      );
    }

    if (!res.body) {
      throw new Error('Streaming response body was unavailable.');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const processBlock = (block: string) => {
      const lines = block.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      const rawJson = dataLines.join('\n');
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJson);
      } catch {
        return;
      }

      if (eventName === 'meta') {
        handlers.onMeta(parsed as StreamMetaEvent);
      } else if (eventName === 'delta') {
        const delta = (parsed as { text?: string }).text ?? '';
        if (delta) handlers.onDelta(delta);
      } else if (eventName === 'grounding') {
        const sources = (parsed as { sources?: GroundingSource[] }).sources ?? [];
        if (sources.length > 0) handlers.onGrounding?.(sources);
      } else if (eventName === 'done') {
        handlers.onDone(parsed as StreamDoneEvent);
      } else if (eventName === 'error') {
        handlers.onError(parsed as StreamErrorEvent);
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex = buffer.indexOf('\n\n');
      while (sepIndex !== -1) {
        const block = buffer.slice(0, sepIndex).trim();
        buffer = buffer.slice(sepIndex + 2);
        if (block) {
          processBlock(block);
        }
        sepIndex = buffer.indexOf('\n\n');
      }
    }

    if (buffer.trim()) {
      processBlock(buffer.trim());
    }
  },
};
