import React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { CardArtwork } from './CardArtwork.jsx';
import { ManaCost } from './ManaSymbols.jsx';
import { formatUSD } from '../services/scryfall.js';

/**
 * Floating card image snapshot shown on desktop hover (pointer-events-none)
 * or compact tap-to-dismiss preview when `pinned` is true (mobile/touch safe).
 */
export function CardHoverPreview({ preview, onDismiss }) {
  if (!preview) return null;
  const { card, name, foil = false, x = 0, y = 0, pinned = false } = preview;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const isTouchSmall =
    typeof window !== 'undefined' &&
    (vw < 768 || window.matchMedia?.('(pointer: coarse)').matches);

  // Never show sticky hover-only snapshots on touch phones
  if (isTouchSmall && !pinned) return null;

  const displayCard = card || { name: name || 'Card' };
  const unitPrice = foil
    ? displayCard.usdFoil ?? (displayCard.usd ? displayCard.usd * 1.65 : null)
    : displayCard.usd ?? null;

  // Compact, easily dismissible centered card sheet for mobile / pinned previews
  if (pinned || isTouchSmall) {
    return createPortal(
      <div
        className="fixed inset-0 z-[130] flex items-center justify-center p-5 bg-black/62 backdrop-blur-[3px]"
        onClick={onDismiss}
        role="dialog"
        aria-label={displayCard.name || name}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-modal relative w-[272px] max-w-[82vw] rounded-2xl border border-[#e0d2b5]/45 bg-[var(--surface)] p-3 space-y-2.5"
          style={{ boxShadow: '0 24px 60px rgba(0,0,0,0.62)' }}
        >
          <button
            type="button"
            onClick={onDismiss}
            className="absolute -top-2.5 -right-2.5 z-10 w-7 h-7 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-md cursor-pointer"
            aria-label="Close card preview"
          >
            <X className="w-3.5 h-3.5" />
          </button>
          <div className="aspect-[63/88] rounded-[11px] overflow-hidden border border-[var(--line-strong)] bg-[var(--bg)]">
            <CardArtwork
              key={displayCard.imageNormal || displayCard.name}
              card={displayCard}
              foil={foil}
              loading="eager"
              className="w-full h-full"
            />
          </div>
          <div className="px-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
                {displayCard.name || name}
              </span>
              {displayCard.manaCost && <ManaCost cost={displayCard.manaCost} size="xs" />}
            </div>
            {displayCard.typeLine && (
              <div className="text-[10.5px] font-medium text-[var(--ink-secondary)] truncate">
                {displayCard.typeLine}
              </div>
            )}
            {displayCard.oracleText && (
              <div className="text-[11px] leading-[1.38] text-[var(--ink-secondary)] max-h-[120px] overflow-y-auto whitespace-pre-line border-t border-[var(--line)] pt-1.5">
                {displayCard.oracleText}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num text-[var(--ink-muted)] pt-0.5">
              <span className="truncate">
                {displayCard.set
                  ? `${displayCard.set}${displayCard.collectorNumber ? ` #${displayCard.collectorNumber}` : ''}`
                  : ''}
                {displayCard.power !== null && displayCard.power !== undefined && displayCard.toughness !== null && displayCard.toughness !== undefined
                  ? `${displayCard.set ? ' · ' : ''}${displayCard.power}/${displayCard.toughness}`
                  : displayCard.loyalty
                  ? `${displayCard.set ? ' · ' : ''}Loyalty ${displayCard.loyalty}`
                  : ''}
              </span>
              {unitPrice !== null && (
                <span className="text-[var(--ink)] font-medium shrink-0">
                  {formatUSD(unitPrice)}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // Desktop cursor-following enlarged hover snapshot with crisp rules text readout
  const width = vw >= 1600 ? 344 : vw >= 1280 ? 320 : 284;
  const hasOracle = Boolean(displayCard.oracleText && displayCard.oracleText.trim());
  const estHeight = Math.round(width * (88 / 63)) + (hasOracle ? 156 : 72);
  let left = x + 24;
  if (left + width > vw - 16) left = Math.max(12, x - width - 24);
  let top = y - Math.round(estHeight * 0.45);
  if (top + estHeight > vh - 16) top = Math.max(12, vh - estHeight - 16);
  if (top < 12) top = 12;

  return createPortal(
    <div
      className="fixed z-[155] pointer-events-none select-none transition-transform duration-75"
      style={{ left, top, width }}
    >
      <div
        className="rounded-2xl border border-[#e0d2b5]/55 bg-[var(--surface)]/97 backdrop-blur-md p-2.5 space-y-2"
        style={{ boxShadow: '0 22px 64px rgba(0,0,0,0.68), 0 0 0 1px rgba(224,210,181,0.18)' }}
      >
        <div className="aspect-[63/88] rounded-[11px] overflow-hidden border border-[var(--line-strong)] bg-[var(--bg)]">
          <CardArtwork
            key={displayCard.imageNormal || displayCard.name}
            card={displayCard}
            foil={foil}
            loading="eager"
            className="w-full h-full"
          />
        </div>
        <div className="px-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13.5px] font-semibold text-[var(--ink)] truncate">
              {displayCard.name || name}
            </span>
            {displayCard.manaCost && <ManaCost cost={displayCard.manaCost} size="xs" />}
          </div>
          {displayCard.typeLine && (
            <div className="text-[10.5px] font-medium text-[var(--ink-secondary)] truncate">
              {displayCard.typeLine}
            </div>
          )}
          {hasOracle && (
            <div className="text-[11px] leading-[1.36] text-[var(--ink)]/92 max-h-[126px] overflow-hidden whitespace-pre-line border-t border-[var(--line)] pt-1.5">
              {displayCard.oracleText}
            </div>
          )}
          <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono-num text-[var(--ink-muted)] pt-0.5">
            <span className="truncate">
              {displayCard.set
                ? `${displayCard.set}${displayCard.collectorNumber ? ` #${displayCard.collectorNumber}` : ''}`
                : 'Unresolved'}
              {displayCard.power !== null && displayCard.power !== undefined && displayCard.toughness !== null && displayCard.toughness !== undefined
                ? ` · ${displayCard.power}/${displayCard.toughness}`
                : displayCard.loyalty
                ? ` · Loyalty ${displayCard.loyalty}`
                : ''}
            </span>
            {unitPrice !== null && (
              <span className="text-[var(--ink)] font-semibold shrink-0">
                {formatUSD(unitPrice)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
