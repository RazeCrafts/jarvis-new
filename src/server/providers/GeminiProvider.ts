import { GoogleGenAI, ThinkingLevel, type Schema } from '@google/genai';
import type {
  ChatMessage,
  GroundingSource,
  MemoryItem,
  ReasoningDepth,
  UserSettings,
} from '../../shared/types.ts';
import {
  formatMemoriesContext,
  type GenerateJsonParams,
  type GenerateTextParams,
  type ModelProvider,
  type ProviderHealthResult,
  type StreamCallbacks,
  type StreamChatParams,
  type StreamResult,
} from './ModelProvider.ts';

export const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';

export const GEMINI_CURATED_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3.1-flash-lite',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
];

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

export function buildAssistantSystemInstruction(
  settings: UserSettings,
  memories?: MemoryItem[],
): string {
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
    'You have access to server-side workspace tools, long-term user-approved memory, downloadable artifact creation, public HTTPS URL fetching, and structured task planning.',
    'You do not yet have direct access to a local Windows desktop unless a paired Windows Desktop Agent is connected, nor external OAuth accounts (Gmail, Drive, Calendar) until authorized. Never fabricate having performed unavailable local or external actions.',
  ];

  const memoryBlock = settings.memoryEnabled ? formatMemoriesContext(memories) : '';
  if (memoryBlock) {
    parts.push(memoryBlock);
  }

  const custom = settings.customInstructions.trim();
  if (custom) {
    parts.push(`User preferences and instructions:\n${custom}`);
  }

  return parts.join('\n\n');
}

function classifyGeminiError(
  error: unknown,
  modelName: string,
): {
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
        'The configured Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return {
      code: 'PERMISSION_DENIED',
      message:
        'Permission denied by the Gemini API. Please check GEMINI_API_KEY permissions in Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429') || upper.includes('QUOTA')) {
    return {
      code: 'RESOURCE_EXHAUSTED',
      message:
        'Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED).',
    };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return {
      code: 'NOT_FOUND',
      message: `Model "${modelName}" was not found or is not enabled for this API key.`,
    };
  }
  if (
    upper.includes('UNAVAILABLE') ||
    upper.includes('503') ||
    upper.includes('HIGH DEMAND')
  ) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      message: `${modelName} is temporarily experiencing high demand (503 UNAVAILABLE).`,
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

export interface GeminiProviderOptions {
  id?: string;
  name?: string;
  envKey?: string;
  defaultModel?: string;
  models?: string[];
  capabilities?: string[];
  speedTier?: 'fast' | 'balanced' | 'deep';
  isCustom?: boolean;
}

export class GeminiProvider implements ModelProvider {
  readonly id: string;
  readonly name: string;
  readonly defaultModel: string;
  readonly models: string[];
  readonly apiFormat = 'gemini' as const;
  readonly envKeyHint: string;
  readonly requiresApiKey = true;
  readonly speedTier: 'fast' | 'balanced' | 'deep';
  readonly isCustom?: boolean;
  readonly capabilities: string[];

  constructor(opts: GeminiProviderOptions = {}) {
    this.id = opts.id ?? 'gemini';
    this.name = opts.name ?? 'Google Gemini';
    this.envKeyHint = opts.envKey ?? 'GEMINI_API_KEY';
    this.defaultModel = opts.defaultModel ?? GEMINI_PRIMARY_MODEL;
    this.models = opts.models ?? GEMINI_CURATED_MODELS;
    this.speedTier = opts.speedTier ?? 'deep';
    this.isCustom = opts.isCustom;
    this.capabilities = opts.capabilities ?? [
      'reasoning',
      'coding',
      'planning',
      'writing',
      'fast',
    ];
  }

