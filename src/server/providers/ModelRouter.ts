import crypto from 'node:crypto';
import type {
  CustomProviderConfig,
  ProviderStatus,
  RouteDecision,
  RoutingTaskType,
  UsageRecord,
  UserSettings,
} from '../../shared/types.ts';
import type { StorageAdapter } from '../storage/StorageAdapter.ts';
import { AnthropicProvider } from './AnthropicProvider.ts';
import { GeminiProvider } from './GeminiProvider.ts';
import type {
  GenerateJsonParams,
  GenerateTextParams,
  ModelProvider,
  ProviderHealthResult,
  StreamCallbacks,
  StreamChatParams,
  StreamResult,
} from './ModelProvider.ts';
import { OpenAICompatibleProvider } from './OpenAICompatibleProvider.ts';

interface CooldownInfo {
  until: number;
  reason: string;
}

function isQuotaOrFailoverError(error: unknown): {
  shouldFailover: boolean;
  isQuota: boolean;
  reason: string;
} {
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  const isQuota =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate_limit') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit balance');
  const isTransientOrOutage =
    isQuota ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('timeout');
  return {
    shouldFailover: isTransientOrOutage,
    isQuota,
    reason: isQuota ? 'Quota or rate limit reached' : msg.slice(0, 120),
  };
}

export function classifyPromptTaskType(text: string): RoutingTaskType {
  const clean = text.trim().toLowerCase();
  if (!clean) return 'fast_chat';

  if (
    /\b(code|typescript|javascript|python|rust|sql|react|bug|debug|stacktrace|refactor|regex|function|endpoint|api|dockerfile|bash|script|compile|error)\b/.test(
      clean,
    ) ||
    clean.includes('```')
  ) {
    return 'coding';
  }

  if (
    clean.length > 340 ||
    /\b(analyze|compare|trade-off|tradeoff|architect|architecture|deep dive|research|strategy|evaluate|verify|audit|pros and cons|step-by-step|plan)\b/.test(
      clean,
    )
  ) {
    return 'complex_reasoning';
  }

  if (
    /\b(write|draft|essay|article|blog|email|letter|report|summary|summarize|briefing|proposal|copywriting)\b/.test(
      clean,
    )
  ) {
    return 'creative_writing';
  }

  return 'fast_chat';
}

const TASK_TYPE_REASONS: Record<RoutingTaskType, string> = {
  fast_chat: 'Low-latency conversational request suited for fast inference.',
  complex_reasoning: 'Multi-factor analysis or long prompt suited for deep reasoning.',
  coding: 'Technical or code-focused request suited for coding-strong models.',
  creative_writing: 'Drafting or long-form writing request suited for expressive models.',
  planning_verification: 'Structured task planning or verification step.',
};

export class ModelRouter implements ModelProvider {
  readonly id = 'auto';
  readonly name = 'JARVIS Intelligent Router';
  readonly models: string[] = [];
  readonly apiFormat = 'openai' as const;
  readonly envKeyHint = 'GEMINI_API_KEY';
  readonly requiresApiKey = false;
  readonly speedTier = 'balanced' as const;
  readonly capabilities = ['Task-Aware Routing', 'Automatic Quota Failover', 'Usage Analytics'];

  private readonly builtinProviders: ModelProvider[];
  private readonly providers = new Map<string, ModelProvider>();
  private readonly cooldowns = new Map<string, CooldownInfo>();

