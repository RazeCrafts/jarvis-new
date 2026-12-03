import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';
import type { ChatMessage, ReasoningDepth, UserSettings } from '../../shared/types.ts';
import type {
  GenerateJsonParams,
  GenerateTextParams,
  ModelProvider,
  ProviderHealthResult,
  StreamCallbacks,
  StreamChatParams,
  StreamResult,
} from './ModelProvider.ts';

export const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';

function mapThinkingLevel(depth: ReasoningDepth): ThinkingLevel {
  switch (depth) {
    case 'low':
      return ThinkingLevel.LOW;
    case 'high':
      return ThinkingLevel.HIGH;
    case 'medium':
    default:
      return ThinkingLevel.MEDIUM;
  }
}

function buildSystemInstruction(settings: UserSettings): string {
  const assistantName = settings.assistantName.trim() || 'JARVIS';

  const styleGuide =
    settings.communicationStyle === 'concise'
      ? 'Keep responses concise, direct, and scannable while remaining accurate.'
      : settings.communicationStyle === 'detailed'
        ? 'Provide thorough, well-structured explanations with clear reasoning and examples when helpful.'
        : 'Use a balanced, clear, and well-structured communication style.';

  const parts = [
    `You are ${assistantName}, a capable, trustworthy personal AI operating assistant.`,
    styleGuide,
    'Currently you are running in Phase 2 (web assistant + task orchestrator runtime). You have access to server-side workspace inspection, note/report artifact creation, public HTTPS URL fetching, safe math/JSON evaluation, and structured planning/analysis tools. You do not yet have direct access to the user\'s local Windows filesystem, desktop applications, or external OAuth accounts (Gmail, Drive, Calendar).',
    'Never pretend or fabricate that you accessed local Windows files, executed OS system commands, or checked external OAuth accounts. If asked to perform an unavailable local or integration action, clearly explain the boundary and offer what can be done here.',
  ];

  const custom = settings.customInstructions.trim();
  if (custom) {
    parts.push(`User preferences and instructions:\n${custom}`);
  }

  return parts.join('\n\n');
}

function classifyGeminiError(error: unknown): {
  code:
    | 'MISSING_KEY'
    | 'API_KEY_INVALID'
    | 'PERMISSION_DENIED'
    | 'RESOURCE_EXHAUSTED'
    | 'NOT_FOUND'
    | 'SERVICE_UNAVAILABLE'
    | 'UNKNOWN';
  message: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const upper = raw.toUpperCase();

  if (
    upper.includes('API_KEY_INVALID') ||
    upper.includes('API KEY NOT VALID') ||
    upper.includes('400')
  ) {
    return {
      code: 'API_KEY_INVALID',
      message:
        'The configured Gemini API key was rejected. Please verify GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return {
      code: 'PERMISSION_DENIED',
      message:
        'Permission denied by the Gemini API. Please check your GEMINI_API_KEY permissions in Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota or rate limit exceeded. Please wait briefly or select a billing-enabled key in Settings > Secrets.',
    };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return {
      code: 'NOT_FOUND',
      message: `Model "${GEMINI_PRIMARY_MODEL}" was not found or is not enabled for this API key.`,
    };
  }
  if (
    upper.includes('UNAVAILABLE') ||
    upper.includes('503') ||
    upper.includes('HIGH DEMAND')
  ) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      message:
        'Gemini 4 Hydrogen is temporarily experiencing high demand. Please retry in a moment.',
    };
  }
  return {
    code: 'UNKNOWN',
    message: raw || 'Unexpected error communicating with Gemini API.',
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new Error('Aborted'));
      },
      { once: true },
    );
  });
}

export class GeminiProvider implements ModelProvider {
  readonly id = 'gemini';
  readonly name = 'Google Gemini';
  readonly defaultModel = GEMINI_PRIMARY_MODEL;

