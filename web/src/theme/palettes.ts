import type { ColorSchemeId } from '../types/app';

export interface ThemeTokens {
  bg: string;
  surface: string;
  raise: string;
  line: string;
  ink: string;
  muted: string;
  accent: string;
  on: string;
  soft: string;
  themeColor: string;
}

export interface ColorSchemePreset {
  id: Exclude<ColorSchemeId, 'custom'>;
  label: string;
  swatch: string;
  light?: ThemeTokens;
  dark?: ThemeTokens;
}

// Default Design 2 ("Sage") uses exact hand-tuned tokens verbatim.
export const COLOR_PRESETS: ColorSchemePreset[] = [
  {
    id: 'emerald',
    label: 'Sage',
    swatch: '#0E694F',
    light: {
      bg: '244 245 241',
      surface: '253 254 251',
      raise: '234 238 231',
      line: '216 223 212',
      ink: '19 32 27',
      muted: '80 95 87',
      accent: '14 105 79',
      on: '244 255 249',
      soft: '222 238 229',
      themeColor: '#0E694F',
    },
    dark: {
      bg: '11 19 17',
      surface: '16 27 24',
      raise: '23 37 33',
      line: '37 55 49',
      ink: '231 241 235',
      muted: '152 174 163',
      accent: '110 231 183',
      on: '6 32 22',
      soft: '22 52 42',
      themeColor: '#0B1311',
    },
  },
  { id: 'ocean', label: 'Ocean', swatch: '#0B5FA5' },
  { id: 'indigo', label: 'Indigo', swatch: '#4F46E5' },
  { id: 'terracotta', label: 'Amber', swatch: '#B45309' },
  { id: 'rose', label: 'Rose', swatch: '#BE185D' },
  { id: 'slate', label: 'Slate', swatch: '#334155' },
];

export const DEFAULT_CUSTOM_ACCENT = '#0E694F';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [14, 105, 79];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s * 100, l * 100];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const lig = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) [r, g, b] = [c, x, 0];
  else if (hue < 120) [r, g, b] = [x, c, 0];
  else if (hue < 180) [r, g, b] = [0, c, x];
  else if (hue < 240) [r, g, b] = [0, x, c];
  else if (hue < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function triplet(r: number, g: number, b: number): string {
  return `${r} ${g} ${b}`;
}

function hslTriplet(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return triplet(r, g, b);
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

function relativeLuminance(r: number, g: number, b: number): number {
  const chan = (c: number) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

export function deriveTokensFromHex(hex: string, isDark: boolean): ThemeTokens {
  const [r, g, b] = hexToRgb(hex);
  const [h, rawS] = rgbToHsl(r, g, b);
  const isNeutral = rawS < 12;

  if (isDark) {
    const neutralSat = isNeutral ? clamp(rawS, 6, 12) : clamp(rawS * 0.28, 12, 24);
    const accentSat = isNeutral ? clamp(rawS, 8, 18) : clamp(rawS * 0.9, 58, 86);
    const accentRgb = hslToRgb(h, accentSat, isNeutral ? 76 : 72);
    const bgRgb = hslToRgb(h, neutralSat, 6);
    const lum = relativeLuminance(...accentRgb);
    const onRgb = lum > 0.35 ? hslToRgb(h, clamp(neutralSat + 10, 12, 32), 8) : [248, 250, 252];

    return {
      bg: triplet(...bgRgb),
      surface: hslTriplet(h, neutralSat, 9),
      raise: hslTriplet(h, neutralSat, 13.5),
      line: hslTriplet(h, clamp(neutralSat, 10, 22), 20),
      ink: hslTriplet(h, clamp(neutralSat * 0.5, 4, 14), 93),
      muted: hslTriplet(h, clamp(neutralSat * 0.6, 6, 16), 65),
      accent: triplet(...accentRgb),
      on: triplet(onRgb[0], onRgb[1], onRgb[2]),
      soft: hslTriplet(h, isNeutral ? 12 : clamp(rawS * 0.45, 24, 42), 16),
      themeColor: rgbToHex(...bgRgb),
    };
  }

  const neutralSat = isNeutral ? clamp(rawS, 6, 12) : clamp(rawS * 0.16, 8, 18);
  const accentSat = isNeutral ? clamp(rawS, 10, 22) : clamp(rawS, 48, 85);
  const accentRgb = hslToRgb(h, accentSat, isNeutral ? 28 : 34);
  const lum = relativeLuminance(...accentRgb);
  const onRgb = lum > 0.45 ? hslToRgb(h, 20, 10) : hslToRgb(h, 40, 98);

  return {
    bg: hslTriplet(h, neutralSat, 96),
    surface: hslTriplet(h, clamp(neutralSat * 0.5, 4, 12), 99),
    raise: hslTriplet(h, clamp(neutralSat * 1.1, 8, 20), 92),
    line: hslTriplet(h, clamp(neutralSat * 1.1, 8, 20), 85),
    ink: hslTriplet(h, clamp(neutralSat + 6, 10, 26), 12),
    muted: hslTriplet(h, clamp(neutralSat, 8, 18), 36),
    accent: triplet(...accentRgb),
    on: triplet(onRgb[0], onRgb[1], onRgb[2]),
    soft: hslTriplet(h, isNeutral ? 10 : clamp(rawS * 0.45, 26, 48), 90),
    themeColor: rgbToHex(...accentRgb),
  };
}

export function resolveThemeTokens(
  scheme: ColorSchemeId,
  customHex: string,
  isDark: boolean,
): ThemeTokens {
  if (scheme !== 'custom') {
    const preset = COLOR_PRESETS.find((p) => p.id === scheme);
    if (preset) {
      if (isDark && preset.dark) return preset.dark;
      if (!isDark && preset.light) return preset.light;
      return deriveTokensFromHex(preset.swatch, isDark);
    }
  }
  return deriveTokensFromHex(customHex || DEFAULT_CUSTOM_ACCENT, isDark);
}

const TOKENS_CACHE_KEY = 'calmtools:tokens-cache';

export function applyThemePalette(
  scheme: ColorSchemeId,
  customHex: string,
  isDark: boolean,
): void {
  const tokens = resolveThemeTokens(scheme, customHex, isDark);
  const root = document.documentElement;
  root.style.setProperty('--bg', tokens.bg);
  root.style.setProperty('--surface', tokens.surface);
  root.style.setProperty('--raise', tokens.raise);
  root.style.setProperty('--line', tokens.line);
  root.style.setProperty('--ink', tokens.ink);
  root.style.setProperty('--muted', tokens.muted);
  root.style.setProperty('--accent', tokens.accent);
  root.style.setProperty('--on', tokens.on);
  root.style.setProperty('--soft', tokens.soft);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', tokens.themeColor);
  }

  try {
    localStorage.setItem(TOKENS_CACHE_KEY, JSON.stringify({ isDark, tokens }));
  } catch {
    // ignore storage quota errors
  }
}
