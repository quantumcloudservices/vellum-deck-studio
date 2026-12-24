import React, { useEffect, useRef, useState } from 'react';
import { X, Search, Sparkles, Plus, Loader2 } from 'lucide-react';
import { searchScryfallCards, formatUSD } from '../services/scryfall.js';
import { CardArtwork } from './CardArtwork.jsx';
import { CardHoverPreview } from './CardHoverPreview.jsx';
import { ManaCost } from './ManaSymbols.jsx';
import { PrintPickerModal } from './PrintPickerModal.jsx';

export function AddCardModal({
  open,
  mode = 'collection', // 'collection' | 'wishlist' | 'deck' | 'atlas_pool' | 'atlas_core'
  targetDeckName = '',
  catalogCards = [],
  binders = [],
  decks = [],
  atlasDecks = [],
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
  const [pickingCard, setPickingCard] = useState(null); // asks for print before adding to collection/deck
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60);
      setAllocation('collection');
      setAllocDeckId('');
      setPickingCard(null);
    } else {
      setQuery('');
      setResults([]);
      setError('');
      setPickingCard(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(catalogCards.slice(0, 12));
      setLoading(false);
      setError('');
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const live = await searchScryfallCards(trimmed, controller.signal);
        if (live.length > 0) {
          setResults(live);
          onCacheCards?.(live);
        } else {
          const local = catalogCards.filter((c) =>
            c.name.toLowerCase().includes(trimmed.toLowerCase()) ||
            c.typeLine?.toLowerCase().includes(trimmed.toLowerCase())
          );
          setResults(local);
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        const local = catalogCards.filter((c) =>
          c.name.toLowerCase().includes(trimmed.toLowerCase())
        );
        setResults(local);
        setError('Offline mode — showing local catalog matches.');
      } finally {
        setLoading(false);
      }
    }, 260);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] px-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div
        className="animate-modal w-full max-w-2xl rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{heading}</h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
              Search live across all Magic: The Gathering cards via Scryfall
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Options */}
        <div className="px-5 py-3.5 border-b border-[var(--line)] space-y-3 bg-[var(--bg)]/50">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search card name, e.g. Lightning Bolt, Atraxa, Sol Ring..."
              className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[14px] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
            {loading && (
              <Loader2 className="w-4 h-4 text-[var(--ink-muted)] animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[12px]">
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
                    <option value="atlas_pool">Atlas Global Pool (shared staple)</option>
                    {atlasDecks.length > 0 && <option value="atlas_core">Atlas Deck · Core Cards</option>}
                    {atlasDecks.length > 0 && <option value="atlas_deck_pool">Atlas Deck · Global Pool</option>}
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
            {error && <span className="text-[11px] text-[var(--warning)] ml-auto">{error}</span>}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
          {results.length === 0 ? (
            <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
              {loading ? 'Searching Scryfall…' : 'No matching cards found.'}
            </div>
          ) : (
            results.map((card) => (
              <div
                key={`${card.name}-${card.set}-${card.collectorNumber}`}
                onMouseEnter={(e) =>
                  setHoverPreview({ card, name: card.name, foil, x: e.clientX, y: e.clientY })
                }
                onMouseMove={(e) =>
                  setHoverPreview((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null))
                }
                onMouseLeave={() => setHoverPreview(null)}
                className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-[var(--surface-subtle)]/70 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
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
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-num text-[12.5px] text-[var(--ink-secondary)]">
                    {formatUSD(foil ? (card.usdFoil ?? (card.usd || 0) * 1.6) : (card.usd || 0))}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHoverPreview(null);
                      if (mode === 'wishlist') {
                        onSelectCard(card, { qty, foil, condition, binder, allocation: mode, allocDeckId: '' });
                      } else {
                        setPickingCard(card);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {mode === 'wishlist' ? 'Add' : 'Choose Print'}
                  </button>
                  {mode !== 'wishlist' && (
                    <button
                      type="button"
                      onClick={() =>
                        onSelectCard(card, {
                          qty,
                          foil,
                          condition,
                          binder,
                          allocation: mode === 'collection' ? allocation : mode,
                          allocDeckId: mode === 'collection' ? allocDeckId : '',
                        })
                      }
                      className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer hidden sm:inline"
                      title={`Quick add default print (${card.set})`}
                    >
                      Quick
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
      <CardHoverPreview preview={hoverPreview} />
      <PrintPickerModal
        cardName={pickingCard?.name || null}
        currentSet={pickingCard?.set || ''}
        currentCollectorNumber={pickingCard?.collectorNumber || ''}
        currentFoil={foil}
        confirmLabel={`Adds ${qty}× to ${mode === 'deck' ? targetDeckName || 'Deck' : mode === 'atlas_pool' ? 'Atlas Pool' : mode === 'atlas_core' ? targetDeckName || 'Atlas Deck' : binder}`}
        onClose={() => setPickingCard(null)}
        onSelectPrint={(selectedPrint, chosenFoil) => {
          onSelectCard(selectedPrint, {
            qty,
            foil: Boolean(chosenFoil),
            condition,
            binder,
            allocation: mode === 'collection' ? allocation : mode,
            allocDeckId: mode === 'collection' ? allocDeckId : '',
          });
          setPickingCard(null);
        }}
      />
    </div>
  );
}
