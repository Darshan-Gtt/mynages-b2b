import type { BrandTokens } from './types';

/** PRD §11.4: branding is stored as tokens and applied as CSS variables at runtime — no custom CSS. */

export const APPROVED_FONTS = ['Poppins', 'Inter', 'Roboto', 'Open Sans', 'Lato', 'Nunito Sans'];

export const THEME_PRESETS: { code: string; name: string; industry?: string; primary: string; secondary: string; accent: string }[] = [
  { code: 'mynages', name: 'Mynages default', primary: '#14B8A6', secondary: '#0F2D3D', accent: '#F4C76B' },
  { code: 'industrial', name: 'Industrial blue', industry: 'Manufacturing', primary: '#2563EB', secondary: '#1E293B', accent: '#F59E0B' },
  { code: 'care', name: 'Healthcare green', industry: 'Healthcare', primary: '#059669', secondary: '#064E3B', accent: '#38BDF8' },
  { code: 'campus', name: 'Campus maroon', industry: 'Education', primary: '#9F1239', secondary: '#3F0D1A', accent: '#FBBF24' },
  { code: 'finance', name: 'Finance indigo', industry: 'Banking & Finance', primary: '#4F46E5', secondary: '#1E1B4B', accent: '#22C55E' },
];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function isHex(s: string) {
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(s.trim());
}

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Mix a colour with white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number) {
  const [r, g, b] = hexToRgb(hex);
  const t = amount < 0 ? 0 : 255;
  const p = Math.abs(amount);
  return rgbToHex(r + (t - r) * p, g + (t - g) * p, b + (t - b) * p);
}

/** Text colour that reaches WCAG AA (4.5:1) on the given background — the auto-correction rule. */
export function inkOn(bg: string): string {
  return contrast(bg, '#FFFFFF') >= 4.5 ? '#FFFFFF' : contrast(bg, '#0F2D3D') >= 4.5 ? '#0F2D3D' : contrast(bg, '#FFFFFF') > contrast(bg, '#000000') ? '#FFFFFF' : '#000000';
}

export interface ContrastReport {
  ok: boolean;
  messages: string[];
  correctedPrimaryText: string;
}

export function checkBrand(t: BrandTokens): ContrastReport {
  const messages: string[] = [];
  const pw = contrast(t.primary, '#FFFFFF');
  if (pw < 4.5) messages.push(`White text on the primary colour is ${pw.toFixed(1)}:1 (needs 4.5:1). Buttons will use ${inkOn(t.primary) === '#FFFFFF' ? 'white' : 'dark'} text automatically.`);
  const sw = contrast(t.secondary, '#FFFFFF');
  if (sw < 4.5) messages.push(`Sidebar colour is too light for white menu text (${sw.toFixed(1)}:1). Choose a darker secondary colour.`);
  const linkOnWhite = contrast(t.primary, '#FFFFFF');
  if (linkOnWhite < 3) messages.push('Primary colour is very light; links will use a darker shade for readability.');
  return { ok: sw >= 4.5, messages, correctedPrimaryText: inkOn(t.primary) };
}

const loadedFonts = new Set<string>(['Poppins']);
function ensureFont(font: string) {
  if (loadedFonts.has(font)) return;
  loadedFonts.add(font);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font)}:wght@400;500;600;700&display=swap`;
  document.head.appendChild(link);
}

/** Turn tokens into CSS variables on an element (document root for the app, a wrapper for previews). */
export function tokensToVars(t: BrandTokens): Record<string, string> {
  const linkColor = contrast(t.primary, '#FFFFFF') < 3 ? shade(t.primary, -0.35) : shade(t.primary, -0.12);
  return {
    '--brand': t.primary,
    '--brand-600': shade(t.primary, -0.14),
    '--brand-700': linkColor,
    '--brand-50': shade(t.primary, 0.9),
    '--brand-100': shade(t.primary, 0.78),
    '--brand-ink': inkOn(t.primary),
    '--side': t.secondary,
    '--side-2': shade(t.secondary, 0.1),
    '--side-ink': inkOn(t.secondary),
    '--accent': t.accent,
    '--accent-ink': inkOn(t.accent),
    '--font': `'${t.font}', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`,
    '--r-sm': t.radius === 'sharp' ? '3px' : '8px',
    '--r-md': t.radius === 'sharp' ? '4px' : '12px',
    '--r-lg': t.radius === 'sharp' ? '6px' : '16px',
    '--r-pill': t.radius === 'sharp' ? '6px' : '999px',
  };
}

export function applyBrand(t: BrandTokens) {
  ensureFont(t.font);
  const root = document.documentElement;
  Object.entries(tokensToVars(t)).forEach(([k, v]) => root.style.setProperty(k, v));
  const dark = t.mode === 'dark' || (t.mode === 'auto' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  document.title = `${t.displayName} · Mynages`;
  const fav = document.getElementById('favicon') as HTMLLinkElement | null;
  if (fav) fav.href = t.icon || t.logo || `${import.meta.env.BASE_URL}favicon.svg`;
}

export function previewStyle(t: BrandTokens): React.CSSProperties {
  ensureFont(t.font);
  return tokensToVars(t) as unknown as React.CSSProperties;
}