  constructor(private readonly storage: StorageAdapter) {
    this.builtinProviders = [
      new GeminiProvider(),
      new OpenAICompatibleProvider({
        id: 'groq',
        name: 'Groq',
        envKey: 'GROQ_API_KEY',
        defaultBaseUrl: 'https://api.groq.com/openai/v1',
        defaultModel: 'llama-3.3-70b-versatile',
        models: [
          'llama-3.3-70b-versatile',
          'llama-3.1-8b-instant',
          'deepseek-r1-distill-llama-70b',
          'qwen-qwq-32b',
        ],
        requireApiKey: true,
        speedTier: 'fast',
        capabilities: ['fast', 'live', 'coding'],
      }),
      new OpenAICompatibleProvider({
        id: 'deepseek',
        name: 'DeepSeek',
        envKey: 'DEEPSEEK_API_KEY',
        defaultBaseUrl: 'https://api.deepseek.com/v1',
        defaultModel: 'deepseek-chat',
        models: ['deepseek-chat', 'deepseek-reasoner'],
        requireApiKey: true,
        speedTier: 'deep',
        capabilities: ['reasoning', 'coding', 'planning'],
      }),
      new OpenAICompatibleProvider({
        id: 'openai',
        name: 'OpenAI',
        envKey: 'OPENAI_API_KEY',
        defaultBaseUrl: 'https://api.openai.com/v1',
        defaultModel: 'gpt-4.1',
        models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'o3', 'o4-mini'],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['reasoning', 'coding', 'writing', 'planning'],
      }),
      new AnthropicProvider(),
      new OpenAICompatibleProvider({
        id: 'openrouter',
        name: 'OpenRouter (Universal)',
        envKey: 'OPENROUTER_API_KEY',
        defaultBaseUrl: 'https://openrouter.ai/api/v1',
        defaultModel: 'openai/gpt-4.1',
        models: [
          'openai/gpt-4.1',
          'anthropic/claude-sonnet-4',
          'deepseek/deepseek-r1',
          'google/gemini-2.5-pro',
          'meta-llama/llama-3.3-70b-instruct',
        ],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['reasoning', 'coding', 'fast', 'writing'],
        extraHeaders: { 'X-Title': 'JARVIS Personal Assistant' },
      }),
      new OpenAICompatibleProvider({
        id: 'xai',
        name: 'xAI Grok',
        envKey: 'XAI_API_KEY',
        defaultBaseUrl: 'https://api.x.ai/v1',
        defaultModel: 'grok-3',
        models: ['grok-3', 'grok-3-mini', 'grok-3-fast'],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['reasoning', 'fast', 'coding'],
      }),
      new OpenAICompatibleProvider({
        id: 'mistral',
        name: 'Mistral AI',
        envKey: 'MISTRAL_API_KEY',
        defaultBaseUrl: 'https://api.mistral.ai/v1',
        defaultModel: 'mistral-large-latest',
        models: ['mistral-large-latest', 'codestral-latest', 'mistral-small-latest'],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['coding', 'writing', 'fast'],
      }),
      new OpenAICompatibleProvider({
        id: 'together',
        name: 'Together AI',
        envKey: 'TOGETHER_API_KEY',
        defaultBaseUrl: 'https://api.together.xyz/v1',
        defaultModel: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
        models: [
          'meta-llama/Llama-3.3-70B-Instruct-Turbo',
          'deepseek-ai/DeepSeek-R1',
          'Qwen/Qwen2.5-Coder-32B-Instruct',
        ],
        requireApiKey: true,
        speedTier: 'fast',
        capabilities: ['fast', 'coding', 'reasoning'],
      }),
      new OpenAICompatibleProvider({
        id: 'fireworks',
        name: 'Fireworks AI',
        envKey: 'FIREWORKS_API_KEY',
        defaultBaseUrl: 'https://api.fireworks.ai/inference/v1',
        defaultModel: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
        models: [
          'accounts/fireworks/models/llama-v3p3-70b-instruct',
          'accounts/fireworks/models/deepseek-r1',
        ],
        requireApiKey: true,
        speedTier: 'fast',
        capabilities: ['fast', 'reasoning'],
      }),
      new OpenAICompatibleProvider({
        id: 'cerebras',
        name: 'Cerebras',
        envKey: 'CEREBRAS_API_KEY',
        defaultBaseUrl: 'https://api.cerebras.ai/v1',
        defaultModel: 'llama-3.3-70b',
        models: ['llama-3.3-70b', 'qwen-3-32b'],
        requireApiKey: true,
        speedTier: 'fast',
        capabilities: ['fast', 'live'],
      }),
      new OpenAICompatibleProvider({
        id: 'perplexity',
        name: 'Perplexity',
        envKey: 'PERPLEXITY_API_KEY',
        defaultBaseUrl: 'https://api.perplexity.ai',
        defaultModel: 'sonar-pro',
        models: ['sonar-pro', 'sonar-reasoning-pro', 'sonar'],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['search', 'reasoning', 'writing'],
      }),
      new OpenAICompatibleProvider({
        id: 'cohere',
        name: 'Cohere',
        envKey: 'COHERE_API_KEY',
        defaultBaseUrl: 'https://api.cohere.ai/compatibility/v1',
        defaultModel: 'command-a-03-2025',
        models: ['command-a-03-2025', 'command-r-plus-08-2024'],
        requireApiKey: true,
        speedTier: 'balanced',
        capabilities: ['writing', 'reasoning'],
      }),
      new OpenAICompatibleProvider({
        id: 'ollama',
        name: 'Ollama (Local)',
        envKey: '',
        baseUrlEnv: 'OLLAMA_BASE_URL',
        defaultBaseUrl: 'http://127.0.0.1:11434/v1',
        defaultModel: 'llama3.2',
        models: ['llama3.2', 'qwen2.5-coder', 'deepseek-r1', 'mistral'],
        requireApiKey: false,
        speedTier: 'fast',
        capabilities: ['fast', 'coding', 'local'],
      }),
      new OpenAICompatibleProvider({
        id: 'lmstudio',
        name: 'Local OpenAI Endpoint',
        envKey: 'LOCAL_LLM_API_KEY',
        baseUrlEnv: 'LOCAL_LLM_BASE_URL',
        defaultBaseUrl: 'http://127.0.0.1:1234/v1',
        defaultModel: process.env.LOCAL_LLM_MODEL?.trim() || 'local-model',
        models: [process.env.LOCAL_LLM_MODEL?.trim() || 'local-model'],
        requireApiKey: false,
        speedTier: 'fast',
        capabilities: ['local', 'fast', 'general'],
      }),
    ];