  private createClient(): GoogleGenAI {
    const apiKey = process.env[this.envKeyHint];
    if (!apiKey || !apiKey.trim()) {
      throw new Error(`MISSING_${this.envKeyHint}`);
    }
    return new GoogleGenAI({
      apiKey: apiKey.trim(),
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  isConfigured(): boolean {
    return Boolean(
      process.env[this.envKeyHint] && process.env[this.envKeyHint]!.trim().length > 0,
    );
  }

  async listModels(): Promise<string[]> {
    if (!this.isConfigured()) return this.models;
    try {
      const ai = this.createClient();
      const pager = await ai.models.list();
      const discovered: string[] = [];
      for await (const m of pager) {
        const rawName = (m as { name?: string }).name ?? '';
        const clean = rawName.replace(/^models\//, '').trim();
        if (clean && clean.includes('gemini')) {
          discovered.push(clean);
        }
        if (discovered.length >= 30) break;
      }
      return Array.from(new Set([this.defaultModel, ...this.models, ...discovered]));
    } catch {
      return this.models;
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
      const ai = this.createClient();
      const response = await ai.models.generateContent({
        model: targetModel,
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
        providerId: this.id,
        model: targetModel,
        latencyMs,
        message: text
          ? `Connected to ${targetModel} (${latencyMs} ms).`
          : `Connected to ${targetModel}.`,
      };
    } catch (error) {
      const classified = classifyGeminiError(error, targetModel);
      return {
        ok: false,
        configured: true,
        providerId: this.id,
        model: targetModel,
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
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(
        `${this.envKeyHint} is not configured on the server. Add it in Settings > Secrets to enable responses.`,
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

    const systemInstruction = buildAssistantSystemInstruction(
      params.settings,
      params.memories,
    );
    const thinkingLevel = mapThinkingLevel(params.settings.reasoningDepth);

    const maxAttempts = 2;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (params.signal?.aborted) {
        return {
          text: '',
          model: targetModel,
          providerId: this.id,
          latencyMs: Date.now() - start,
          aborted: true,
        };
      }

      try {
        const config: Record<string, unknown> = {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel,
          },
        };

        if (params.groundingMode === 'google_search') {
          config.tools = [{ googleSearch: {} }];
        } else if (params.groundingMode === 'google_maps') {
          config.tools = [{ googleMaps: {} }];
          if (params.userLocation) {
            config.toolConfig = {
              retrievalConfig: {
                latLng: {
                  latitude: params.userLocation.latitude,
                  longitude: params.userLocation.longitude,
                },
              },
            };
          }
        }

        const stream = await ai.models.generateContentStream({
          model: targetModel,
          contents,
          config: config as never,
        });

        let fullText = '';
        let aborted = false;
        const sourceMap = new Map<string, GroundingSource>();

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

          const rawChunks = chunk.candidates?.[0]?.groundingMetadata?.groundingChunks as
            | Array<{
                web?: { uri?: string; title?: string };
                maps?: {
                  uri?: string;
                  title?: string;
                  placeAnswerSources?: {
                    reviewSnippets?: Array<{
                      googleMapsUri?: string;
                      title?: string;
                      authorAttribution?: { displayName?: string };
                    }>;
                  };
                };
              }>
            | undefined;

          if (rawChunks && rawChunks.length > 0) {
            for (const gc of rawChunks) {
              if (gc.web?.uri) {
                sourceMap.set(`web:${gc.web.uri}`, {
                  kind: 'web',
                  title: gc.web.title || gc.web.uri,
                  uri: gc.web.uri,
                });
              }
              if (gc.maps?.uri) {
                sourceMap.set(`maps:${gc.maps.uri}`, {
                  kind: 'maps',
                  title: gc.maps.title || 'Google Maps Place',
                  uri: gc.maps.uri,
                });
              }
              for (const rev of gc.maps?.placeAnswerSources?.reviewSnippets ?? []) {
                if (rev.googleMapsUri) {
                  sourceMap.set(`rev:${rev.googleMapsUri}`, {
                    kind: 'review',
                    title: rev.title || gc.maps?.title || 'Google Maps Review',
                    uri: rev.googleMapsUri,
                    snippet: rev.authorAttribution?.displayName
                      ? `Review by ${rev.authorAttribution.displayName}`
                      : undefined,
                  });
                }
              }
            }
          }
        }

        const groundingSources = Array.from(sourceMap.values());
        if (groundingSources.length > 0) {
          callbacks.onGrounding?.(groundingSources);
        }

        return {
          text: fullText,
          model: targetModel,
          providerId: this.id,
          latencyMs: Date.now() - start,
          aborted,
          groundingSources: groundingSources.length > 0 ? groundingSources : undefined,
        };
      } catch (error) {
        if (params.signal?.aborted) {
          return {
            text: '',
            model: targetModel,
            providerId: this.id,
            latencyMs: Date.now() - start,
            aborted: true,
          };
        }
        lastError = error;
        const classified = classifyGeminiError(error, targetModel);
        if (classified.code === 'SERVICE_UNAVAILABLE' && attempt < maxAttempts - 1) {
          await sleep(600, params.signal).catch(() => {});
          continue;
        }
        throw new Error(classified.message);
      }
    }

    const classified = classifyGeminiError(lastError, targetModel);
    throw new Error(classified.message);
  }

  async generateText(
    params: GenerateTextParams,
  ): Promise<{ text: string; model: string; providerId: string; latencyMs: number }> {
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(
        `${this.envKeyHint} is not configured on the server. Add it in Settings > Secrets.`,
      );
    }

    const start = Date.now();
    const ai = this.createClient();
    const thinkingLevel = mapThinkingLevel(params.reasoningDepth ?? 'medium');

    try {
      const response = await ai.models.generateContent({
        model: targetModel,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel },
        },
      });
      return {
        text: (response.text ?? '').trim(),
        model: targetModel,
        providerId: this.id,
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      if (params.signal?.aborted) {
        throw new Error('Task execution aborted');
      }
      throw new Error(classifyGeminiError(error, targetModel).message);
    }
  }

  async generateJson<T>(
    params: GenerateJsonParams,
  ): Promise<{ data: T; model: string; providerId: string; latencyMs: number }> {
    const targetModel = params.model?.trim() || this.defaultModel;
    if (!this.isConfigured()) {
      throw new Error(
        `${this.envKeyHint} is not configured on the server. Add it in Settings > Secrets.`,
      );
    }

    const start = Date.now();
    const ai = this.createClient();
    const thinkingLevel = mapThinkingLevel(params.reasoningDepth ?? 'medium');

    try {
      const response = await ai.models.generateContent({
        model: targetModel,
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
        model: targetModel,
        providerId: this.id,
        latencyMs: Date.now() - start,
      };
    } catch (error) {
      if (params.signal?.aborted) {
        throw new Error('Task execution aborted');
      }
      if (error instanceof SyntaxError) {
        throw new Error('Model returned malformed JSON for structured plan.');
      }
      throw new Error(classifyGeminiError(error, targetModel).message);
    }
  }
}