  private createClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      throw new Error('MISSING_GEMINI_API_KEY');
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  isConfigured(): boolean {
    return Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0,
    );
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        configured: false,
        model: this.defaultModel,
        code: 'MISSING_KEY',
        message:
          'GEMINI_API_KEY is not set on the server. Configure it in Settings > Secrets.',
      };
    }

    const start = Date.now();
    try {
      const ai = this.createClient();
      const response = await ai.models.generateContent({
        model: this.defaultModel,
        contents: 'Reply with a single word: Ready.',
        config: {
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });
      const latencyMs = Date.now() - start;
      const text = (response.text ?? '').trim();
      return {
        ok: true,
        configured: true,
        model: this.defaultModel,
        latencyMs,
        message: text
          ? `Connected to ${this.defaultModel} (${latencyMs} ms).`
          : `Connected to ${this.defaultModel}.`,
      };
    } catch (error) {
      const classified = classifyGeminiError(error);
      return {
        ok: false,
        configured: true,
        model: this.defaultModel,
        latencyMs: Date.now() - start,
        code: classified.code,
        message: classified.message,
      };
    }
  }

  async streamChat(
    params: StreamChatParams,
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    if (!this.isConfigured()) {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Add it in the Settings > Secrets panel to enable JARVIS responses.',
      );
    }

    const start = Date.now();
    const ai = this.createClient();

    const validHistory = params.messages.filter(
      (m: ChatMessage) => m.content.trim().length > 0 && m.status !== 'error',
    );

    const contents = validHistory.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

    const systemInstruction = buildSystemInstruction(params.settings);
    const thinkingLevel = mapThinkingLevel(params.settings.reasoningDepth);

    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (params.signal?.aborted) {
        return {
          text: '',
          model: this.defaultModel,
          latencyMs: Date.now() - start,
          aborted: true,
        };
      }

      try {
        const stream = await ai.models.generateContentStream({
          model: this.defaultModel,
          contents,
          config: {
            systemInstruction,
            thinkingConfig: {
              thinkingLevel,
            },
          },
        });

        let fullText = '';
        let aborted = false;

        for await (const chunk of stream) {
          if (params.signal?.aborted) {
            aborted = true;
            break;
          }
          const delta = chunk.text ?? '';
          if (delta.length > 0) {
            fullText += delta;
            callbacks.onDelta(delta);
          }
        }

        return {
          text: fullText,
          model: this.defaultModel,
          latencyMs: Date.now() - start,
          aborted,
        };
      } catch (error) {
        if (params.signal?.aborted) {
          return {
            text: '',
            model: this.defaultModel,
            latencyMs: Date.now() - start,
            aborted: true,
          };
        }
        lastError = error;
        const classified = classifyGeminiError(error);
        const isTransient = classified.code === 'SERVICE_UNAVAILABLE';
        if (isTransient && attempt < maxAttempts - 1) {
          await sleep(800 * (attempt + 1), params.signal).catch(() => {});
          continue;
        }
        throw new Error(classified.message);
      }
    }

    const classified = classifyGeminiError(lastError);
    throw new Error(classified.message);
  }

  async generateText(
    params: GenerateTextParams,
  ): Promise<{ text: string; model: string; latencyMs: number }> {
    if (!this.isConfigured()) {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to run JARVIS Brain tasks.',
      );
    }

    const start = Date.now();
    const ai = this.createClient();
    const thinkingLevel = mapThinkingLevel(params.reasoningDepth ?? 'medium');
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (params.signal?.aborted) {
        throw new Error('Task execution aborted');
      }
      try {
        const response = await ai.models.generateContent({
          model: this.defaultModel,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            thinkingConfig: { thinkingLevel },
          },
        });
        return {
          text: (response.text ?? '').trim(),
          model: this.defaultModel,
          latencyMs: Date.now() - start,
        };
      } catch (error) {
        if (params.signal?.aborted) {
          throw new Error('Task execution aborted');
        }
        lastError = error;
        const classified = classifyGeminiError(error);
        if (classified.code === 'SERVICE_UNAVAILABLE' && attempt < maxAttempts - 1) {
          await sleep(800 * (attempt + 1), params.signal).catch(() => {});
          continue;
        }
        throw new Error(classified.message);
      }
    }

    const classified = classifyGeminiError(lastError);
    throw new Error(classified.message);
  }

  async generateJson<T>(
    params: GenerateJsonParams,
  ): Promise<{ data: T; model: string; latencyMs: number }> {
    if (!this.isConfigured()) {
      throw new Error(
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to use JARVIS Brain planning.',
      );
    }

    const start = Date.now();
    const ai = this.createClient();
    const thinkingLevel = mapThinkingLevel(params.reasoningDepth ?? 'medium');
    const maxAttempts = 3;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (params.signal?.aborted) {
        throw new Error('Task execution aborted');
      }
      try {
        const response = await ai.models.generateContent({
          model: this.defaultModel,
          contents: params.prompt,
          config: {
            systemInstruction: params.systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema as unknown as Schema,
            thinkingConfig: { thinkingLevel },
          },
        });
        const raw = (response.text ?? '').trim();
        const parsed = JSON.parse(raw) as T;
        return {
          data: parsed,
          model: this.defaultModel,
          latencyMs: Date.now() - start,
        };
      } catch (error) {
        if (params.signal?.aborted) {
          throw new Error('Task execution aborted');
        }
        lastError = error;
        const classified = classifyGeminiError(error);
        if (classified.code === 'SERVICE_UNAVAILABLE' && attempt < maxAttempts - 1) {
          await sleep(800 * (attempt + 1), params.signal).catch(() => {});
          continue;
        }
        if (error instanceof SyntaxError) {
          throw new Error('Model returned malformed JSON for structured plan.');
        }
        throw new Error(classified.message);
      }
    }

    const classified = classifyGeminiError(lastError);
    throw new Error(classified.message);
  }
}
