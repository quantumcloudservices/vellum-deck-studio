import React from 'react';
import { Skull, Ban } from 'lucide-react';
import { CardArtwork } from '../CardArtwork.jsx';
import { ManaCost, ManaPip } from '../ManaSymbols.jsx';
import { parseAlternateCosts } from '../../services/cardActions.js';

export function CardBack({ className = '', label = null }) {
  return (
    <div
      className={`rounded-[6px] border border-white/15 bg-gradient-to-br from-[#23293a] via-[#171b27] to-[#2c2238] flex items-center justify-center relative overflow-hidden ${className}`}
      style={{ boxShadow: '0 2px 8px rgba(0,0,0,0.28)' }}
    >
      <div className="w-[74%] h-[78%] rounded-[4px] border border-white/12 flex items-center justify-center">
        {label !== null ? (
          <span className="font-mono-num text-[11px] font-semibold text-white/90">{label}</span>
        ) : (
          <div className="w-2.5 h-2.5 rotate-45 border border-white/30" />
        )}
      </div>
    </div>
  );
}

// Muted MTG-themed playmat palettes keyed by deck color identity (never harsh/neon green)
export function getPlaymatTheme(colors = []) {
  const key = [...new Set((colors || []).map((c) => String(c).toUpperCase()))]
    .sort()
    .join('');
  const MAP = {
    BU: { name: 'Dimir', c1: 'rgba(72,126,186,0.20)', c2: 'rgba(116,84,158,0.18)', stroke: '#8fb4dc' },
    GR: { name: 'Gruul', c1: 'rgba(184,82,58,0.18)', c2: 'rgba(166,130,68,0.15)', stroke: '#d89b6e' },
    UW: { name: 'Azorius', c1: 'rgba(92,138,196,0.18)', c2: 'rgba(202,178,118,0.14)', stroke: '#b8cbe2' },
    BW: { name: 'Orzhov', c1: 'rgba(201,179,134,0.16)', c2: 'rgba(112,86,128,0.18)', stroke: '#d8c7a2' },
    BR: { name: 'Rakdos', c1: 'rgba(182,70,60,0.20)', c2: 'rgba(104,74,112,0.16)', stroke: '#cf7d72' },
    RU: { name: 'Izzet', c1: 'rgba(74,132,202,0.19)', c2: 'rgba(196,96,68,0.16)', stroke: '#9ab9df' },
    GW: { name: 'Selesnya', c1: 'rgba(202,182,124,0.16)', c2: 'rgba(128,142,102,0.13)', stroke: '#d4c99e' },
    BG: { name: 'Golgari', c1: 'rgba(118,88,136,0.18)', c2: 'rgba(124,112,78,0.14)', stroke: '#b6a0c2' },
    RW: { name: 'Boros', c1: 'rgba(194,86,62,0.18)', c2: 'rgba(206,180,122,0.14)', stroke: '#dfb08c' },
    GU: { name: 'Simic', c1: 'rgba(76,128,182,0.18)', c2: 'rgba(104,132,126,0.14)', stroke: '#8cb8cc' },
    W: { name: 'Plains', c1: 'rgba(208,188,136,0.16)', c2: 'rgba(162,148,118,0.10)', stroke: '#dfd2b0' },
    U: { name: 'Island', c1: 'rgba(68,124,192,0.20)', c2: 'rgba(92,102,148,0.14)', stroke: '#88b4e2' },
    B: { name: 'Swamp', c1: 'rgba(112,82,146,0.20)', c2: 'rgba(58,48,68,0.22)', stroke: '#b299cc' },
    R: { name: 'Mountain', c1: 'rgba(192,74,56,0.20)', c2: 'rgba(156,96,52,0.14)', stroke: '#de8d78' },
    G: { name: 'Forest', c1: 'rgba(116,136,104,0.15)', c2: 'rgba(152,134,88,0.12)', stroke: '#b8bfa2' },
  };
  if (MAP[key]) return MAP[key];
  if (colors?.length >= 3) {
    return {
      name: 'Multicolor',
      c1: 'rgba(196,172,116,0.16)',
      c2: 'rgba(102,94,142,0.15)',
      stroke: '#d8c599',
    };
  }
  return {
    name: 'Eldrazi',
    c1: 'rgba(182,174,158,0.13)',
    c2: 'rgba(92,86,98,0.14)',
    stroke: '#c6bea8',
  };
}

export function PlaymatWatermark({ color = '#d6c49e', mirrored = false }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 240 240"
      className={`pointer-events-none select-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[210px] h-[210px] xl:w-[250px] xl:h-[250px] opacity-[0.065] ${
        mirrored ? 'rotate-180' : ''
      }`}
    >
      <circle cx="120" cy="120" r="102" fill="none" stroke={color} strokeWidth="1.2" />
      <circle cx="120" cy="120" r="88" fill="none" stroke={color} strokeWidth="0.7" strokeDasharray="3 5" />
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = ((deg - 90) * Math.PI) / 180;
        const cx = 120 + Math.cos(rad) * 72;
        const cy = 120 + Math.sin(rad) * 72;
        return <circle key={deg} cx={cx} cy={cy} r="6.5" fill="none" stroke={color} strokeWidth="1.1" />;
      })}
      <path
        d="M120 34 L132 104 L182 120 L132 136 L120 206 L108 136 L58 120 L108 104 Z"
        fill="none"
        stroke={color}
        strokeWidth="1.1"
      />
      <polygon points="120,92 134,120 120,148 106,120" fill="none" stroke={color} strokeWidth="1" />
    </svg>
  );
}

