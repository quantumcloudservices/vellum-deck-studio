import React from 'react';

const SIZES = {
  xs: { box: 'w-4 h-4 rounded-[4px]', svg: 'w-2.5 h-2.5' },
  sm: { box: 'w-6 h-6 rounded-[6px]', svg: 'w-3.5 h-3.5' },
  md: { box: 'w-9 h-9 rounded-[10px]', svg: 'w-5 h-5' },
};

/**
 * Authored minimal geometric brand marks for MTG marketplaces and references.
 * Self-contained inline SVGs so icons render crisply offline and in both light/dark themes.
 */
export function MarketLogo({ vendor, size = 'md', className = '' }) {
  const s = SIZES[size] || SIZES.md;

  if (vendor === 'tcgplayer' || vendor === 'tcg') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #2563eb 0%, #1e3a8a 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
        }}
        aria-hidden="true"
      >
        {/* Stylized geometric card-prism "T" emblem */}
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <path d="M4.5 6.2H19.5L17.4 9.7H13.7V18.8H10.1V9.7H6.6L4.5 6.2Z" fill="#ffffff" />
          <path d="M15.8 12.2L19.4 14.3L15.8 16.4V12.2Z" fill="#93c5fd" />
        </svg>
      </span>
    );
  }

  if (vendor === 'cardkingdom' || vendor === 'ck') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #0f2947 0%, #07172b 100%)',
          boxShadow: 'inset 0 1px 0 rgba(251,191,36,0.28)',
        }}
        aria-hidden="true"
      >
        {/* Royal 3-point crown emblem */}
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <path
            d="M3.8 16.8L5.2 7.8L9.6 11.4L12 6.2L14.4 11.4L18.8 7.8L20.2 16.8H3.8Z"
            fill="#f59e0b"
          />
          <rect x="4.5" y="18" width="15" height="2" rx="1" fill="#fde68a" />
        </svg>
      </span>
    );
  }

  if (vendor === 'cardmarket' || vendor === 'cm') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #0d62b0 0%, #0a3c6e 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
        }}
        aria-hidden="true"
      >
        {/* Twin exchange cards + EU gold beacon */}
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <rect x="4" y="6.5" width="9.5" height="12.5" rx="1.8" transform="rotate(-10 4 6.5)" fill="#93c5fd" opacity="0.7" />
          <rect x="9.5" y="5.2" width="10" height="13" rx="1.8" fill="#ffffff" />
          <circle cx="14.5" cy="10.2" r="2.2" fill="#0d62b0" />
          <circle cx="17.8" cy="16.5" r="1.9" fill="#facc15" />
        </svg>
      </span>
    );
  }

  if (vendor === 'cardhoarder' || vendor === 'ch') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #0f766e 0%, #0d4a46 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
        }}
        aria-hidden="true"
      >
        {/* Stacked digital diamond emblem */}
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <path d="M12 4.5L20 9.2L12 13.8L4 9.2L12 4.5Z" fill="#ccfbf1" />
          <path d="M4.6 13.2L12 17.5L19.4 13.2" stroke="#5eead4" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M6.4 16.9L12 20.1L17.6 16.9" stroke="#99f6e4" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    );
  }

  if (vendor === 'scryfall') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #523b7a 0%, #2d2045 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <path d="M12 4C8.4 6.7 6.5 10 6.5 13.5C6.5 16.8 9 19.5 12 19.5C15 19.5 17.5 16.8 17.5 13.5C17.5 10 15.6 6.7 12 4Z" stroke="#ede9fe" strokeWidth="2" />
          <path d="M12 8.2V16.2M8.8 12.2H15.2" stroke="#c4b5fd" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      </span>
    );
  }

  if (vendor === 'edhrec') {
    return (
      <span
        className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
        style={{
          background: 'linear-gradient(145deg, #273244 0%, #111827 100%)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
        }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className={s.svg} fill="none">
          <polygon points="12,4 19,8 19,16 12,20 5,16 5,8" stroke="#38bdf8" strokeWidth="2" fill="none" />
          <circle cx="12" cy="12" r="2.7" fill="#e2e8f0" />
        </svg>
      </span>
    );
  }

  // Fallback: "best" lowest combined mix
  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${s.box} ${className}`}
      style={{
        background: 'linear-gradient(145deg, #15803d 0%, #14532d 100%)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className={s.svg} fill="none">
        <path d="M6 12.5L10.2 16.7L18.2 8" stroke="#dcfce7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
