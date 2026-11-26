import { useId } from 'react';
import type { BrandTokens } from '../../lib/types';
import { initials } from '../../lib/utils';

export function MynagesMark({ size = 26, light = false }: { size?: number; light?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2DD4BF" /><stop offset="1" stopColor="#0E9384" /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5EEAD4" /><stop offset="1" stopColor="#14B8A6" /></linearGradient>
      </defs>
      <path d="M11 20 L24 33 L37 20" fill="none" stroke={`url(#${id}b)`} strokeWidth="7.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="5" y="15" width="10" height="28" rx="5" fill={`url(#${id}a)`} />
      <rect x="33" y="15" width="10" height="28" rx="5" fill={light ? '#FFFFFF' : '#0F2D3D'} />
      <circle cx="24" cy="9" r="5" fill="#F4C76B" />
    </svg>
  );
}

/** Company logo from published branding; falls back to an initials badge in the brand colour. */
export function TenantLogo({ tokens, size = 34, onDark = false }: { tokens: BrandTokens; size?: number; onDark?: boolean }) {
  const src = onDark ? tokens.logoDark || tokens.logo : tokens.logo;
  if (src) return <img src={src} alt={`${tokens.displayName} logo`} style={{ height: size, maxWidth: size * 4, objectFit: 'contain' }} />;
  return (
    <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.28, background: 'var(--brand)', color: 'var(--brand-ink)', display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: size * 0.38, flexShrink: 0 }}>
      {initials(tokens.displayName)}
    </span>
  );
}
