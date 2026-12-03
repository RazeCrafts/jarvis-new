import type {
  Conversation,
  ConversationSummary,
  HealthInfo,
  IntentAnalysis,
  ProviderStatus,
  TaskRecord,
  TaskSummary,
  ToolInfo,
  UserSettings,
} from '../shared/types';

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

export interface GeminiCheckResult {
  ok: boolean;
  configured: boolean;
  model: string;
  latencyMs?: number;
  message: string;
  code?: string;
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

  checkGeminiConnection(): Promise<GeminiCheckResult> {
    return fetch('/api/health/gemini', { method: 'POST' }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      return data as GeminiCheckResult;
    });
  },

  getProviders(): Promise<{ providers: ProviderStatus[] }> {
    return requestJson<{ providers: ProviderStatus[] }>('/api/providers');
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

  async streamAssistant(
    params: {
      conversationId?: string;
      message?: string;
      regenerate?: boolean;
      signal: AbortSignal;
    },
    handlers: {
      onMeta: (meta: StreamMetaEvent) => void;
      onDelta: (text: string) => void;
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
