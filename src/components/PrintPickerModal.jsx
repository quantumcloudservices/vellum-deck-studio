import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, Check, Sparkles } from 'lucide-react';
import {
  fetchCardPrints,
  formatUSD,
  getPrintTreatmentLabel,
} from '../services/scryfall.js';

export function PrintPickerModal({
  cardName,
  currentSet = '',
  currentCollectorNumber = '',
  currentFoil = false,
  onClose,
  onSelectPrint,
}) {
  const [prints, setPrints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'special' | 'budget'
  const [showFoil, setShowFoil] = useState(Boolean(currentFoil));

  useEffect(() => {
    if (!cardName) return;
    let cancelled = false;
    setLoading(true);
    setFilter('all');
    setShowFoil(Boolean(currentFoil));
    fetchCardPrints(cardName).then((list) => {
      if (cancelled) return;
      setPrints(list);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [cardName, currentFoil]);

  useEffect(() => {
    if (!cardName) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cardName, onClose]);

  const visible = useMemo(() => {
    let list = [...prints];
    if (filter === 'special') {
      list = list.filter((p) => getPrintTreatmentLabel(p) !== '');
    } else if (filter === 'budget') {
      list.sort((a, b) => (a.usd ?? 9999) - (b.usd ?? 9999));
    }
    return list;
  }, [prints, filter]);

  if (!cardName) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center px-4 py-6 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Choose printing for ${cardName}`}
    >
      <div
        className="animate-modal w-full max-w-4xl max-h-[86vh] rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
              Select Printing · {cardName}
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
              {loading ? 'Loading editions from Scryfall…' : `${prints.length} printings found`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[11.5px]">
              {[
                ['all', 'Newest'],
                ['special', 'Alt Art'],
                ['budget', 'Lowest Price'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setFilter(k)}
                  className={`px-2.5 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                    filter === k
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setShowFoil((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11.5px] font-medium border cursor-pointer transition-colors ${
                showFoil
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--ink-secondary)]'
              }`}
              title="Toggle saving as Foil or Non-Foil"
            >
              <Sparkles className="w-3 h-3" />
              {showFoil ? 'Foil' : 'Non-Foil'}
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Close print picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-[var(--ink-muted)]">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-[13px]">Fetching alternate arts & editions…</span>
            </div>
          ) : visible.length === 0 ? (
            <div className="py-16 text-center text-[13.5px] text-[var(--ink-muted)]">
              {filter === 'special'
                ? 'No borderless/showcase/extended printings found. Switch to Newest.'
                : 'No printings found for this card.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {visible.map((p) => {
                const isSelected =
                  p.set === currentSet &&
                  String(p.collectorNumber) === String(currentCollectorNumber);
                const treatment = getPrintTreatmentLabel(p);
                const price = showFoil ? p.usdFoil : p.usd;
                return (
                  <button
                    key={`${p.set}-${p.collectorNumber}`}
                    onClick={() => {
                      onSelectPrint(p, showFoil);
                      onClose();
                    }}
                    className={`group text-left rounded-xl border p-2 transition-all cursor-pointer flex flex-col ${
                      isSelected
                        ? 'border-[var(--ink)] ring-1 ring-[var(--ink)] bg-[var(--surface-subtle)]/60'
                        : 'border-[var(--line)] hover:border-[var(--line-strong)] hover:bg-[var(--surface-subtle)]/35'
                    }`}
                  >
                    <div className="relative aspect-[63/88] rounded-lg overflow-hidden bg-[var(--surface-subtle)]">
                      <img
                        src={p.imageNormal || p.imageSmall}
                        alt={`${p.name} (${p.set})`}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {showFoil && <div className="foil-overlay" />}
                      {isSelected && (
                        <div className="absolute top-2 right-2 w-6 h-6 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm">
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      )}
                    </div>
                    <div className="mt-2 px-0.5 space-y-0.5">
                      <div className="text-[12px] font-medium text-[var(--ink)] truncate">
                        {p.setName || p.set}
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--ink-muted)]">
                        <span className="truncate">
                          {p.set} #{p.collectorNumber}
                        </span>
                        <span className="text-[var(--ink)] font-medium shrink-0 ml-1">
                          {price ? formatUSD(price) : '—'}
                        </span>
                      </div>
                      {treatment && (
                        <span className="inline-block font-mono-num text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-secondary)] mt-0.5">
                          {treatment}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
