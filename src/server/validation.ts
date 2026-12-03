import net from 'node:net';
import {
  DEFAULT_HOME_WIDGETS,
  DEFAULT_ROUTING_RULES,
  type AccentColorId,
  type ApprovalMode,
  type AvatarStyleId,
  type CommunicationStyle,
  type CustomProviderConfig,
  type FontStyleId,
  type HomeWidgetConfig,
  type InterfaceDensity,
  type MemoryCategory,
  type PermissionLevel,
  type ReasoningDepth,
  type RoutingMode,
  type RoutingRule,
  type ThemeMode,
  type UserSettings,
} from '../shared/types.ts';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const ENV_VAR_REGEX = /^[A-Z][A-Z0-9_]{1,63}$/;
const THEMES: ThemeMode[] = [
  'obsidian',
  'midnight',
  'forest',
  'paper',
  'nordic',
  'system',
  'dark',
  'light',
];
const ACCENTS: AccentColorId[] = [
  'cobalt',
  'emerald',
  'amber',
  'indigo',
  'crimson',
  'teal',
  'violet',
  'copper',
];
const FONTS: FontStyleId[] = ['modern', 'editorial', 'technical'];
const DENSITIES: InterfaceDensity[] = ['comfortable', 'compact', 'spacious'];
const AVATARS: AvatarStyleId[] = ['monogram', 'compass', 'rings', 'hex'];
const STYLES: CommunicationStyle[] = ['concise', 'balanced', 'detailed'];
const DEPTHS: ReasoningDepth[] = ['low', 'medium', 'high'];
const APPROVAL_MODES: ApprovalMode[] = ['balanced', 'strict'];
const ROUTING_MODES: RoutingMode[] = ['auto_route', 'ask_confirm', 'manual'];
const MEMORY_CATEGORIES: MemoryCategory[] = ['preference', 'project', 'fact', 'task_summary'];
const PERMISSION_LEVELS: PermissionLevel[] = [
  'read_only',
  'prepare_only',
  'approved_execution',
  'explicit_confirmation',
];

export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_REGEX.test(id);
}

export function isValidMemoryCategory(cat: unknown): cat is MemoryCategory {
  return typeof cat === 'string' && MEMORY_CATEGORIES.includes(cat as MemoryCategory);
}

export function isValidPermissionLevel(lvl: unknown): lvl is PermissionLevel {
  return typeof lvl === 'string' && PERMISSION_LEVELS.includes(lvl as PermissionLevel);
}

export function sanitizeString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

export function normalizeThemeMode(theme: unknown): ThemeMode {
  if (theme === 'dark') return 'obsidian';
  if (theme === 'light') return 'paper';
  if (typeof theme === 'string' && THEMES.includes(theme as ThemeMode)) {
    return theme as ThemeMode;
  }
  return 'obsidian';
}

function isBlockedNonLocalPrivateIp(host: string): boolean {
  if (host === '127.0.0.1' || host === 'localhost' || host === '::1') {
    return false; // Explicitly permitted for local LLM servers (Ollama, LM Studio, vLLM)
  }
  if (net.isIPv4(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 169 && b === 254) return true; // Cloud metadata IP
    if (a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  const lower = host.toLowerCase();
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
    return true;
  }
  if (lower.endsWith('.internal') || lower.endsWith('.local')) {
    return true;
  }
  return false;
}

export function validateProviderEndpointUrl(rawUrl: unknown):
  | { ok: true; url: string }
  | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'Base URL is required.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Base URL must be a valid URL.' };
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1';

  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLoopback)) {
    return {
      ok: false,
      error: 'Remote providers must use HTTPS. HTTP is only allowed for localhost/127.0.0.1.',
    };
  }

  if (isBlockedNonLocalPrivateIp(host)) {
    return {
      ok: false,
      error: 'Private LAN and cloud metadata host addresses are blocked by security policy.',
    };
  }

  return { ok: true, url: parsed.toString().replace(/\/+$/, '') };
}

