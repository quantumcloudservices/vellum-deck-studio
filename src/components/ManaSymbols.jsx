import React from 'react';
import { parseManaCost } from '../services/scryfall.js';

export const MANA_META = {
  W: { name: 'White', bg: '#f2ead0', ring: '#cbb36e', fg: '#5a4612', dot: 'var(--mana-w)' },
  U: { name: 'Blue', bg: '#d6e6f7', ring: '#6f9fd4', fg: '#143c6b', dot: 'var(--mana-u)' },
  B: { name: 'Black', bg: '#ded9e3', ring: '#8e809b', fg: '#2b2233', dot: 'var(--mana-b)' },
  R: { name: 'Red', bg: '#f7dad4', ring: '#d88270', fg: '#6d2114', dot: 'var(--mana-r)' },
  G: { name: 'Green', bg: '#d6eadf', ring: '#6ca689', fg: '#194731', dot: 'var(--mana-g)' },
  C: { name: 'Colorless', bg: '#e6e7ea', ring: '#aeb2ba', fg: '#393d45', dot: 'var(--mana-c)' },
};

export function VellumMark({ className = 'w-6 h-6' }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M16 3.5L27.5 16L16 28.5L4.5 16L16 3.5Z"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M16 9.5L21.5 16L16 22.5L10.5 16L16 9.5Z"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <circle cx="16" cy="16" r="1.8" fill="currentColor" />
    </svg>
  );
}
export { VellumMark as SigilMark };

function ManaGlyph({ code }) {
  switch (code) {
    case 'W':
      return (
        <svg viewBox="0 0 16 16" className="w-[62%] h-[62%]" fill="currentColor" aria-hidden="true">
          <circle cx="8" cy="8" r="3" />
          <path d="M8 1.5l1 2.2H7L8 1.5zm0 13l-1-2.2h2l-1 2.2zM1.5 8l2.2-1v2L1.5 8zm13 0l-2.2 1V7l2.2 1zM3.4 3.4l2.1.8-1.3 1.3-.8-2.1zm9.2 9.2l-2.1-.8 1.3-1.3.8 2.1zm0-9.2l-.8 2.1-1.3-1.3 2.1-.8zM3.4 12.6l.8-2.1 1.3 1.3-2.1.8z" />
        </svg>
      );
    case 'U':
      return (
        <svg viewBox="0 0 16 16" className="w-[58%] h-[58%]" fill="currentColor" aria-hidden="true">
          <path d="M8 2C8 2 3.5 7.2 3.5 10.1a4.5 4.5 0 009 0C12.5 7.2 8 2 8 2z" />
        </svg>
      );
    case 'B':
      return (
        <svg viewBox="0 0 16 16" className="w-[60%] h-[60%]" fill="currentColor" aria-hidden="true">
          <path d="M8 2.2C5 2.2 3 4.3 3 7c0 1.7.9 3.1 2.1 3.8V12.8h1.8v-1.2h2.2v1.2h1.8v-2C12.1 10.1 13 8.7 13 7c0-2.7-2-4.8-5-4.8zm-1.8 6a1 1 0 110-2 1 1 0 010 2zm3.6 0a1 1 0 110-2 1 1 0 010 2z" />
        </svg>
      );
    case 'R':
      return (
        <svg viewBox="0 0 16 16" className="w-[60%] h-[60%]" fill="currentColor" aria-hidden="true">
          <path d="M8.8 1.8c.3 2.2-1 3.3-1 4.6 0 .8.6 1.3 1.2 1.3 1 0 1.6-1 1.5-2.1 1.4 1.3 2.3 3 2.3 4.7a4.8 4.8 0 11-9.6 0c0-2.2 1.3-3.7 2.4-4.9-.2 1 .2 1.8.8 1.8.4 0 .8-.5.7-1.3-.1-1.3 1.2-2.6 1.7-4.1z" />
        </svg>
      );
    case 'G':
      return (
        <svg viewBox="0 0 16 16" className="w-[60%] h-[60%]" fill="currentColor" aria-hidden="true">
          <path d="M8 2a4.3 4.3 0 00-4.3 4.3c0 1.5.8 2.9 2.1 3.6L6.6 13H9.4l.8-3.1A4.3 4.3 0 0012.3 6.3 4.3 4.3 0 008 2z" />
          <rect x="6" y="13" width="4" height="1.4" rx="0.6" />
        </svg>
      );
    case 'C':
      return (
        <svg viewBox="0 0 16 16" className="w-[56%] h-[56%]" fill="currentColor" aria-hidden="true">
          <path d="M8 2.2L12.6 8 8 13.8 3.4 8 8 2.2z" />
        </svg>
      );
    case 'T':
      return (
        <svg viewBox="0 0 16 16" className="w-[62%] h-[62%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 9.5A4 4 0 1110.2 5l1.3 1.5" />
          <path d="M12.2 3.8v3h-3" />
        </svg>
      );
    default:
      return null;
  }
}

