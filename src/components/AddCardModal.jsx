import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Sparkles, Plus, Loader2, SlidersHorizontal, RotateCcw, Lock, ShoppingBag, Check, PackageCheck } from 'lucide-react';
import {
  buildScryfallFilterQuery,
  CARD_TYPE_FILTERS,
  cardMatchesLocalFilters,
  CURATED_STAPLE_NAMES,
  fetchCuratedStaples,
  formatUSD,
  getPrintTreatmentLabel,
  MECHANIC_FILTERS,
  searchScryfallCards,
} from '../services/scryfall.js';
import { CardArtwork } from './CardArtwork.jsx';
import { CardHoverPreview } from './CardHoverPreview.jsx';
import { ManaCost, ManaPip } from './ManaSymbols.jsx';
import { PrintPickerModal } from './PrintPickerModal.jsx';

const MANA_CODES = ['W', 'U', 'B', 'R', 'G', 'C'];

function buildLocalStapleFallback(catalogCards = []) {
  const map = new Map();
  for (const c of catalogCards) {
    if (c?.name && !map.has(c.name.toLowerCase())) map.set(c.name.toLowerCase(), c);
  }
  const picked = [];
  const seen = new Set();
  for (const name of CURATED_STAPLE_NAMES) {
    const match = map.get(name.toLowerCase());
    if (match) {
      picked.push(match);
      seen.add(match.name.toLowerCase());
    }
  }
  for (const c of catalogCards) {
    if (picked.length >= 16) break;
    if (!c?.name || seen.has(c.name.toLowerCase())) continue;
    picked.push(c);
    seen.add(c.name.toLowerCase());
  }
  return picked;
}