    for (const p of this.builtinProviders) {
      this.providers.set(p.id, p);
    }
  }

  async syncCustomProviders(): Promise<void> {
    const customs = await this.storage.listCustomProviders().catch(() => []);
    for (const key of Array.from(this.providers.keys())) {
      if (this.providers.get(key)?.isCustom) {
        this.providers.delete(key);
      }
    }
    for (const c of customs) {
      this.mountCustomProvider(c);
    }
  }

  private mountCustomProvider(c: CustomProviderConfig): void {
    let adapter: ModelProvider;
    if (c.apiFormat === 'anthropic') {
      adapter = new AnthropicProvider({
        id: c.id,
        name: c.name,
        baseUrl: c.baseUrl,
        envKey: c.apiKeyEnvVar,
        defaultModel: c.defaultModel,
        models: c.models,
        speedTier: c.speedTier,
        capabilities: c.capabilities,
        isCustom: true,
      });
    } else if (c.apiFormat === 'gemini') {
      adapter = new GeminiProvider({
        id: c.id,
        name: c.name,
        envKey: c.apiKeyEnvVar || 'GEMINI_API_KEY',
        defaultModel: c.defaultModel,
        models: c.models,
        speedTier: c.speedTier,
        capabilities: c.capabilities,
        isCustom: true,
      });
    } else {
      adapter = new OpenAICompatibleProvider({
        id: c.id,
        name: c.name,
        envKey: c.apiKeyEnvVar,
        defaultBaseUrl: c.baseUrl,
        defaultModel: c.defaultModel,
        models: c.models,
        requireApiKey: c.requiresApiKey,
        speedTier: c.speedTier,
        capabilities: c.capabilities,
        isCustom: true,
      });
    }
    this.providers.set(c.id, adapter);
  }

  get defaultModel(): string {
    return this.selectProvider('auto').defaultModel;
  }

  isConfigured(): boolean {
    return Array.from(this.providers.values()).some((p) => p.isConfigured());
  }

  getConfiguredProviderIds(): string[] {
    return Array.from(this.providers.values())
      .filter((p) => p.isConfigured())
      .map((p) => p.id);
  }

  private isInCooldown(providerId: string): CooldownInfo | null {
    const info = this.cooldowns.get(providerId);
    if (!info) return null;
    if (Date.now() >= info.until) {
      this.cooldowns.delete(providerId);
      return null;
    }
    return info;
  }

  private setCooldown(providerId: string, ms: number, reason: string): void {
    this.cooldowns.set(providerId, {
      until: Date.now() + ms,
      reason,
    });
  }

  selectProvider(requestedId?: string): ModelProvider {
    if (requestedId && requestedId !== 'auto' && requestedId !== 'best_match') {
      const explicit = this.providers.get(requestedId);
      if (!explicit) {
        throw new Error(`Unknown model provider "${requestedId}".`);
      }
      if (!explicit.isConfigured()) {
        throw new Error(
          `${explicit.name} is not configured on the server. Add ${explicit.envKeyHint} in Settings > Secrets.`,
        );
      }
      return explicit;
    }

    for (const p of this.providers.values()) {
      if (p.isConfigured() && !this.isInCooldown(p.id)) {
        return p;
      }
    }
    for (const p of this.providers.values()) {
      if (p.isConfigured()) return p;
    }
    return this.providers.get('gemini')!;
  }

  private scoreProviderForTask(
    provider: ModelProvider,
    taskType: RoutingTaskType,
    usageHistory: UsageRecord[],
  ): number {
    let score = 0;
    const caps = new Set(provider.capabilities.map((c) => c.toLowerCase()));

    if (taskType === 'fast_chat') {
      if (provider.speedTier === 'fast') score += 40;
      if (caps.has('fast') || caps.has('live')) score += 25;
    } else if (taskType === 'complex_reasoning' || taskType === 'planning_verification') {
      if (provider.speedTier === 'deep') score += 35;
      if (caps.has('reasoning')) score += 25;
      if (caps.has('planning')) score += 20;
    } else if (taskType === 'coding') {
      if (caps.has('coding')) score += 45;
      if (provider.speedTier !== 'fast') score += 10;
    } else if (taskType === 'creative_writing') {
      if (caps.has('writing')) score += 40;
      if (caps.has('reasoning')) score += 15;
    }

    // Factor in real observed telemetry
    const recent = usageHistory.filter((u) => u.providerId === provider.id).slice(0, 10);
    if (recent.length > 0) {
      const avgLatency =
        recent.reduce((sum, u) => sum + u.latencyMs, 0) / recent.length;
      if (taskType === 'fast_chat' && avgLatency < 1800) {
        score += 15;
      }
      const errRate =
        recent.filter((u) => u.status === 'error').length / recent.length;
      score -= Math.round(errRate * 40);
    }

    if (this.isInCooldown(provider.id)) {
      score -= 1000;
    }

    return score;
  }

  async decideRoute(params: {
    prompt: string;
    settings: UserSettings;
    taskType?: RoutingTaskType;
    explicitProviderId?: string;
    explicitModel?: string;
  }): Promise<RouteDecision> {
    await this.syncCustomProviders();
    const taskType = params.taskType ?? classifyPromptTaskType(params.prompt);
    const configured = Array.from(this.providers.values()).filter((p) => p.isConfigured());
    const usageHistory = await this.storage.listUsage(80).catch(() => []);

    const scored = [...configured].sort(
      (a, b) =>
        this.scoreProviderForTask(b, taskType, usageHistory) -
        this.scoreProviderForTask(a, taskType, usageHistory),
    );

    let chosen: ModelProvider | undefined;
    let chosenModel = '';
    let reason = TASK_TYPE_REASONS[taskType];

    // 1. Explicit per-request override
    if (
      params.explicitProviderId &&
      params.explicitProviderId !== 'auto' &&
      params.explicitProviderId !== 'best_match'
    ) {
      chosen = this.selectProvider(params.explicitProviderId);
      chosenModel =
        params.explicitModel && params.explicitModel !== 'auto'
          ? params.explicitModel
          : chosen.defaultModel;
      reason = `Pinned explicitly to ${chosen.name} (${chosenModel}).`;
    } else if (
      params.settings.routingMode === 'manual' &&
      params.settings.preferredProvider !== 'auto'
    ) {
      // 2. Manual default in settings
      chosen = this.selectProvider(params.settings.preferredProvider);
      chosenModel =
        params.settings.preferredModel && params.settings.preferredModel !== 'auto'
          ? params.settings.preferredModel
          : chosen.defaultModel;
      reason = `Manual routing default: ${chosen.name} (${chosenModel}).`;
    } else {
      // 3. Task-type routing rule
      const rule = params.settings.routingRules.find((r) => r.taskType === taskType);
      if (rule && rule.providerId !== 'best_match' && rule.providerId !== 'auto') {
        const candidate = this.providers.get(rule.providerId);
        if (candidate?.isConfigured() && !this.isInCooldown(candidate.id)) {
          chosen = candidate;
          chosenModel =
            rule.model && rule.model !== 'auto' ? rule.model : candidate.defaultModel;
          reason = `Matched your "${rule.label}" routing rule.`;
        }
      }
      if (!chosen) {
        chosen = scored[0] ?? this.providers.get('gemini')!;
        chosenModel = chosen.defaultModel;
        reason = `${TASK_TYPE_REASONS[taskType]} Selected highest-scoring available provider (${chosen.name}).`;
      }
    }

    const candidates = [
      {
        providerId: chosen.id,
        providerName: chosen.name,
        model: chosenModel || chosen.defaultModel,
        speedTier: chosen.speedTier,
      },
      ...scored
        .filter((p) => p.id !== chosen!.id)
        .map((p) => ({
          providerId: p.id,
          providerName: p.name,
          model: p.defaultModel,
          speedTier: p.speedTier,
        })),
    ];

    return {
      taskType,
      providerId: chosen.id,
      providerName: chosen.name,
      model: chosenModel || chosen.defaultModel,
      reason,
      candidates,
    };
  }

  listStatuses(): ProviderStatus[] {
    return Array.from(this.providers.values()).map((p) => {
      const configured = p.isConfigured();
      const cooldown = this.isInCooldown(p.id);
      return {
        id: p.id,
        name: p.name,
        model: p.defaultModel,
        models: p.models,
        apiFormat: p.apiFormat,
        envKeyHint: p.envKeyHint,
        requiresApiKey: p.requiresApiKey,
        isCustom: p.isCustom,
        speedTier: p.speedTier,
        phase: p.id === 'gemini' ? 1 : 4,
        configured,
        inCooldown: Boolean(cooldown),
        cooldownUntil: cooldown ? new Date(cooldown.until).toISOString() : undefined,
        cooldownReason: cooldown?.reason,
        status: !configured
          ? 'unconfigured'
          : cooldown
            ? 'cooldown'
            : 'ready',
        capabilities: p.capabilities,
        summary: !configured
          ? p.requiresApiKey
            ? `${p.envKeyHint} not set on server. Add in Settings > Secrets.`
            : `Local endpoint (${p.envKeyHint}) not set on server.`
          : cooldown
            ? `Temporarily in cooldown (${cooldown.reason}); auto-failover active.`
            : `Ready · ${p.models.length} curated model(s) + live discovery.`,
      };
    });
  }

  async discoverModels(providerId: string): Promise<string[]> {
    await this.syncCustomProviders();
    const provider = this.providers.get(providerId);
    if (!provider) {
      throw new Error(`Unknown provider "${providerId}".`);
    }
    if (provider.listModels) {
      return provider.listModels();
    }
    return provider.models;
  }

  async checkProvider(providerId: string, model?: string): Promise<ProviderHealthResult> {
    await this.syncCustomProviders();
    const provider = this.providers.get(providerId);
    if (!provider) {
      return {
        ok: false,
        configured: false,
        providerId,
        model: 'unknown',
        code: 'NOT_FOUND',
        message: `Unknown provider "${providerId}".`,
      };
    }
    const result = await provider.healthCheck(model);
    if (result.ok) {
      this.cooldowns.delete(provider.id);
    }
    await this.recordUsage(
      provider.id,
      result.model,
      'health_check',
      result.latencyMs ?? 0,
      result.ok ? 'ok' : 'error',
    );
    return result;
  }

  async healthCheck(model?: string): Promise<ProviderHealthResult> {
    return this.checkProvider('gemini', model);
  }

  async streamChat(
    params: StreamChatParams,
    callbacks: StreamCallbacks,
  ): Promise<StreamResult> {
    const lastUserText =
      [...params.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
    const forceGeminiForGrounding =
      params.groundingMode === 'google_search' || params.groundingMode === 'google_maps';

    const decision = await this.decideRoute({
      prompt: lastUserText,
      settings: params.settings,
      taskType: params.taskType,
      explicitProviderId: forceGeminiForGrounding ? 'gemini' : params.providerId,
      explicitModel: forceGeminiForGrounding ? 'gemini-4-hydrogen' : params.model,
    });

    if (!this.isConfigured()) {
      throw new Error(
        'No AI model provider is configured on the server yet. Add GEMINI_API_KEY, GROQ_API_KEY, DEEPSEEK_API_KEY, OPENROUTER_API_KEY, or another provider secret in Settings > Secrets.',
      );
    }

    const candidates =
      params.settings.autoFailover && !forceGeminiForGrounding
        ? decision.candidates
        : [decision.candidates[0]];

    let firstFailureProvider: string | undefined;
    let firstFailureReason: string | undefined;
    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      const provider = this.providers.get(candidate.providerId);
      if (!provider || !provider.isConfigured()) continue;

      let emittedAnyDelta = false;
      const start = Date.now();
      try {
        const res = await provider.streamChat(
          {
            ...params,
            providerId: candidate.providerId,
            model: candidate.model,
          },
          {
            onDelta: (chunk) => {
              emittedAnyDelta = true;
              callbacks.onDelta(chunk);
            },
            onGrounding: (sources) => {
              callbacks.onGrounding?.(sources);
            },
          },
        );

        this.cooldowns.delete(candidate.providerId);
        await this.recordUsage(
          provider.id,
          res.model,
          'chat_stream',
          res.latencyMs,
          'ok',
          firstFailureProvider,
        );

        return {
          ...res,
          failoverFrom: firstFailureProvider,
          failoverReason: firstFailureReason,
          routedTaskType: decision.taskType,
        };
      } catch (error) {
        lastError = error;
        await this.recordUsage(
          provider.id,
          candidate.model,
          'chat_stream',
          Date.now() - start,
          'error',
          firstFailureProvider,
        );

        if (params.signal?.aborted || emittedAnyDelta) {
          throw error;
        }

        const evalErr = isQuotaOrFailoverError(error);
        if (evalErr.isQuota) {
          this.setCooldown(candidate.providerId, 90_000, evalErr.reason);
        }

        if (params.settings.autoFailover && i < candidates.length - 1) {
          if (!firstFailureProvider) {
            firstFailureProvider = provider.name;
            firstFailureReason = evalErr.reason;
          }
          continue;
        }
        throw error;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('All configured AI providers failed to respond.');
  }

  async generateText(
    params: GenerateTextParams,
  ): Promise<{ text: string; model: string; providerId: string; latencyMs: number }> {
    await this.syncCustomProviders();
    const candidates = await this.buildNonStreamCandidates(
      params.providerId,
      params.model,
      params.taskType ?? 'complex_reasoning',
    );

    let failoverFrom: string | undefined;
    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const provider = this.providers.get(c.providerId);
      if (!provider || !provider.isConfigured()) continue;
      const start = Date.now();
      try {
        const res = await provider.generateText({
          ...params,
          model: c.model,
        });
        this.cooldowns.delete(c.providerId);
        await this.recordUsage(
          provider.id,
          res.model,
          'task_step',
          res.latencyMs,
          'ok',
          failoverFrom,
        );
        return res;
      } catch (error) {
        lastError = error;
        await this.recordUsage(
          provider.id,
          c.model,
          'task_step',
          Date.now() - start,
          'error',
          failoverFrom,
        );
        if (params.signal?.aborted) throw error;
        const evalErr = isQuotaOrFailoverError(error);
        if (evalErr.isQuota) this.setCooldown(c.providerId, 90_000, evalErr.reason);
        if (i < candidates.length - 1) {
          failoverFrom = failoverFrom ?? provider.name;
          continue;
        }
        throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('No configured provider available.');
  }

  async generateJson<T>(
    params: GenerateJsonParams,
  ): Promise<{ data: T; model: string; providerId: string; latencyMs: number }> {
    await this.syncCustomProviders();
    const candidates = await this.buildNonStreamCandidates(
      params.providerId,
      params.model,
      params.taskType ?? 'planning_verification',
    );

    let failoverFrom: string | undefined;
    let lastError: unknown;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const provider = this.providers.get(c.providerId);
      if (!provider || !provider.isConfigured()) continue;
      const start = Date.now();
      try {
        const res = await provider.generateJson<T>({
          ...params,
          model: c.model,
        });
        this.cooldowns.delete(c.providerId);
        await this.recordUsage(
          provider.id,
          res.model,
          'task_plan',
          res.latencyMs,
          'ok',
          failoverFrom,
        );
        return res;
      } catch (error) {
        lastError = error;
        await this.recordUsage(
          provider.id,
          c.model,
          'task_plan',
          Date.now() - start,
          'error',
          failoverFrom,
        );
        if (params.signal?.aborted) throw error;
        const evalErr = isQuotaOrFailoverError(error);
        if (evalErr.isQuota) this.setCooldown(c.providerId, 90_000, evalErr.reason);
        if (i < candidates.length - 1) {
          failoverFrom = failoverFrom ?? provider.name;
          continue;
        }
        throw error;
      }
    }
    throw lastError instanceof Error ? lastError : new Error('No configured provider available.');
  }

  private async buildNonStreamCandidates(
    requestedProviderId: string | undefined,
    requestedModel: string | undefined,
    taskType: RoutingTaskType,
  ): Promise<{ providerId: string; model: string }[]> {
    const settings = await this.storage.getSettings();
    const decision = await this.decideRoute({
      prompt: '',
      settings,
      taskType,
      explicitProviderId: requestedProviderId,
      explicitModel: requestedModel,
    });
    return settings.autoFailover
      ? decision.candidates.map((c) => ({ providerId: c.providerId, model: c.model }))
      : [{ providerId: decision.providerId, model: decision.model }];
  }

  private async recordUsage(
    providerId: string,
    model: string,
    operation: UsageRecord['operation'],
    latencyMs: number,
    status: 'ok' | 'error',
    failoverFrom?: string,
  ): Promise<void> {
    await this.storage
      .recordUsage({
        id: `use_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        timestamp: new Date().toISOString(),
        providerId,
        model,
        operation,
        latencyMs,
        status,
        failoverFrom,
      })
      .catch(() => {});
  }
}
