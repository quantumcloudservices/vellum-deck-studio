import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info, X } from 'lucide-react';
import { MarketLogo } from './MarketLogo.jsx';
import { formatUSD } from '../services/scryfall.js';

/**
 * Interactive portal-rendered pricing breakdown tooltip/popover.
 * Shows honest Scryfall daily snapshot totals (TCGplayer Market USD, Cardmarket real EUR trend
 * when available, illustrative Card Kingdom estimate), Low/Mid/High range bar, finish counts,
 * and an explicit note on Scryfall API limits (no fabricated last-sale prices).
 */
export function PriceBreakdownPopover({
  totalValue,
  breakdown,
  title = 'Price Breakdown',
  tone = 'default', // 'default' | 'onDark'
  className = '',
  iconClassName = 'w-3.5 h-3.5',
}) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 344 });
  const triggerRef = useRef(null);
  const popRef = useRef(null);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = Math.min(352, window.innerWidth - 24);
    let left = rect.left + rect.width / 2 - popW / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - popW - 12));
    const estH = 365;
    let top = rect.bottom + 10;
    if (top + estH > window.innerHeight - 12 && rect.top > estH + 16) {
      top = rect.top - estH - 10;
    }
    top = Math.max(12, Math.min(top, window.innerHeight - estH - 12));
    setPos({ top, left, width: popW });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setPinned(false);
      }
    };
    const onDown = (e) => {
      if (triggerRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return;
      setOpen(false);
      setPinned(false);
    };
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const {
    tcgMarket,
    eurTotal,
    eurUsdEquiv,
    eurPricedCount,
    ckEst,
    buylistEst,
    lowEst,
    midEst,
    highEst,
    foilCount,
    etchedCount,
    unpricedCount,
    pricedTotal,
  } = breakdown;

  const span = Math.max(highEst - lowEst, 0.01);
  const midPct = Math.max(6, Math.min(94, Math.round(((midEst - lowEst) / span) * 100)));
  const cmLabel = eurPricedCount > 0 ? `€${eurTotal.toFixed(2)}` : null;

  const triggerTone =
    tone === 'onDark'
      ? 'text-white/95 hover:text-white underline decoration-dotted decoration-white/55 underline-offset-4'
      : 'text-[var(--ink)] hover:opacity-80 underline decoration-dotted decoration-[var(--line-strong)] underline-offset-4';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={() => {
          updatePosition();
          setOpen(true);
        }}
        onMouseLeave={() => {
          if (!pinned) setOpen(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          updatePosition();
          if (pinned) {
            setPinned(false);
            setOpen(false);
          } else {
            setPinned(true);
            setOpen(true);
          }
        }}
        className={`inline-flex items-center gap-1.5 font-mono-num cursor-pointer transition-all ${triggerTone} ${className}`}
        aria-expanded={open}
        aria-label={`${title}: ${formatUSD(totalValue)}`}
      >
        <span>{formatUSD(totalValue)}</span>
        <Info className={`${iconClassName} opacity-70 shrink-0`} />
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => {
              if (!pinned) setOpen(false);
            }}
            role="dialog"
            aria-label={title}
            className="animate-modal fixed z-[140] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-solid)] text-[var(--ink)] p-4 space-y-3.5"
            style={{
              top: pos.top,
              left: pos.left,
              width: pos.width,
              boxShadow: 'var(--shadow-float)',
            }}
          >
            <div className="flex items-start justify-between gap-2 border-b border-[var(--line)] pb-2.5">
              <div>
                <div className="text-[13.5px] font-semibold tracking-[-0.015em]">
                  {title}
                </div>
                <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  Based on Scryfall daily snapshot · exact prints
                </div>
              </div>
              {pinned && (
                <button
                  type="button"
                  onClick={() => {
                    setPinned(false);
                    setOpen(false);
                  }}
                  className="p-1 rounded-full hover:bg-[var(--surface-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
                  aria-label="Close breakdown"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Low / Mid / High Market Estimate Range */}
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2 font-mono-num text-center">
                <div className="p-2 rounded-xl bg-[var(--positive-soft)]/55">
                  <div className="text-[9.5px] uppercase tracking-[0.05em] text-[var(--positive)] font-medium">
                    Low Est.
                  </div>
                  <div className="text-[13px] font-semibold text-[var(--ink)] mt-0.5">
                    {formatUSD(lowEst)}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--surface-subtle)]">
                  <div className="text-[9.5px] uppercase tracking-[0.05em] text-[var(--ink-secondary)] font-medium">
                    Mid (Src)
                  </div>
                  <div className="text-[13px] font-semibold text-[var(--ink)] mt-0.5">
                    {formatUSD(midEst)}
                  </div>
                </div>
                <div className="p-2 rounded-xl bg-[var(--warning-soft)]/60">
                  <div className="text-[9.5px] uppercase tracking-[0.05em] text-[var(--warning)] font-medium">
                    High Est.
                  </div>
                  <div className="text-[13px] font-semibold text-[var(--ink)] mt-0.5">
                    {formatUSD(highEst)}
                  </div>
                </div>
              </div>
              <div className="relative h-1.5 w-full rounded-full bg-[var(--line)] overflow-visible" aria-hidden="true">
                <div
                  className="h-full w-full rounded-full opacity-80"
                  style={{
                    background: 'linear-gradient(90deg, var(--positive) 0%, var(--ink-secondary) 50%, var(--warning) 100%)',
                  }}
                />
                <span
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[var(--ink)] ring-2 ring-[var(--surface-solid)]"
                  style={{ left: `${midPct}%` }}
                />
              </div>
            </div>

            {/* Per-Market Breakdown */}
            <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)] text-[12px]">
              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MarketLogo vendor="tcgplayer" size="sm" />
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink)] leading-tight">TCGplayer</div>
                    <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                      Scryfall USD Market (displayed source)
                    </div>
                  </div>
                </div>
                <span className="font-mono-num font-semibold text-[var(--ink)] shrink-0">
                  {formatUSD(tcgMarket)}
                </span>
              </div>

              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MarketLogo vendor="cardmarket" size="sm" />
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink)] leading-tight">Cardmarket</div>
                    <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                      {cmLabel
                        ? `EU Trend (${eurPricedCount}/${pricedTotal} priced · ${cmLabel})`
                        : 'Illustrative EU equiv. (×0.91 est.)'}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num font-semibold text-[var(--ink)] shrink-0">
                  {formatUSD(eurUsdEquiv)}
                </span>
              </div>

              <div className="py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MarketLogo vendor="cardkingdom" size="sm" />
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--ink)] leading-tight">Card Kingdom</div>
                    <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                      Illustrative retail est. (×1.12)
                    </div>
                  </div>
                </div>
                <span className="font-mono-num font-semibold text-[var(--ink)] shrink-0">
                  {formatUSD(ckEst)}
                </span>
              </div>
            </div>

            {/* Mix & Honest Availability Notice */}
            <div className="space-y-1.5 text-[10.5px] text-[var(--ink-muted)] leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-x-2 font-mono-num text-[var(--ink-secondary)]">
                <span>
                  {foilCount > 0 ? `${foilCount} Foil` : '0 Foil'}
                  {etchedCount > 0 ? ` · ${etchedCount} Etched` : ''}
                  {unpricedCount > 0 ? ` · ${unpricedCount} unpriced` : ''}
                </span>
                <span>Buylist ~{formatUSD(buylistEst)}</span>
              </div>
              <p>
                Scryfall&rsquo;s free API provides daily <strong className="text-[var(--ink-secondary)]">TCGplayer Market</strong> &amp; <strong className="text-[var(--ink-secondary)]">Cardmarket Trend</strong> snapshots only. Live per-card Low/High and <strong className="text-[var(--ink-secondary)]">last reported sale</strong> prices aren&rsquo;t available without partner marketplace APIs.
              </p>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