export function validateCustomProviderPayload(raw: unknown):
  | {
      ok: true;
      data: Omit<CustomProviderConfig, 'id' | 'createdAt'>;
    }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Provider payload must be a JSON object.' };
  }
  const body = raw as Record<string, unknown>;
  const name = sanitizeString(body.name, 60);
  if (!name) {
    return { ok: false, error: 'Provider name is required.' };
  }

  const apiFormat =
    body.apiFormat === 'anthropic' || body.apiFormat === 'gemini'
      ? body.apiFormat
      : 'openai';

  const urlCheck = validateProviderEndpointUrl(body.baseUrl);
  if (!urlCheck.ok) {
    return { ok: false, error: urlCheck.error };
  }

  const defaultModel = sanitizeString(body.defaultModel, 120);
  if (!defaultModel) {
    return { ok: false, error: 'Default model ID is required.' };
  }

  const rawModels: unknown[] = Array.isArray(body.models) ? body.models : [];
  const parsedModels = Array.from(
    new Set(
      [defaultModel, ...rawModels.map((m) => sanitizeString(m, 120))].filter(Boolean),
    ),
  ).slice(0, 40);

  const requiresApiKey = body.requiresApiKey !== false;
  let apiKeyEnvVar = sanitizeString(body.apiKeyEnvVar, 64).toUpperCase();
  if (requiresApiKey) {
    if (!ENV_VAR_REGEX.test(apiKeyEnvVar)) {
      return {
        ok: false,
        error:
          'Environment variable name must use uppercase letters, numbers, and underscores (e.g. MY_PROVIDER_API_KEY).',
      };
    }
  } else {
    apiKeyEnvVar = '';
  }

  const rawCaps: unknown[] = Array.isArray(body.capabilities) ? body.capabilities : [];
  const capabilities = rawCaps
    .map((c) => sanitizeString(c, 32).toLowerCase())
    .filter(Boolean)
    .slice(0, 8);
  if (capabilities.length === 0) {
    capabilities.push('general');
  }

  const speedTier =
    body.speedTier === 'fast' || body.speedTier === 'deep' ? body.speedTier : 'balanced';

  return {
    ok: true,
    data: {
      name,
      apiFormat,
      baseUrl: urlCheck.url,
      defaultModel,
      models: parsedModels,
      apiKeyEnvVar,
      requiresApiKey,
      capabilities,
      speedTier,
    },
  };
}

