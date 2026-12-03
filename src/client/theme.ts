import type { AccentColorId, ThemeMode } from '../shared/types';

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
    id: 'amber',
    label: 'Warm Amber',
    lightHex: '#B45309',
    lightHover: '#92400E',
    darkHex: '#D97706',
    darkHover: '#B45309',
    softRgb: '217, 119, 6',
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
    id: 'crimson',
    label: 'Studio Crimson',
    lightHex: '#BE123C',
    lightHover: '#9F1239',
    darkHex: '#E11D48',
    darkHover: '#BE123C',
    softRgb: '225, 29, 72',
  },
];

export function resolveDarkMode(theme: ThemeMode): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return true;
}

export function applyAppearance(theme: ThemeMode, accentId: AccentColorId): boolean {
  const isDark = resolveDarkMode(theme);
  const root = document.documentElement;

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const preset = ACCENT_PRESETS.find((p) => p.id === accentId) ?? ACCENT_PRESETS[0];
  root.style.setProperty('--accent-color', isDark ? preset.darkHex : preset.lightHex);
  root.style.setProperty('--accent-hover', isDark ? preset.darkHover : preset.lightHover);
  root.style.setProperty(
    '--accent-soft',
    `rgba(${preset.softRgb}, ${isDark ? 0.16 : 0.1})`,
  );
  root.style.setProperty('--accent-fg', '#ffffff');

  return isDark;
}
