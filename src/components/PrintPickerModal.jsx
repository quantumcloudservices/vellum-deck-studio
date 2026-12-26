import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, Check, Sparkles } from 'lucide-react';
import {
  fetchCardPrints,
  formatUSD,
  getPrintTreatmentLabel,
} from '../services/scryfall.js';

function matchesFinishFilter(print, finishMode) {
  const finishes = Array.isArray(print?.finishes) ? print.finishes : [];
  if (finishes.length === 0) {
    // Fallback when finishes metadata isn't present on an older cached entry
    if (finishMode === 'foil') return Boolean(print?.usdFoil);
    if (finishMode === 'etched') return Boolean(print?.frameEffects?.includes('etched'));
    return true;
  }
  if (finishMode === 'foil') return finishes.includes('foil');
  if (finishMode === 'etched') return finishes.includes('etched');
  return finishes.includes('nonfoil');
}

function matchesTreatmentFilter(print, treatmentFilter) {
  if (treatmentFilter === 'all') return true;
  const label = getPrintTreatmentLabel(print).toLowerCase();
  if (treatmentFilter === 'regular') return label === '';
  if (treatmentFilter === 'alt') return label !== '';
  return label === treatmentFilter;
}

export function PrintPickerModal({
  cardName,
  currentSet = '',
  currentCollectorNumber = '',
  currentFoil = false,
  confirmLabel = '',
  onClose,
  onSelectPrint,
}) {
  const [prints, setPrints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'budget'
  const [setFilter, setSetFilter] = useState('all'); // 'all' | SET_CODE
  const [treatmentFilter, setTreatmentFilter] = useState('all'); // 'all' | 'regular' | 'alt' | 'borderless' | 'showcase' | 'extended' | 'retro' | 'etched' | 'inverted'
  const [finishFilter, setFinishFilter] = useState(currentFoil ? 'foil' : 'nonfoil'); // 'nonfoil' | 'foil' | 'etched'

  useEffect(() => {
    if (!cardName) return;
    let cancelled = false;
    setLoading(true);
    setSortBy('newest');
    setSetFilter('all');
    setTreatmentFilter('all');
    setFinishFilter(currentFoil ? 'foil' : 'nonfoil');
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

  const setOptions = useMemo(() => {
    const map = new Map();
    for (const p of prints) {
      if (!p.set) continue;
      const prev = map.get(p.set);
      if (prev) prev.count += 1;
      else map.set(p.set, { code: p.set, name: p.setName || p.set, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [prints]);

  const availableTreatments = useMemo(() => {
    const found = new Set();
    for (const p of prints) {
      const label = getPrintTreatmentLabel(p).toLowerCase();
      if (label) found.add(label);
    }
    return Array.from(found).sort();
  }, [prints]);

  const hasEtched = useMemo(
    () => prints.some((p) => p.finishes?.includes('etched') || p.frameEffects?.includes('etched')),
    [prints]
  );

  const visible = useMemo(() => {
    let list = prints.filter((p) => {
      if (setFilter !== 'all' && p.set !== setFilter) return false;
      if (!matchesTreatmentFilter(p, treatmentFilter)) return false;
      if (!matchesFinishFilter(p, finishFilter)) return false;
      return true;
    });
    if (sortBy === 'budget') {
      list = [...list].sort((a, b) => {
        const pa = finishFilter === 'nonfoil' ? (a.usd ?? 9999) : (a.usdFoil ?? a.usd ?? 9999);
        const pb = finishFilter === 'nonfoil' ? (b.usd ?? 9999) : (b.usdFoil ?? b.usd ?? 9999);
        return pa - pb;
      });
    }
    return list;
  }, [prints, setFilter, treatmentFilter, finishFilter, sortBy]);

  if (!cardName) return null;

  const isFoilSave = finishFilter === 'foil' || finishFilter === 'etched';

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center px-4 py-6 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Choose printing for ${cardName}`}
    >
      <div
        className="animate-modal w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                Select Printing · {cardName}
              </h2>
              <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
                {loading
                  ? 'Loading editions from Scryfall…'
                  : `Showing ${visible.length} of ${prints.length} printings${confirmLabel ? ` · ${confirmLabel}` : ''}`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
              aria-label="Close print picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Filter Bar: Finish + Set + Treatment + Sort */}
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
              {[
                ['nonfoil', 'Non-Foil'],
                ['foil', 'Foil'],
                ...(hasEtched ? [['etched', 'Etched']] : []),
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFinishFilter(k)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                    finishFilter === k
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {k !== 'nonfoil' && <Sparkles className="w-3 h-3" />}
                  {label}
                </button>
              ))}
            </div>

            <select
              value={setFilter}
              onChange={(e) => setSetFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[11.5px] max-w-[210px] cursor-pointer"
              aria-label="Filter by set"
            >
              <option value="all">All Sets ({setOptions.length})</option>
              {setOptions.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} · {s.name} ({s.count})
                </option>
              ))}
            </select>

            <select
              value={treatmentFilter}
              onChange={(e) => setTreatmentFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-full bg-[var(--bg)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer capitalize"
              aria-label="Filter by print type"
            >
              <option value="all">All Print Types</option>
              <option value="regular">Regular Frame</option>
              <option value="alt">Any Alt Art</option>
              {availableTreatments.map((tr) => (
                <option key={tr} value={tr}>
                  {tr[0].toUpperCase() + tr.slice(1)}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 ml-auto">
              {[
                ['newest', 'Newest'],
                ['budget', 'Lowest Price'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setSortBy(k)}
                  className={`px-2.5 py-1 rounded-full font-medium cursor-pointer transition-colors ${
                    sortBy === k
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-[var(--ink-muted)]">
              <Loader2 className="w-6 h-6 animate-spin" />
              <span className="text-[13px]">Fetching alternate arts &amp; editions…</span>
            </div>
          ) : visible.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="text-[13.5px] text-[var(--ink-muted)]">
                No printings match your selected Set / Print Type / Finish filters.
              </div>
              <button
                type="button"
                onClick={() => {
                  setSetFilter('all');
                  setTreatmentFilter('all');
                  setFinishFilter('nonfoil');
                }}
                className="px-3.5 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {visible.map((p) => {
                const isSelected =
                  String(p.set || '').toUpperCase() === String(currentSet || '').toUpperCase() &&
                  String(p.collectorNumber) === String(currentCollectorNumber);
                const treatment = getPrintTreatmentLabel(p);
                const price = finishFilter === 'nonfoil' ? p.usd : (p.usdFoil ?? p.usd);
                return (
                  <button
                    type="button"
                    key={`${p.set}-${p.collectorNumber}`}
                    onClick={() => {
                      onSelectPrint(p, isFoilSave, finishFilter);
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
                      {isFoilSave && <div className="foil-overlay" />}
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
                      <div className="flex items-center gap-1 flex-wrap mt-0.5">
                        <span className="inline-block font-mono-num text-[9px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                          {finishFilter === 'etched' ? 'Etched' : isFoilSave ? 'Foil' : 'Non-Foil'}
                        </span>
                        {treatment && (
                          <span className="inline-block font-mono-num text-[9px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--ink)]">
                            {treatment}
                          </span>
                        )}
                      </div>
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