export function AddCardModal({
  open,
  mode = 'collection', // 'collection' | 'wishlist' | 'deck' | 'atlas_pool' | 'atlas_core'
  targetDeckName = '',
  catalogCards = [],
  binders = [],
  decks = [],
  atlasDecks = [],
  ownedMap = {},
  wishlist = [],
  atlasPool = [],
  onAddToWishlist,
  onClose,
  onSelectCard,
  onCacheCards,
}) {
  const binderNames = binders.length ? binders.map((b) => b.name) : ['Staples', 'Trade Binder', 'Showcase', 'Bulk'];
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [foil, setFoil] = useState(false);
  const [condition, setCondition] = useState('NM');
  const [binder, setBinder] = useState('Staples');
  const [allocation, setAllocation] = useState('collection'); // 'collection' | 'regular_deck' | 'atlas_pool' | 'atlas_core' | 'atlas_deck_pool'
  const [allocDeckId, setAllocDeckId] = useState('');
  const [hoverPreview, setHoverPreview] = useState(null);
  const [pickingCard, setPickingCard] = useState(null);

  // Search filters
  const [showFilters, setShowFilters] = useState(mode === 'atlas_pool' || mode === 'atlas_core');
  const [manaColors, setManaColors] = useState([]);
  const [manaMode, setManaMode] = useState('includes'); // 'exact' | 'includes' | 'within'
  const [multicolorOnly, setMulticolorOnly] = useState(false);
  const [cardType, setCardType] = useState('all');
  const [mechanic, setMechanic] = useState('all');

  const inputRef = useRef(null);

  const isAtlasMode = mode === 'atlas_pool' || mode === 'atlas_core';
  const wishlistLower = useMemo(
    () => new Set(wishlist.map((w) => String(w.name || '').toLowerCase())),
    [wishlist]
  );
  const poolLower = useMemo(
    () => new Set(atlasPool.map((p) => String(p.name || '').toLowerCase())),
    [atlasPool]
  );
  const getOwnedQty = (cardName) => {
    if (!cardName) return 0;
    if (ownedMap[cardName] !== undefined) return Number(ownedMap[cardName]) || 0;
    const low = cardName.toLowerCase();
    for (const [k, v] of Object.entries(ownedMap)) {
      if (k.toLowerCase() === low) return Number(v) || 0;
    }
    return 0;
  };

  const isSingleCopyPool =
    mode === 'atlas_pool' ||
    (mode === 'collection' && (allocation === 'atlas_pool' || allocation === 'atlas_deck_pool'));

  const activeFilterCount =
    (manaColors.length > 0 ? 1 : 0) +
    (multicolorOnly ? 1 : 0) +
    (cardType !== 'all' ? 1 : 0) +
    (mechanic !== 'all' ? 1 : 0);

  const hasText = query.trim().length > 0;
  const hasFilters = activeFilterCount > 0;

  const filterState = useMemo(
    () => ({ text: query, manaColors, manaMode, multicolorOnly, cardType, mechanic }),
    [query, manaColors, manaMode, multicolorOnly, cardType, mechanic]
  );

  const resetFilters = () => {
    setManaColors([]);
    setManaMode('includes');
    setMulticolorOnly(false);
    setCardType('all');
    setMechanic('all');
  };

  const toggleManaColor = (code) => {
    setManaColors((prev) => {
      if (code === 'C') {
        if (prev.includes('C')) return [];
        setMulticolorOnly(false);
        return ['C'];
      }
      const withoutC = prev.filter((c) => c !== 'C');
      return withoutC.includes(code)
        ? withoutC.filter((c) => c !== code)
        : [...withoutC, code];
    });
  };

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
      setAllocation('collection');
      setAllocDeckId('');
      setPickingCard(null);
      setQty(1);
      setFoil(false);
      setCondition('NM');
      setHoverPreview(null);
      setShowFilters(mode === 'atlas_pool' || mode === 'atlas_core');
      setBinder(mode === 'atlas_pool' ? 'Atlas Pool' : (binderNames[0] || 'Staples'));
    } else {
      setQuery('');
      setResults([]);
      setError('');
      setPickingCard(null);
      setHoverPreview(null);
      resetFilters();
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open || pickingCard) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, pickingCard, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const controller = new AbortController();

    // Empty query + no filters → suggest curated staples right away (unrestricted search!)
    if (!trimmed && !hasFilters) {
      const localStaples = buildLocalStapleFallback(catalogCards);
      setResults(localStaples);
      setLoading(true);
      setError('');
      fetchCuratedStaples(controller.signal)
        .then((live) => {
          if (live.length > 0) {
            setResults(live);
            onCacheCards?.(live);
          }
        })
        .catch((err) => {
          if (err.name === 'AbortError') return;
          setError('Offline mode — showing local staple suggestions.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }

    // Wait until user types 2+ chars OR activates any filter
    if (trimmed.length === 1 && !hasFilters) {
      setResults(catalogCards.filter((c) => c.name.toLowerCase().includes(trimmed.toLowerCase())).slice(0, 18));
      setLoading(false);
      setError('');
      return () => controller.abort();
    }

    const scryfallQuery = buildScryfallFilterQuery(filterState);
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const live = await searchScryfallCards(scryfallQuery, controller.signal);
        if (live.length > 0) {
          setResults(live);
          onCacheCards?.(live);
        } else {
          const local = catalogCards.filter((c) => cardMatchesLocalFilters(c, filterState));
          setResults(local);
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        const local = catalogCards.filter((c) => cardMatchesLocalFilters(c, filterState));
        setResults(local);
        setError('Offline mode — showing filtered local matches.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, trimmed ? 260 : 80);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, hasFilters, filterState, open]);

  if (!open) return null;

  const heading =
    mode === 'deck'
      ? `Add to ${targetDeckName || 'Deck'}`
      : mode === 'atlas_pool'
      ? 'Add to Atlas Global Pool'
      : mode === 'atlas_core'
      ? `Add Core Card to ${targetDeckName || 'Atlas Deck'}`
      : mode === 'wishlist'
      ? 'Add to Buy List'
      : 'Add Card to Vault';

  const subheading =
    mode === 'atlas_pool'
      ? 'Pick 1 shared staple per card — filter by mana, type, or mechanic, or search any MTG card.'
      : mode === 'atlas_core'
      ? 'Independent Core cards stay unique to this Atlas deck (other decks may hold their own copy).'
      : 'Search live across all Magic: The Gathering cards via Scryfall';

  const activeWubrgCount = manaColors.filter((c) => c !== 'C').length;
  const resultsHeader = !hasText && !hasFilters
    ? 'Suggested Staples · Sol Ring, Tutors & Game Changers'
    : !hasText && hasFilters
    ? `Filtered Matches (${results.length})`
    : `Search Results (${results.length})`;

  const printConfirmTarget = isSingleCopyPool
    ? '1× shared in Atlas Global Pool'
    : `${qty}× to ${
        mode === 'deck'
          ? targetDeckName || 'Deck'
          : mode === 'atlas_core'
          ? `${targetDeckName || 'Atlas Deck'} Core`
          : binder
      }`;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[4vh] sm:pt-[6vh] px-3 sm:px-4 bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="animate-modal w-full max-w-2xl rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden flex flex-col max-h-[90vh] sm:max-h-[86vh]"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--line)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[17px] font-semibold tracking-[-0.02em] truncate">{heading}</h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 leading-snug">{subheading}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
            aria-label="Close add card dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Filter Controls + Options */}
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--line)] space-y-2.5 bg-[var(--bg)]/50">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search any card name or text, e.g. Sol Ring, Demonic Tutor..."
                className="w-full pl-9 pr-9 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[14px] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
              />
              {loading && (
                <Loader2 className="w-4 h-4 text-[var(--ink-muted)] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
              )}
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-[12px] font-medium shrink-0 cursor-pointer transition-colors ${
                showFilters || activeFilterCount > 0
                  ? 'border-[var(--ink)] bg-[var(--accent-soft)] text-[var(--ink)]'
                  : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
              aria-expanded={showFilters}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
              {activeFilterCount > 0 && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] leading-none">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          {/* Search Filter Bar: Mana Identity (incl. Multi-color), Card Type, Mechanic */}
          {showFilters && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]/80 p-3 space-y-2.5 text-[12px]">
              {/* Row 1: Mana Identity Pips + Mode + Multicolor */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono-num text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] mr-1">
                  Mana ID
                </span>
                {MANA_CODES.map((code) => {
                  const selected = manaColors.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => toggleManaColor(code)}
                      className={`inline-flex items-center justify-center p-1 rounded-full border cursor-pointer transition-all ${
                        selected
                          ? 'border-[var(--ink)] bg-[var(--accent-soft)] ring-1 ring-[var(--ink)]/40 scale-105'
                          : 'border-[var(--line)] bg-[var(--bg)] opacity-70 hover:opacity-100'
                      }`}
                      aria-pressed={selected}
                      aria-label={`Filter mana identity ${code}`}
                      title={code === 'C' ? 'Colorless identity' : `Toggle ${code} identity`}
                    >
                      <ManaPip symbol={code} size="xs" className="pointer-events-none" />
                    </button>
                  );
                })}
                {activeWubrgCount > 0 && (
                  <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--bg)] p-0.5 ml-1">
                    {[
                      ['includes', 'Includes'],
                      ['exact', 'Exact'],
                      ['within', 'Within'],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setManaMode(id)}
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                          manaMode === id
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {!manaColors.includes('C') && (
                  <button
                    type="button"
                    onClick={() => setMulticolorOnly((v) => !v)}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors sm:ml-1 ${
                      multicolorOnly
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                        : 'bg-[var(--bg)] border-[var(--line-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Multicolor (2+)
                  </button>
                )}
              </div>

              {/* Row 2: Card Type + Mechanic + Clear */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cardType}
                  onChange={(e) => setCardType(e.target.value)}
                  className="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                  aria-label="Filter by card type"
                >
                  {CARD_TYPE_FILTERS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
                <select
                  value={mechanic}
                  onChange={(e) => setMechanic(e.target.value)}
                  className="flex-1 min-w-[155px] px-2.5 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                  aria-label="Filter by card mechanic"
                >
                  {MECHANIC_FILTERS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--line)] text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Qty / Single-Copy Pool Notice / Collection Options */}
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            {isSingleCopyPool ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] font-mono-num text-[11px] font-medium text-[var(--ink)]">
                <Lock className="w-3 h-3 text-[var(--ink-muted)]" />
                1× shared staple per Global Pool entry
              </span>
            ) : (
              <label className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)]">
                Qty
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-14 px-2 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] font-mono-num text-[12px]"
                />
              </label>
            )}

            {mode === 'collection' && (
              <>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] font-mono-num cursor-pointer"
                >
                  <option value="NM">NM</option>
                  <option value="LP">LP</option>
                  <option value="MP">MP</option>
                  <option value="HP">HP</option>
                </select>
                <select
                  value={binder}
                  onChange={(e) => setBinder(e.target.value)}
                  className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] cursor-pointer"
                >
                  {binderNames.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setFoil((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                    foil
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  Foil
                </button>
                <div className="w-full flex flex-wrap items-center gap-2 pt-1.5 border-t border-[var(--line)]/70">
                  <span className="text-[11px] font-mono-num uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                    Also assign:
                  </span>
                  <select
                    value={allocation}
                    onChange={(e) => {
                      const val = e.target.value;
                      setAllocation(val);
                      if (val === 'regular_deck') setAllocDeckId(decks[0]?.id || '');
                      else if (val === 'atlas_core' || val === 'atlas_deck_pool') setAllocDeckId(atlasDecks[0]?.id || '');
                      else setAllocDeckId('');
                    }}
                    className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                  >
                    <option value="collection">General Collection only</option>
                    {decks.length > 0 && <option value="regular_deck">Regular Deck</option>}
                    <option value="atlas_pool">Atlas Global Pool (1× shared staple)</option>
                    {atlasDecks.length > 0 && <option value="atlas_core">Atlas Deck · Core Cards</option>}
                    {atlasDecks.length > 0 && <option value="atlas_deck_pool">Atlas Deck · Grab from Global Pool</option>}
                  </select>
                  {allocation === 'regular_deck' && decks.length > 0 && (
                    <select
                      value={allocDeckId}
                      onChange={(e) => setAllocDeckId(e.target.value)}
                      className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                    >
                      {decks.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  )}
                  {(allocation === 'atlas_core' || allocation === 'atlas_deck_pool') && atlasDecks.length > 0 && (
                    <select
                      value={allocDeckId}
                      onChange={(e) => setAllocDeckId(e.target.value)}
                      className="px-2.5 py-1 rounded-md bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
                    >
                      {atlasDecks.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              </>
            )}

            {mode === 'atlas_pool' && (
              <span className="text-[11px] text-[var(--ink-muted)] ml-auto hidden sm:inline">
                Choose exact print &amp; finish on add
              </span>
            )}
            {error && <span className="text-[11px] text-[var(--warning)] ml-auto">{error}</span>}
          </div>
        </div>

        {/* Results Section Header */}
        <div className="px-4 sm:px-5 py-2 border-b border-[var(--line)] bg-[var(--surface-subtle)]/50 flex items-center justify-between gap-2 text-[11px] font-mono-num text-[var(--ink-muted)]">
          <span className="truncate">{resultsHeader}</span>
          {!hasText && !hasFilters && (
            <span className="shrink-0 hidden sm:inline">Search is unrestricted</span>
          )}
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
          {results.length === 0 ? (
            <div className="py-12 px-4 text-center text-[13px] text-[var(--ink-muted)] space-y-2">
              <div>{loading ? 'Searching Scryfall…' : 'No matching cards found for that query or filter.'}</div>
              {!loading && hasFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-3 py-1 rounded-full border border-[var(--line-strong)] text-[12px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            results.map((card) => {
              const effectiveQty = isSingleCopyPool ? 1 : qty;
              return (
                <div
                  key={`${card.name}-${card.set}-${card.collectorNumber}`}
                  onMouseEnter={(e) =>
                    setHoverPreview({ card, name: card.name, foil, x: e.clientX, y: e.clientY })
                  }
                  onMouseMove={(e) =>
                    setHoverPreview((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))
                  }
                  onMouseLeave={() => setHoverPreview(null)}
                  className="flex items-center justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-2.5 sm:py-3 hover:bg-[var(--surface-subtle)]/70 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CardArtwork
                      card={card}
                      variant="thumb"
                      foil={foil}
                      className="w-10 h-[56px] rounded-[4px] shrink-0 border border-[var(--line)]"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-[14px] text-[var(--ink)] truncate">
                          {card.name}
                        </span>
                        <ManaCost cost={card.manaCost} size="xs" />
                      </div>
                      <div className="text-[12px] text-[var(--ink-secondary)] truncate mt-0.5">
                        {card.typeLine} ·{' '}
                        <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                          {card.set}
                        </span>
                      </div>
                      {isAtlasMode && (() => {
                        const ownedQty = getOwnedQty(card.name);
                        const inPool = poolLower.has(card.name.toLowerCase());
                        const onWish = wishlistLower.has(card.name.toLowerCase());
                        if (inPool && mode === 'atlas_pool') {
                          return (
                            <div className="mt-1 inline-flex items-center gap-1 font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[#d8a962]/15 text-[#b58134] dark:text-[#d8a962]">
                              Already in Global Pool (1×)
                            </div>
                          );
                        }
                        if (ownedQty > 0) {
                          return (
                            <div className="mt-1 inline-flex items-center gap-1 font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--positive-soft)] text-[var(--positive)]">
                              <PackageCheck className="w-2.5 h-2.5" />
                              In Collection (×{ownedQty})
                            </div>
                          );
                        }
                        return (
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--warning)]/15 text-[var(--warning)]">
                              Not in collection
                            </span>
                            {onAddToWishlist && (
                              onWish ? (
                                <span className="inline-flex items-center gap-0.5 font-mono-num text-[10px] text-[var(--positive)]">
                                  <Check className="w-2.5 h-2.5" />
                                  On Buy List
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onAddToWishlist(card.name, effectiveQty);
                                  }}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--surface)] text-[10px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                                >
                                  <ShoppingBag className="w-2.5 h-2.5" />
                                  + Buy List
                                </button>
                              )
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono-num text-[12.5px] text-[var(--ink-secondary)] hidden sm:inline">
                      {formatUSD(foil ? (card.usdFoil ?? (card.usd || 0) * 1.6) : (card.usd || 0))}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHoverPreview(null);
                        if (mode === 'wishlist') {
                          onSelectCard(card, {
                            qty: effectiveQty,
                            foil,
                            finish: foil ? 'foil' : 'nonfoil',
                            condition,
                            binder,
                            allocation: mode,
                            allocDeckId: '',
                          });
                        } else {
                          setPickingCard(card);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 cursor-pointer whitespace-nowrap"
                      title="Pick printing, set & finish treatment"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {mode === 'wishlist' ? 'Add' : 'Choose Print'}
                    </button>
                    {mode !== 'wishlist' && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCard(card, {
                            qty: effectiveQty,
                            foil,
                            finish: foil ? 'foil' : 'nonfoil',
                            treatment: getPrintTreatmentLabel(card),
                            set: card.set,
                            collectorNumber: card.collectorNumber,
                            condition,
                            binder,
                            allocation: mode === 'collection' ? allocation : mode,
                            allocDeckId: mode === 'collection' ? allocDeckId : '',
                          })
                        }
                        className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer hidden md:inline"
                        title={`Quick add default print (${card.set})`}
                      >
                        Quick
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      <CardHoverPreview preview={hoverPreview} />
      <PrintPickerModal
        cardName={pickingCard?.name || null}
        currentSet={pickingCard?.set || ''}
        currentCollectorNumber={pickingCard?.collectorNumber || ''}
        currentFoil={foil}
        confirmLabel={`Adds ${printConfirmTarget}`}
        onClose={() => setPickingCard(null)}
        onSelectPrint={(selectedPrint, chosenFoil, chosenFinish) => {
          const finish = chosenFinish || (chosenFoil ? 'foil' : 'nonfoil');
          onSelectCard(selectedPrint, {
            qty: isSingleCopyPool ? 1 : qty,
            foil: Boolean(chosenFoil),
            finish,
            treatment: getPrintTreatmentLabel(selectedPrint),
            set: selectedPrint.set || '',
            collectorNumber: selectedPrint.collectorNumber || '',
            condition,
            binder,
            allocation: mode === 'collection' ? allocation : mode,
            allocDeckId: mode === 'collection' ? allocDeckId : '',
          });
          setPickingCard(null);
        }}
      />
    </div>,
    document.body
  );
}
