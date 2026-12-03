import type { AccentColorId, FontStyleId, ThemeMode } from '../shared/types';

export interface ThemePreset {
  id: ThemeMode;
  label: string;
  description: string;
  isDark: boolean;
  previewBg: string;
  previewSurface: string;
  previewText: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'obsidian',
    label: 'Obsidian',
    description: 'Warm charcoal studio canvas with crisp contrast',
    isDark: true,
    previewBg: '#0b0c0e',
    previewSurface: '#191c22',
    previewText: '#f4f4f6',
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Deep indigo-ink atmosphere for long focus sessions',
    isDark: true,
    previewBg: '#080a12',
    previewSurface: '#151b2f',
    previewText: '#f1f5f9',
  },
  {
    id: 'forest',
    label: 'Forest',
    description: 'Calm botanical slate with soft mineral contrast',
    isDark: true,
    previewBg: '#08100d',
    previewSurface: '#14231d',
    previewText: '#ecfdf5',
  },
  {
    id: 'paper',
    label: 'Paper',
    description: 'Warm editorial alabaster inspired by fine print',
    isDark: false,
    previewBg: '#faf8f4',
    previewSurface: '#ffffff',
    previewText: '#1c1917',
  },
  {
    id: 'nordic',
    label: 'Nordic',
    description: 'Crisp cool daylight with sharp studio borders',
    isDark: false,
    previewBg: '#f3f6fa',
    previewSurface: '#ffffff',
    previewText: '#0f172a',
  },
  {
    id: 'system',
    label: 'System',
    description: 'Follows your OS light or dark appearance automatically',
    isDark: true,
    previewBg: 'linear-gradient(135deg, #0b0c0e 50%, #faf8f4 50%)',
    previewSurface: '#191c22',
    previewText: '#f4f4f6',
  },
];

export interface AccentPreset {
  id: AccentColorId;
  label: string;
  lightHex: string;
  lightHover: string;
  darkHex: string;
  darkHover: string;
  softRgb: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'copper',
    label: 'Warm Copper',
    lightHex: '#C2563A',
    lightHover: '#A8462D',
    darkHex: '#E07A5F',
    darkHover: '#D16447',
    softRgb: '224, 122, 95',
  },
  {
    id: 'cobalt',
    label: 'Cobalt Blue',
    lightHex: '#2563EB',
    lightHover: '#1D4ED8',
    darkHex: '#3B82F6',
    darkHover: '#2563EB',
    softRgb: '59, 130, 246',
  },
  {
    id: 'emerald',
    label: 'Emerald Sage',
    lightHex: '#059669',
    lightHover: '#047857',
    darkHex: '#10B981',
    darkHover: '#059669',
    softRgb: '16, 185, 129',
  },
  {
    id: 'teal',
    label: 'Ocean Teal',
    lightHex: '#0F766E',
    lightHover: '#115E59',
    darkHex: '#14B8A6',
    darkHover: '#0D9488',
    softRgb: '20, 184, 166',
  },
  {
    id: 'amber',
    label: 'Solar Amber',
    lightHex: '#B45309',
    lightHover: '#92400E',
    darkHex: '#F59E0B',
    darkHover: '#D97706',
    softRgb: '245, 158, 11',
  },
  {
    id: 'indigo',
    label: 'Slate Indigo',
    lightHex: '#4F46E5',
    lightHover: '#4338CA',
    darkHex: '#6366F1',
    darkHover: '#4F46E5',
    softRgb: '99, 102, 241',
  },
  {
    id: 'violet',
    label: 'Soft Violet',
    lightHex: '#7C3AED',
    lightHover: '#6D28D9',
    darkHex: '#8B5CF6',
    darkHover: '#7C3AED',
    softRgb: '139, 92, 246',
  },
  {
    id: 'crimson',
    label: 'Studio Crimson',
    lightHex: '#BE123C',
    lightHover: '#9F1239',
    darkHex: '#E11D48',
    darkHover: '#BE123C',
    softRgb: '225, 29, 72',
  },
];

export interface FontPreset {
  id: FontStyleId;
  label: string;
  description: string;
  sample: string;
}

export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'modern',
    label: 'Modern Studio',
    description: 'Outfit display paired with Plus Jakarta Sans',
    sample: 'Clean & geometric',
  },
  {
    id: 'editorial',
    label: 'Editorial Serif',
    description: 'Fraunces display paired with DM Sans',
    sample: 'Warm & literary',
  },
  {
    id: 'technical',
    label: 'Technical Mono',
    description: 'JetBrains Mono display paired with DM Sans',
    sample: 'Precise & crisp',
  },
];

export function resolveConcreteTheme(
  theme: ThemeMode,
): 'obsidian' | 'midnight' | 'forest' | 'paper' | 'nordic' {
  if (theme === 'dark') return 'obsidian';
  if (theme === 'light') return 'paper';
  if (
    theme === 'obsidian' ||
    theme === 'midnight' ||
    theme === 'forest' ||
    theme === 'paper' ||
    theme === 'nordic'
  ) {
    return theme;
  }
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'paper';
  }
  return 'obsidian';
}

export function isThemeDark(theme: ThemeMode): boolean {
  const concrete = resolveConcreteTheme(theme);
  return concrete === 'obsidian' || concrete === 'midnight' || concrete === 'forest';
}

export function applyAppearance(
  theme: ThemeMode,
  accentId: AccentColorId,
  fontStyle: FontStyleId = 'modern',
): boolean {
  const concrete = resolveConcreteTheme(theme);
  const dark = concrete === 'obsidian' || concrete === 'midnight' || concrete === 'forest';
  const root = document.documentElement;

  if (dark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  root.setAttribute('data-theme', concrete);
  root.setAttribute('data-font', fontStyle);

  const preset = ACCENT_PRESETS.find((p) => p.id === accentId) ?? ACCENT_PRESETS[0];
  root.style.setProperty('--accent-color', dark ? preset.darkHex : preset.lightHex);
  root.style.setProperty('--accent-hover', dark ? preset.darkHover : preset.lightHover);
  root.style.setProperty(
    '--accent-soft',
    `rgba(${preset.softRgb}, ${dark ? 0.16 : 0.11})`,
  );
  root.style.setProperty('--accent-fg', '#ffffff');

  return dark;
}
