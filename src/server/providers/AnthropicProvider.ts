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

export interface AnthropicProviderOptions {
  id?: string;
  name?: string;
  baseUrl?: string;
  envKey?: string;
  defaultModel?: string;
  models?: string[];
  speedTier?: 'fast' | 'balanced' | 'deep';
  capabilities?: string[];
  isCustom?: boolean;
}

export class AnthropicProvider implements ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly defaultModel: string;
  readonly models: string[];
  readonly apiFormat = 'anthropic' as const;
  readonly envKeyHint: string;
  readonly requiresApiKey = true;
  readonly speedTier: 'fast' | 'balanced' | 'deep';
  readonly isCustom?: boolean;
  readonly capabilities: string[];
  private readonly baseUrl: string;

  constructor(opts: AnthropicProviderOptions = {}) {
    this.id = opts.id ?? 'anthropic';
    this.name = opts.name ?? 'Anthropic Claude';
    this.baseUrl = (opts.baseUrl ?? 'https://api.anthropic.com').replace(/\/+$/, '');
    this.envKeyHint = opts.envKey ?? 'ANTHROPIC_API_KEY';
    this.defaultModel = opts.defaultModel ?? 'claude-sonnet-4-20250514';
    this.models = opts.models ?? [
      'claude-sonnet-4-20250514',
      'claude-opus-4-20250514',
      'claude-3-5-haiku-20241022',
    ];
    this.speedTier = opts.speedTier ?? 'deep';
    this.isCustom = opts.isCustom;
    this.capabilities = opts.capabilities ?? ['reasoning', 'coding', 'writing'];
  }

  private getApiKey(): string {
    return (process.env[this.envKeyHint] ?? '').trim();
  }

  isConfigured(): boolean {
    return this.getApiKey().length > 0;
  }

  async listModels(): Promise<string[]> {
    if (!this.isConfigured()) return this.models;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(`${this.baseUrl}/v1/models`, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'x-api-key': this.getApiKey(),
          'anthropic-version': '2023-06-01',
        },
      });
      if (!res.ok) return this.models;
      const body = (await res.json()) as { data?: { id?: string }[] };
      const ids = (body.data ?? []).map((m) => m.id ?? '').filter(Boolean);
      return ids.length > 0
        ? Array.from(new Set([this.defaultModel, ...this.models, ...ids]))
        : this.models;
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
      const res = await fetch(`${this.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.getApiKey(),
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: targetModel,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply with Ready.' }],
        }),
      });
      const latencyMs = Date.now() - start;
      if (!res.ok) {
        const err = await res.text().catch(() => '');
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
          message: `${this.name} returned HTTP ${res.status}: ${err.slice(0, 160)}`,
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
        message: error instanceof Error ? error.message : 'Failed to reach Anthropic API.',
      };
    }
  }

  async streamChat(
    params: StreamChatParams,
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(`${this.envKeyHint} is not configured on the server.`);
    }

    const start = Date.now();
    const system = buildAssistantSystemInstruction(params.settings, params.memories);
    const messages = params.messages
      .filter((m) => m.content.trim().length > 0 && m.status !== 'error')
      .map((m) => ({ role: m.role, content: m.content }));

    const res = await fetch(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.getApiKey(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: targetModel,
        max_tokens: 4096,
        system,
        messages,
        stream: true,
      }),
    });

    if (!res.ok || !res.body) {
      const err = await res.text().catch(() => '');
      throw new Error(`${this.name} API error (${res.status}): ${err.slice(0, 200)}`);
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
        try {
          const parsed = JSON.parse(line.slice(5).trim()) as {
            type?: string;
            delta?: { type?: string; text?: string };
          };
          if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            fullText += parsed.delta.text;
            callbacks.onDelta(parsed.delta.text);
          }
        } catch {
          // Ignore non-JSON lines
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
    const res = await fetch(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      signal: params.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.getApiKey(),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: targetModel,
        max_tokens: 4096,
        system: params.systemInstruction,
        messages: [{ role: 'user', content: params.prompt }],
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`${this.name} error (${res.status}): ${err.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      content?: { type?: string; text?: string }[];
    };
    const text = (data.content ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('');

    return {
      text: text.trim(),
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
      prompt: `${params.prompt}\n\nReturn ONLY valid JSON matching the requested schema, with no markdown fences.`,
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
