import {
  DEFAULT_HOME_WIDGETS,
  type AccentColorId,
  type ApprovalMode,
  type AvatarStyleId,
  type CommunicationStyle,
  type HomeWidgetConfig,
  type InterfaceDensity,
  type ReasoningDepth,
  type ThemeMode,
  type UserSettings,
} from '../shared/types.ts';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const THEMES: ThemeMode[] = ['dark', 'light', 'system'];
const ACCENTS: AccentColorId[] = ['cobalt', 'emerald', 'amber', 'indigo', 'crimson'];
const DENSITIES: InterfaceDensity[] = ['comfortable', 'compact'];
const AVATARS: AvatarStyleId[] = ['monogram', 'compass', 'rings', 'hex'];
const STYLES: CommunicationStyle[] = ['concise', 'balanced', 'detailed'];
const DEPTHS: ReasoningDepth[] = ['low', 'medium', 'high'];
const APPROVAL_MODES: ApprovalMode[] = ['balanced', 'strict'];

export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_REGEX.test(id);
}

export function sanitizeString(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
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
    homeWidgets: current.homeWidgets.map((w) => ({ ...w })),
  };

  if (body.theme !== undefined) {
    if (!THEMES.includes(body.theme as ThemeMode)) {
      return { ok: false, error: 'Invalid theme mode.' };
    }
    next.theme = body.theme as ThemeMode;
  }

  if (body.accentColor !== undefined) {
    if (!ACCENTS.includes(body.accentColor as AccentColorId)) {
      return { ok: false, error: 'Invalid accent color.' };
    }
    next.accentColor = body.accentColor as AccentColorId;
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
