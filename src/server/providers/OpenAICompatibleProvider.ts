import { buildAssistantSystemInstruction } from './GeminiProvider.ts';
import type {
  GenerateJsonParams,
  GenerateTextParams,
  ModelProvider,
  ProviderHealthResult,
  StreamCallbacks,
  StreamChatParams,
  StreamResult,
} from './ModelProvider.ts';

export interface OpenAICompatibleConfig {
  id: string;
  name: string;
  envKey: string;
  baseUrlEnv?: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: string[];
  requireApiKey: boolean;
  speedTier: 'fast' | 'balanced' | 'deep';
  capabilities: string[];
  isCustom?: boolean;
  extraHeaders?: Record<string, string>;
}

export class OpenAICompatibleProvider implements ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly defaultModel: string;
  readonly models: string[];
  readonly apiFormat = 'openai' as const;
  readonly envKeyHint: string;
  readonly requiresApiKey: boolean;
  readonly speedTier: 'fast' | 'balanced' | 'deep';
  readonly isCustom?: boolean;
  readonly capabilities: string[];

  constructor(private readonly cfg: OpenAICompatibleConfig) {
    this.id = cfg.id;
    this.name = cfg.name;
    this.defaultModel = cfg.defaultModel;
    this.models = cfg.models;
    this.envKeyHint = cfg.requireApiKey ? cfg.envKey : cfg.baseUrlEnv || cfg.envKey;
    this.requiresApiKey = cfg.requireApiKey;
    this.speedTier = cfg.speedTier;
    this.isCustom = cfg.isCustom;
    this.capabilities = cfg.capabilities;
  }

  private getBaseUrl(): string {
    const custom = this.cfg.baseUrlEnv ? process.env[this.cfg.baseUrlEnv]?.trim() : '';
    return (custom || this.cfg.defaultBaseUrl).replace(/\/+$/, '');
  }

  private getApiKey(): string {
    return this.cfg.envKey ? (process.env[this.cfg.envKey] ?? '').trim() : '';
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(this.cfg.extraHeaders ?? {}),
    };
    const key = this.getApiKey();
    if (key) headers.Authorization = `Bearer ${key}`;
    return headers;
  }

  isConfigured(): boolean {
    if (this.cfg.requireApiKey) {
      return this.getApiKey().length > 0;
    }
    if (this.cfg.isCustom) {
      return Boolean(this.cfg.defaultBaseUrl);
    }
    return Boolean(this.cfg.baseUrlEnv && process.env[this.cfg.baseUrlEnv]?.trim());
  }

  async listModels(): Promise<string[]> {
    if (!this.isConfigured()) return this.models;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${this.getBaseUrl()}/models`, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: controller.signal,
      });
      if (!res.ok) return this.models;
      const body = (await res.json()) as { data?: { id?: string }[]; models?: { name?: string }[] };
      const ids = [
        ...(Array.isArray(body.data) ? body.data.map((m) => m.id ?? '') : []),
        ...(Array.isArray(body.models) ? body.models.map((m) => m.name ?? '') : []),
      ]
        .map((id) => id.trim())
        .filter(Boolean);
      if (ids.length === 0) return this.models;
      return Array.from(new Set([this.defaultModel, ...this.models, ...ids])).slice(0, 120);
    } catch {
      return this.models;
    } finally {
      clearTimeout(timer);
    }
  }

  async healthCheck(model?: string): Promise<ProviderHealthResult> {
    const targetModel = model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      return {
        ok: false,
        configured: false,
        providerId: this.id,
        model: targetModel,
        code: 'MISSING_KEY',
        message: `${this.envKeyHint} is not set on the server. Configure it in Settings > Secrets.`,
      };
    }

    const start = Date.now();
    try {
      const res = await fetch(`${this.getBaseUrl()}/chat/completions`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: JSON.stringify({
          model: targetModel,
          messages: [{ role: 'user', content: 'Reply with Ready.' }],
          max_tokens: 16,
        }),
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        return {
          ok: false,
          configured: true,
          providerId: this.id,
          model: targetModel,
          latencyMs,
          code:
            res.status === 429
              ? 'RESOURCE_EXHAUSTED'
              : res.status === 401 || res.status === 403
                ? 'API_KEY_INVALID'
                : 'UNKNOWN',
          message: `${this.name} returned HTTP ${res.status}: ${errText.slice(0, 160)}`,
        };
      }
      return {
        ok: true,
        configured: true,
        providerId: this.id,
        model: targetModel,
        latencyMs,
        message: `Connected to ${targetModel} (${latencyMs} ms).`,
      };
    } catch (error) {
      return {
        ok: false,
        configured: true,
        providerId: this.id,
        model: targetModel,
        latencyMs: Date.now() - start,
        code: 'SERVICE_UNAVAILABLE',
        message: error instanceof Error ? error.message : `Failed to reach ${this.name}.`,
      };
    }
  }

  async streamChat(
    params: StreamChatParams,
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(
        `${this.envKeyHint} is not configured on the server. Add it in Settings > Secrets.`,
      );
    }

    const start = Date.now();
    const systemInstruction = buildAssistantSystemInstruction(
      params.settings,
      params.memories,
    );
    const messages = [
      { role: 'system', content: systemInstruction },
      ...params.messages
        .filter((m) => m.content.trim().length > 0 && m.status !== 'error')
        .map((m) => ({ role: m.role, content: m.content })),
    ];

    const res = await fetch(`${this.getBaseUrl()}/chat/completions`, {
      method: 'POST',
      headers: this.buildHeaders(),
      signal: params.signal,
      body: JSON.stringify({
        model: targetModel,
        messages,
        stream: true,
      }),
    });

    if (!res.ok || !res.body) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`${this.name} API error (${res.status}): ${errBody.slice(0, 200)}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let aborted = false;

    while (true) {
      if (params.signal?.aborted) {
        aborted = true;
        break;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = parsed.choices?.[0]?.delta?.content ?? '';
          if (delta) {
            fullText += delta;
            callbacks.onDelta(delta);
          }
        } catch {
          // Ignore partial SSE JSON chunks
        }
      }
    }

    return {
      text: fullText,
      model: targetModel,
      providerId: this.id,
      latencyMs: Date.now() - start,
      aborted,
    };
  }

  async generateText(
    params: GenerateTextParams,
  ): Promise<{ text: string; model: string; providerId: string; latencyMs: number }> {
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(`${this.envKeyHint} is not configured on the server.`);
    }

    const start = Date.now();
    const messages = [
      ...(params.systemInstruction
        ? [{ role: 'system', content: params.systemInstruction }]
        : []),
      { role: 'user', content: params.prompt },
    ];

    const res = await fetch(`${this.getBaseUrl()}/chat/completions`, {
      method: 'POST',
      headers: this.buildHeaders(),
      signal: params.signal,
      body: JSON.stringify({
        model: targetModel,
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`${this.name} error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return {
      text: (data.choices?.[0]?.message?.content ?? '').trim(),
      model: targetModel,
      providerId: this.id,
      latencyMs: Date.now() - start,
    };
  }

  async generateJson<T>(
    params: GenerateJsonParams,
  ): Promise<{ data: T; model: string; providerId: string; latencyMs: number }> {
    const start = Date.now();
    const res = await this.generateText({
      ...params,
      prompt: `${params.prompt}\n\nReturn ONLY valid JSON matching the requested fields, with no markdown fences.`,
    });
    const cleaned = res.text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return {
      data: JSON.parse(cleaned) as T,
      model: res.model,
      providerId: this.id,
      latencyMs: Date.now() - start,
    };
  }
}