export function validateSettingsPayload(
  raw: unknown,
  current: UserSettings,
): { ok: true; settings: UserSettings } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Settings payload must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;
  const next: UserSettings = {
    ...current,
    routingRules: current.routingRules.map((r) => ({ ...r })),
    homeWidgets: current.homeWidgets.map((w) => ({ ...w })),
  };

  if (body.theme !== undefined) {
    if (!THEMES.includes(body.theme as ThemeMode)) {
      return { ok: false, error: 'Invalid theme mode.' };
    }
    next.theme = normalizeThemeMode(body.theme);
  }

  if (body.accentColor !== undefined) {
    if (!ACCENTS.includes(body.accentColor as AccentColorId)) {
      return { ok: false, error: 'Invalid accent color.' };
    }
    next.accentColor = body.accentColor as AccentColorId;
  }

  if (body.fontStyle !== undefined) {
    if (!FONTS.includes(body.fontStyle as FontStyleId)) {
      return { ok: false, error: 'Invalid font style.' };
    }
    next.fontStyle = body.fontStyle as FontStyleId;
  }

  if (body.density !== undefined) {
    if (!DENSITIES.includes(body.density as InterfaceDensity)) {
      return { ok: false, error: 'Invalid interface density.' };
    }
    next.density = body.density as InterfaceDensity;
  }

  if (body.sidebarCollapsed !== undefined) {
    if (typeof body.sidebarCollapsed !== 'boolean') {
      return { ok: false, error: 'Invalid sidebarCollapsed flag.' };
    }
    next.sidebarCollapsed = body.sidebarCollapsed;
  }

  if (body.avatarStyle !== undefined) {
    if (!AVATARS.includes(body.avatarStyle as AvatarStyleId)) {
      return { ok: false, error: 'Invalid avatar style.' };
    }
    next.avatarStyle = body.avatarStyle as AvatarStyleId;
  }

  if (body.assistantName !== undefined) {
    const cleaned = sanitizeString(body.assistantName, 32);
    if (!cleaned) {
      return { ok: false, error: 'Assistant name cannot be empty.' };
    }
    next.assistantName = cleaned;
  }

  if (body.communicationStyle !== undefined) {
    if (!STYLES.includes(body.communicationStyle as CommunicationStyle)) {
      return { ok: false, error: 'Invalid communication style.' };
    }
    next.communicationStyle = body.communicationStyle as CommunicationStyle;
  }

  if (body.reasoningDepth !== undefined) {
    if (!DEPTHS.includes(body.reasoningDepth as ReasoningDepth)) {
      return { ok: false, error: 'Invalid reasoning depth.' };
    }
    next.reasoningDepth = body.reasoningDepth as ReasoningDepth;
  }

  if (body.approvalMode !== undefined) {
    if (!APPROVAL_MODES.includes(body.approvalMode as ApprovalMode)) {
      return { ok: false, error: 'Invalid approval mode.' };
    }
    next.approvalMode = body.approvalMode as ApprovalMode;
  }

  if (body.preferredProvider !== undefined) {
    const cleaned = sanitizeString(body.preferredProvider, 64);
    if (!cleaned) {
      return { ok: false, error: 'Invalid preferredProvider.' };
    }
    next.preferredProvider = cleaned;
  }

  if (body.preferredModel !== undefined) {
    const cleaned = sanitizeString(body.preferredModel, 120);
    next.preferredModel = cleaned || 'auto';
  }

  if (body.routingMode !== undefined) {
    if (!ROUTING_MODES.includes(body.routingMode as RoutingMode)) {
      return { ok: false, error: 'Invalid routing mode.' };
    }
    next.routingMode = body.routingMode as RoutingMode;
  }

  if (body.autoFailover !== undefined) {
    if (typeof body.autoFailover !== 'boolean') {
      return { ok: false, error: 'Invalid autoFailover flag.' };
    }
    next.autoFailover = body.autoFailover;
  }

  if (body.routingRules !== undefined) {
    if (!Array.isArray(body.routingRules)) {
      return { ok: false, error: 'routingRules must be an array.' };
    }
    const validRules: RoutingRule[] = [];
    const seen = new Set<string>();
    for (const rawRule of body.routingRules) {
      if (!rawRule || typeof rawRule !== 'object') continue;
      const r = rawRule as { taskType?: unknown; providerId?: unknown; model?: unknown };
      const def = DEFAULT_ROUTING_RULES.find((d) => d.taskType === r.taskType);
      if (!def || seen.has(def.taskType)) continue;
      seen.add(def.taskType);
      validRules.push({
        taskType: def.taskType,
        label: def.label,
        description: def.description,
        providerId: sanitizeString(r.providerId, 64) || 'best_match',
        model: sanitizeString(r.model, 120) || 'auto',
      });
    }
    for (const def of DEFAULT_ROUTING_RULES) {
      if (!seen.has(def.taskType)) {
        validRules.push({ ...def });
      }
    }
    next.routingRules = validRules;
  }

  if (body.memoryEnabled !== undefined) {
    if (typeof body.memoryEnabled !== 'boolean') {
      return { ok: false, error: 'Invalid memoryEnabled flag.' };
    }
    next.memoryEnabled = body.memoryEnabled;
  }

  if (body.voiceEnabled !== undefined) {
    if (typeof body.voiceEnabled !== 'boolean') {
      return { ok: false, error: 'Invalid voiceEnabled flag.' };
    }
    next.voiceEnabled = body.voiceEnabled;
  }

  if (body.customInstructions !== undefined) {
    if (typeof body.customInstructions !== 'string') {
      return { ok: false, error: 'Custom instructions must be a string.' };
    }
    next.customInstructions = body.customInstructions.slice(0, 2000);
  }

  if (body.homeWidgets !== undefined) {
    if (!Array.isArray(body.homeWidgets)) {
      return { ok: false, error: 'homeWidgets must be an array.' };
    }
    const validWidgets: HomeWidgetConfig[] = [];
    const seen = new Set<string>();
    for (const item of body.homeWidgets) {
      if (!item || typeof item !== 'object') continue;
      const candidate = item as { id?: unknown; enabled?: unknown };
      const def = DEFAULT_HOME_WIDGETS.find((w) => w.id === candidate.id);
      if (!def || seen.has(def.id)) continue;
      seen.add(def.id);
      validWidgets.push({
        id: def.id,
        label: def.label,
        description: def.description,
        enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : def.enabled,
      });
    }
    for (const def of DEFAULT_HOME_WIDGETS) {
      if (!seen.has(def.id)) {
        validWidgets.push({ ...def });
      }
    }
    next.homeWidgets = validWidgets;
  }

  return { ok: true, settings: next };
}