export function ManaPip({ symbol, size = 'sm', className = '' }) {
  const clean = symbol.replace(/[{}]/g, '').toUpperCase();
  const sizes = {
    xs: 'w-3.5 h-3.5 text-[9px]',
    sm: 'w-[18px] h-[18px] text-[10px]',
    md: 'w-5 h-5 text-[11px]',
    lg: 'w-6 h-6 text-[12px]',
  };
  const cls = sizes[size] || sizes.sm;

  const single = MANA_META[clean];
  if (single) {
    return (
      <span
        title={single.name}
        className={`inline-flex items-center justify-center rounded-full shrink-0 border ${cls} ${className}`}
        style={{ backgroundColor: single.bg, borderColor: single.ring, color: single.fg }}
      >
        <ManaGlyph code={clean} />
      </span>
    );
  }

  if (clean === 'T') {
    return (
      <span
        title="Tap"
        className={`inline-flex items-center justify-center rounded-full shrink-0 border bg-[var(--surface-subtle)] border-[var(--line-strong)] text-[var(--ink)] ${cls} ${className}`}
      >
        <ManaGlyph code="T" />
      </span>
    );
  }

  if (clean.includes('/')) {
    const [a, b] = clean.split('/');
    const ma = MANA_META[a] || MANA_META.C;
    const mb = MANA_META[b] || MANA_META.C;
    return (
      <span
        title={`${ma.name}/${mb.name}`}
        className={`inline-flex items-center justify-center rounded-full shrink-0 border font-mono-num font-semibold ${cls} ${className}`}
        style={{
          background: `linear-gradient(135deg, ${ma.bg} 50%, ${mb.bg} 50%)`,
          borderColor: ma.ring,
          color: ma.fg,
        }}
      >
        <span className="leading-none text-[8px]">{a}/{b}</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full shrink-0 border font-mono-num font-semibold bg-[var(--surface-subtle)] border-[var(--line-strong)] text-[var(--ink-secondary)] ${cls} ${className}`}
    >
      <span className="leading-none">{clean}</span>
    </span>
  );
}

export function ManaCost({ cost, size = 'sm', className = '' }) {
  const symbols = parseManaCost(cost);
  if (symbols.length === 0) return null;
  return (
    <span className={`inline-flex items-center gap-[3px] shrink-0 ${className}`}>
      {symbols.map((sym, i) => (
        <ManaPip key={`${sym}-${i}`} symbol={sym} size={size} />
      ))}
    </span>
  );
}

export function ColorIdentityPips({ colors = [], size = 'xs', showColorless = true }) {
  if ((!colors || colors.length === 0) && !showColorless) return null;
  const list = colors && colors.length > 0 ? colors : ['C'];
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      {list.map((c) => (
        <ManaPip key={c} symbol={c} size={size} />
      ))}
    </span>
  );
}

export function OracleText({ text = '', className = '' }) {
  if (!text) return null;
  const paragraphs = text.split('\n');
  return (
    <div className={`space-y-2 ${className}`}>
      {paragraphs.map((line, pIdx) => {
        const parts = line.split(/(\{[^}]+\})/g);
        return (
          <p key={pIdx} className="leading-relaxed">
            {parts.map((part, idx) =>
              part.startsWith('{') && part.endsWith('}') ? (
                <ManaPip key={idx} symbol={part} size="xs" className="mx-0.5 align-[-2px]" />
              ) : (
                <span key={idx}>{part}</span>
              )
            )}
          </p>
        );
      })}
    </div>
  );
}