export function ManaRequirementPips({ check, manaCost = '', playable = false }) {
  if (!check) return null;
  if (check.shortfallLabel === 'Opp turn') {
    return (
      <span className="font-mono-num text-[8px] uppercase tracking-[0.04em] text-white/90">
        Opp turn
      </span>
    );
  }
  if (check.isLand) {
    return (
      <span className="font-mono-num text-[8px] uppercase tracking-[0.04em] text-white">
        {playable ? 'Land' : 'Used'}
      </span>
    );
  }
  if (playable) {
    return manaCost ? (
      <ManaCost cost={manaCost} size="xs" className="justify-center scale-[0.82] origin-center -my-0.5" />
    ) : (
      <span className="font-mono-num text-[8px] text-[#74ba95] font-semibold">Free</span>
    );
  }
  const tokens = [];
  if ((check.genericShort || 0) > 0) tokens.push(String(check.genericShort));
  for (const p of check.missingPips || []) {
    tokens.push(p.split('/')[0]);
  }
  if (!tokens.length) {
    return (
      <span className="font-mono-num text-[8px] text-white/90 truncate">
        {check.shortfallLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center gap-0.5">
      {tokens.slice(0, 5).map((sym, i) => (
        <ManaPip key={`${sym}-${i}`} symbol={sym} size="xs" className="!w-[13px] !h-[13px] !text-[8px]" />
      ))}
    </span>
  );
}

export function ZoneRail({
  side,
  state,
  isCommander,
  strictRules,
  getCard,
  getManaCheck,
  onCastCommander,
  onCastAlternate,
  onDraw,
  drawLocked = false,
  drawTitle = 'Click to draw a card',
  onOpenZone,
  onShowHover,
  onMoveHover,
  onHideHover,
}) {
  const isOpp = side !== 'player';
  const topGrave = state.graveyard?.[0];
  const topExile = state.exile?.[0];
  const cmdr = state.commandZone?.[0];
  const cmdrCard = cmdr ? getCard(cmdr.name) : null;
  const cmdrCheck =
    !isOpp && cmdr && getManaCheck ? getManaCheck(cmdr, state.cmdrTax) : null;
  const cmdrAffordable = !isOpp ? !strictRules || cmdrCheck?.playable : false;
  const cmdrNinjutsu =
    !isOpp && cmdrCard
      ? parseAlternateCosts(cmdrCard).find((a) => a.kind === 'commander_ninjutsu')
      : null;
  const libCount = state.libraryCount ?? state.library?.length ?? 0;

  return (
    <div className="hidden md:flex flex-col items-center justify-center gap-2 w-[118px] shrink-0 pl-2.5 border-l border-[var(--line)]/70">
      {isCommander && (
        <div
          className="w-full flex flex-col items-center gap-0.5"
          onMouseEnter={(e) => cmdr && onShowHover(e, cmdr.name, { foil: true })}
          onMouseMove={onMoveHover}
          onMouseLeave={onHideHover}
        >
          <span className="font-mono-num text-[8.5px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            Cmdr {state.cmdrTax > 0 ? `+${state.cmdrTax}` : ''}
          </span>
          {cmdr ? (
            <button
              type="button"
              onClick={() => !isOpp && onCastCommander?.(cmdr)}
              className={`relative w-[68px] xl:w-[78px] aspect-[63/88] rounded-[7px] overflow-hidden border transition-all duration-150 ${
                !isOpp
                  ? cmdrAffordable
                    ? 'ring-2 ring-[var(--positive)] cursor-pointer hover:scale-110 hover:ring-[#e0d2b5]'
                    : 'border-[var(--line-strong)] opacity-70 hover:opacity-100 hover:scale-105 cursor-pointer'
                  : 'border-[var(--line-strong)] hover:scale-105 hover:ring-2 hover:ring-[#e0d2b5]/80 cursor-default'
              }`}
              title={
                !isOpp
                  ? cmdrAffordable
                    ? `Cast ${cmdr.name}`
                    : `${cmdr.name} — ${cmdrCheck?.shortfallLabel}`
                  : `${cmdr.name} (Opponent Commander)`
              }
            >
              <CardArtwork card={cmdrCard} foil className="w-full h-full" />
            </button>
          ) : (
            <div className="w-[54px] h-[30px] rounded-[6px] border border-dashed border-[var(--line-strong)] flex items-center justify-center font-mono-num text-[8.5px] text-[var(--ink-muted)]">
              In Play
            </div>
          )}
          {!isOpp && cmdr && (
            <div className="flex flex-col items-center gap-0.5 max-w-[100px]">
              {cmdrCard?.manaCost && (
                <div className="flex items-center justify-center gap-1 flex-wrap">
                  <ManaCost cost={cmdrCard.manaCost} size="xs" className="scale-[0.82] origin-center" />
                  {state.cmdrTax > 0 && (
                    <span className="font-mono-num text-[8.5px] font-semibold text-[var(--warning)]">
                      +{state.cmdrTax}
                    </span>
                  )}
                </div>
              )}
              {cmdrAffordable ? (
                <span className="font-mono-num text-[8.5px] font-semibold text-[var(--positive)]">
                  Ready
                </span>
              ) : (
                <div className="inline-flex items-center justify-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[var(--danger-soft)] border border-[var(--danger)]/30">
                  <span className="font-mono-num text-[8px] text-[var(--danger)] mr-0.5">Need</span>
                  <ManaRequirementPips check={cmdrCheck} manaCost={cmdrCard?.manaCost} playable={false} />
                </div>
              )}
              {cmdrNinjutsu && onCastAlternate && (
                <button
                  type="button"
                  onClick={() => onCastAlternate(cmdr, cmdrNinjutsu)}
                  className="mt-0.5 px-1.5 py-0.5 rounded bg-[#d8a962] text-[#120f0d] font-mono-num text-[7.5px] font-bold hover:opacity-90 cursor-pointer"
                  title={`${cmdrNinjutsu.label} ${cmdrNinjutsu.cost} — ${cmdrNinjutsu.note}`}
                >
                  Ninjutsu {cmdrNinjutsu.cost}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-1.5 w-full items-center justify-items-center">
        <button
          type="button"
          onClick={() => !isOpp && onDraw?.()}
          className={`flex items-center gap-1.5 w-full px-1.5 py-1 rounded-lg border transition-colors ${
            !isOpp
              ? drawLocked
                ? 'border-[var(--line)] bg-[var(--surface)]/45 opacity-65 cursor-not-allowed'
                : 'border-[var(--line)] bg-[var(--surface)]/80 hover:border-[var(--line-strong)] cursor-pointer'
              : 'border-[var(--line)] bg-[var(--surface)]/80 cursor-default'
          }`}
          title={!isOpp ? drawTitle : 'Opponent library'}
        >
          <CardBack className="w-5 h-7 shrink-0" />
          <div className="text-left leading-none min-w-0">
            <div className="font-mono-num text-[8px] uppercase text-[var(--ink-muted)]">Lib</div>
            <div className="font-mono-num text-[11px] font-semibold text-[var(--ink)]">{libCount}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenZone?.(isOpp ? 'bot_graveyard' : 'graveyard')}
          onMouseEnter={(e) => topGrave && onShowHover(e, topGrave.name)}
          onMouseMove={onMoveHover}
          onMouseLeave={onHideHover}
          className="flex items-center gap-1.5 w-full px-1.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)]/80 hover:border-[var(--line-strong)] transition-colors cursor-pointer"
          title={isOpp ? 'Inspect opponent graveyard' : 'Inspect graveyard'}
        >
          <div className="w-5 h-7 rounded-[3px] overflow-hidden border border-[var(--line-strong)] shrink-0 bg-[var(--bg)] flex items-center justify-center">
            {topGrave ? (
              <CardArtwork card={getCard(topGrave.name)} variant="thumb" className="w-full h-full opacity-85" />
            ) : (
              <Skull className="w-2.5 h-2.5 text-[var(--ink-muted)]" />
            )}
          </div>
          <div className="text-left leading-none min-w-0">
            <div className="font-mono-num text-[8px] uppercase text-[var(--ink-muted)]">GY</div>
            <div className="font-mono-num text-[11px] font-semibold text-[var(--ink)]">
              {state.graveyard?.length || 0}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onOpenZone?.(isOpp ? 'bot_exile' : 'exile')}
          onMouseEnter={(e) => topExile && onShowHover(e, topExile.name)}
          onMouseMove={onMoveHover}
          onMouseLeave={onHideHover}
          className="flex items-center gap-1.5 w-full px-1.5 py-1 rounded-lg border border-dashed border-[var(--line-strong)] bg-[var(--bg)]/55 hover:border-[var(--ink)] transition-colors cursor-pointer"
          title={isOpp ? 'Inspect opponent exile' : 'Inspect exile'}
        >
          <div className="w-5 h-7 rounded-[3px] overflow-hidden border border-dashed border-[var(--line-strong)] shrink-0 bg-[var(--bg)] flex items-center justify-center">
            {topExile ? (
              <CardArtwork card={getCard(topExile.name)} variant="thumb" className="w-full h-full opacity-65 grayscale" />
            ) : (
              <Ban className="w-2.5 h-2.5 text-[var(--ink-muted)]" />
            )}
          </div>
          <div className="text-left leading-none min-w-0">
            <div className="font-mono-num text-[8px] uppercase text-[var(--ink-muted)]">Exl</div>
            <div className="font-mono-num text-[11px] font-semibold text-[var(--ink)]">
              {state.exile?.length || 0}
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
