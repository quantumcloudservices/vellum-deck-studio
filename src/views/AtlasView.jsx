import React, { useMemo, useState } from 'react';
import {
  Compass,
  Plus,
  Trash2,
  Printer,
  Play,
  Layers,
  Check,
  RotateCcw,
  Sparkles,
  Search,
  Minus,
  Upload,
  GripVertical,
  ShoppingBag,
  PackageCheck,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { CardHoverPreview } from '../components/CardHoverPreview.jsx';
import { ManaCost } from '../components/ManaSymbols.jsx';
import { AtlasImportModal } from '../components/atlas/AtlasImportModal.jsx';
import { formatUSD } from '../services/scryfall.js';
import {
  assignAtlasSlotCodes,
  ATLAS_CATEGORIES,
  ATLAS_MARK_PALETTE,
  ATLAS_MARK_STYLES,
  computeAtlasMetrics,
  getAtlasEntryPrice,
  openAtlasSlipSheet,
  suggestAtlasDeckMark,
} from '../services/atlasEngine.js';

function lookupOwnedQty(ownedMap, name) {
  if (!ownedMap || !name) return 0;
  if (ownedMap[name] !== undefined) return Number(ownedMap[name]) || 0;
  const low = name.toLowerCase();
  for (const [k, v] of Object.entries(ownedMap)) {
    if (k.toLowerCase() === low) return Number(v) || 0;
  }
  return 0;
}

function formatPrintMeta(entry) {
  if (!entry) return '';
  const bits = [];
  if (entry.set) {
    bits.push(entry.collectorNumber ? `${entry.set} #${entry.collectorNumber}` : entry.set);
  }
  if (entry.treatment) bits.push(entry.treatment);
  if (entry.finish === 'etched') bits.push('Etched');
  else if (entry.finish === 'foil' || entry.foil) bits.push('Foil');
  return bits.join(' · ');
}

function SleeveEdgeMarks({ decks = [], size = 'md' }) {
  if (!decks.length) {
    return (
      <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
        Unassigned
      </span>
    );
  }
  const h = size === 'sm' ? 'h-3.5' : 'h-4';
  return (
    <div
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-[var(--line-strong)] bg-[var(--bg)]"
      title={`Marked for: ${decks.map((d) => d.name).join(', ')}`}
    >
      {decks.map((d) =>
        d.markStyle === 'line' ? (
          <span
            key={d.id}
            className={`w-[5px] ${h} rounded-[2px] border border-black/30 shrink-0`}
            style={{ backgroundColor: d.color }}
          />
        ) : (
          <span
            key={d.id}
            className="w-2.5 h-2.5 rounded-full border border-black/30 shrink-0"
            style={{ backgroundColor: d.color }}
          />
        )
      )}
    </div>
  );
}

export function AtlasView({
  atlasPool = [],
  atlasDecks = [],
  atlasLoadedState = {},
  ownedMap = {},
  wishlist = [],
  scryfallCache = {},
  getCard,
  onCacheCards,
  onAddToWishlist,
  onAddMissingToWishlist,
  onOpenAddPoolCard,
  onOpenAddCoreCard,
  onUpdatePoolEntry,
  onRemovePoolEntry,
  onCreateAtlasDeck,
  onUpdateAtlasDeck,
  onDeleteAtlasDeck,
  onTogglePoolCardInDeck,
  onUpdateCoreCardQty,
  onRemoveCoreCard,
  onPromoteCoreToPool,
  onDemotePoolToCore,
  onImportAtlasDeckCards,
  onImportAtlasBundle,
  onSetLoadedLocation,
  onReturnDeckToPool,
  onPlaytestAtlasDeck,
  onInspectCard,
  onNotify,
}) {
  const [subTab, setSubTab] = useState('pool'); // 'pool' | 'decks' | 'guide'
  const [poolSearch, setPoolSearch] = useState('');
  const [poolCat, setPoolCat] = useState('all');
  const [selectedDeckId, setSelectedDeckId] = useState(atlasDecks[0]?.id || null);
  const [showCreateDeck, setShowCreateDeck] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckFormat, setNewDeckFormat] = useState('Commander');
  const [newDeckColor, setNewDeckColor] = useState(() => suggestAtlasDeckMark(atlasDecks).color);
  const [newDeckStyle, setNewDeckStyle] = useState(() => suggestAtlasDeckMark(atlasDecks).markStyle);
  const [pullChecked, setPullChecked] = useState({});
  const [hoverPreview, setHoverPreview] = useState(null);
  const [dragZone, setDragZone] = useState(null); // 'core' | 'pool' | null
  const [importModalState, setImportModalState] = useState({ open: false, initialDeckId: null });

  const metrics = useMemo(
    () => computeAtlasMetrics(atlasPool, atlasDecks, getCard),
    [atlasPool, atlasDecks, getCard]
  );
  const slotMap = useMemo(() => assignAtlasSlotCodes(atlasPool), [atlasPool]);

  const activeDeck = useMemo(
    () => atlasDecks.find((d) => d.id === selectedDeckId) || atlasDecks[0] || null,
    [atlasDecks, selectedDeckId]
  );

  const filteredPool = useMemo(() => {
    const q = poolSearch.trim().toLowerCase();
    return [...atlasPool]
      .sort((a, b) => a.name.localeCompare(b.name))
      .filter((e) => {
        if (poolCat !== 'all' && e.category !== poolCat) return false;
        if (q && !e.name.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [atlasPool, poolCat, poolSearch]);

  const handleOpenCreate = () => {
    const sug = suggestAtlasDeckMark(atlasDecks);
    setNewDeckName('');
    setNewDeckFormat('Commander');
    setNewDeckColor(sug.color);
    setNewDeckStyle(sug.markStyle);
    setShowCreateDeck(true);
  };

  const handleCreateDeckSubmit = (e) => {
    e.preventDefault();
    const clean = newDeckName.trim();
    if (!clean) return;
    const id = onCreateAtlasDeck({
      name: clean,
      format: newDeckFormat,
      color: newDeckColor,
      markStyle: newDeckStyle,
    });
    setSelectedDeckId(id);
    setShowCreateDeck(false);
    setSubTab('decks');
  };

  const handlePrintSlips = () => {
    if (!atlasPool.length) {
      onNotify?.('Add cards to your Atlas Global Pool first.');
      return;
    }
    const ok = openAtlasSlipSheet(atlasPool, metrics.usageByCard, slotMap, getCard);
    if (!ok) onNotify?.('Pop-up blocked — allow pop-ups to open printable slips.');
  };

  const wishlistLower = useMemo(
    () => new Set(wishlist.map((w) => String(w.name || '').toLowerCase())),
    [wishlist]
  );

  const activeDeckOwnership = useMemo(() => {
    const core = activeDeck?.coreCards || [];
    let ownedCoreCopies = 0;
    let totalCoreCopies = 0;
    const missing = [];
    for (const c of core) {
      const need = Math.max(1, Number(c.qty) || 1);
      const owned = lookupOwnedQty(ownedMap, c.name);
      totalCoreCopies += need;
      ownedCoreCopies += Math.min(need, owned);
      if (owned < need) {
        missing.push({
          name: c.name,
          qty: need - owned,
          onBuyList: wishlistLower.has(c.name.toLowerCase()),
        });
      }
    }
    const unboughtMissing = missing.filter((m) => !m.onBuyList);
    return { ownedCoreCopies, totalCoreCopies, missing, unboughtMissing };
  }, [activeDeck, ownedMap, wishlistLower]);

  const activeDeckPoolNames = new Set((activeDeck?.poolCards || []).map((c) => c.name));
  const globalPoolByName = useMemo(() => {
    const map = new Map();
    for (const p of atlasPool) map.set(p.name, p);
    return map;
  }, [atlasPool]);

  const handleDropToPool = (e) => {
    e.preventDefault();
    setDragZone(null);
    if (!activeDeck) return;
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}');
      if (data.from === 'core' && data.name) onPromoteCoreToPool?.(activeDeck.id, data.name);
    } catch {
      // ignore invalid drag
    }
  };

  const handleDropToCore = (e) => {
    e.preventDefault();
    setDragZone(null);
    if (!activeDeck) return;
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain') || '{}');
      if (data.from === 'pool' && data.name) onDemotePoolToCore?.(activeDeck.id, data.name);
    } catch {
      // ignore invalid drag
    }
  };
  const sortedPullList = useMemo(() => {
    if (!activeDeck) return [];
    return [...(activeDeck.poolCards || [])].sort((a, b) =>
      (slotMap[a.name] || 'Z').localeCompare(slotMap[b.name] || 'Z')
    );
  }, [activeDeck, slotMap]);

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Atlas
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5 max-w-2xl">
            Keep 1 shared copy of tutors, fast mana, and game changers in your Global Pool — every Atlas deck pairs its own independent Core cards with staples grabbed from that pool.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('guide')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-[12.5px] font-medium cursor-pointer transition-colors ${
              subTab === 'guide'
                ? 'border-[var(--ink)] bg-[var(--accent-soft)] text-[var(--ink)]'
                : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            Learn How It Works
          </button>
          <button
            type="button"
            onClick={handlePrintSlips}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Slips
          </button>
          <button
            type="button"
            onClick={() => setImportModalState({ open: true, initialDeckId: null })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Deck
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5" />
            New Atlas Deck
          </button>
          <button
            type="button"
            onClick={onOpenAddPoolCard}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add to Global Pool
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Global Pool', value: metrics.poolCount, sub: `${formatUSD(metrics.poolValue)} market` },
          { label: 'Atlas Decks', value: metrics.deckCount, sub: 'Separate from regular decks' },
          { label: 'Copies Avoided', value: metrics.duplicateCopiesAvoided, sub: 'Shared across decks' },
          { label: 'Est. Savings', value: formatUSD(metrics.estimatedSavings), sub: 'Vs buying duplicates', accent: true },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              {k.label}
            </div>
            <div
              className={`font-mono-num text-[24px] font-semibold mt-1 tracking-[-0.02em] ${
                k.accent ? 'text-[var(--positive)]' : 'text-[var(--ink)]'
              }`}
            >
              {k.value}
            </div>
            <div className="text-[11.5px] text-[var(--ink-secondary)] mt-0.5">{k.sub}</div>
          </div>
        ))}
      </div>

      {/* Sub-Tabs */}
      <div className="inline-flex flex-wrap p-1 rounded-xl border border-[var(--line)] bg-[var(--surface)] gap-1">
        {[
          ['pool', `Global Pool (${atlasPool.length})`],
          ['decks', `Atlas Decks (${atlasDecks.length})`],
          ['guide', 'Learn Atlas'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
              subTab === id
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* === TAB 1: GLOBAL POOL === */}
      {subTab === 'pool' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={poolSearch}
                onChange={(e) => setPoolSearch(e.target.value)}
                placeholder="Search Global Pool..."
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px]"
              />
            </div>
            <select
              value={poolCat}
              onChange={(e) => setPoolCat(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
            >
              <option value="all">All categories</option>
              {ATLAS_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>

          {filteredPool.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)]/50 p-12 text-center space-y-3">
              <Compass className="w-8 h-8 text-[#d8a962] mx-auto opacity-80" />
              <h3 className="text-[16px] font-semibold">Your Atlas Global Pool is empty</h3>
              <p className="text-[13px] text-[var(--ink-secondary)] max-w-md mx-auto">
                Add expensive staples you share across decks (e.g. Demonic Tutor, Rhystic Study, Ancient Tomb, fetchlands). Every card added here is automatically synced into your main Collection too.
              </p>
              <button
                type="button"
                onClick={onOpenAddPoolCard}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Staple
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                    <th className="py-3 pl-4 pr-2">Slot</th>
                    <th className="py-3 px-2">Card</th>
                    <th className="py-3 px-2">Category</th>
                    <th className="py-3 px-2">Edge Marks</th>
                    <th className="py-3 px-2">Currently In</th>
                    <th className="py-3 px-2 text-right">Value</th>
                    <th className="py-3 pl-2 pr-4 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {filteredPool.map((entry) => {
                    const card = getCard(entry.name);
                    const usedBy = metrics.usageByCard[entry.name] || [];
                    const loc = atlasLoadedState[entry.name] || 'pool';
                    return (
                      <tr
                        key={entry.id || entry.name}
                        className="hover:bg-[var(--surface-subtle)]/40 transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-2 font-mono-num text-[11px] font-semibold text-[#d8a962] whitespace-nowrap">
                          {slotMap[entry.name]}
                        </td>
                        <td className="py-2.5 px-2">
                          <div
                            className="flex items-center gap-2.5 cursor-pointer"
                            onClick={() => onInspectCard?.(entry.name)}
                            onMouseEnter={(e) => setHoverPreview({ card, name: entry.name, x: e.clientX, y: e.clientY })}
                            onMouseMove={(e) => setHoverPreview((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : null))}
                            onMouseLeave={() => setHoverPreview(null)}
                          >
                            <CardArtwork card={card} variant="thumb" className="w-8 h-11 rounded-[4px] border border-[var(--line)] shrink-0" />
                            <div className="min-w-0">
                              <div className="text-[13px] font-medium truncate">{entry.name}</div>
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                {card?.manaCost && <ManaCost cost={card.manaCost} size="xs" />}
                                <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                  1× shared
                                </span>
                                {formatPrintMeta(entry) && (
                                  <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                                    {formatPrintMeta(entry)}
                                  </span>
                                )}
                                {lookupOwnedQty(ownedMap, entry.name) > 0 ? (
                                  <span className="inline-flex items-center gap-0.5 font-mono-num text-[9.5px] text-[var(--positive)]">
                                    <PackageCheck className="w-2.5 h-2.5" />
                                    In vault
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (!wishlistLower.has(entry.name.toLowerCase())) {
                                        onAddToWishlist?.(entry.name, 1);
                                      }
                                    }}
                                    className="inline-flex items-center gap-0.5 font-mono-num text-[9.5px] text-[var(--warning)] hover:underline cursor-pointer"
                                  >
                                    {wishlistLower.has(entry.name.toLowerCase()) ? 'On Buy List' : 'Not in vault · + Buy List'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={entry.category || 'game_changer'}
                            onChange={(e) => onUpdatePoolEntry(entry.name, { category: e.target.value })}
                            className="px-2 py-1 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                          >
                            {ATLAS_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex flex-col gap-1 items-start">
                            <SleeveEdgeMarks decks={usedBy} size="sm" />
                            {usedBy.length > 0 && (
                              <span className="text-[10px] text-[var(--ink-muted)] truncate max-w-[180px]">
                                {usedBy.map((u) => u.name).join(' · ')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={loc}
                            onChange={(e) => onSetLoadedLocation(entry.name, e.target.value)}
                            className={`px-2 py-1 rounded-lg border text-[11.5px] font-medium cursor-pointer ${
                              loc === 'pool'
                                ? 'bg-[var(--bg)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
                                : 'bg-[#d8a962]/15 border-[#d8a962]/50 text-[#d8a962]'
                            }`}
                          >
                            <option value="pool">In Binder Pool</option>
                            {atlasDecks.map((d) => (
                              <option key={d.id} value={d.id}>Loaded: {d.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono-num text-[12px] whitespace-nowrap">
                          <div>{formatUSD(getAtlasEntryPrice(entry, card))}</div>
                          {usedBy.length > 1 && (
                            <div className="text-[10px] text-[var(--positive)]">
                              saves {formatUSD((usedBy.length - 1) * getAtlasEntryPrice(entry, card))}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => onRemovePoolEntry(entry.name)}
                            className="p-1.5 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                            title="Remove from Atlas Global Pool (keeps copy in main Collection)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* === TAB 2: ATLAS DECKS (CORE CARDS + GLOBAL POOL) === */}
      {subTab === 'decks' && (
        <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5">
          {/* Deck List */}
          <aside className="space-y-2">
            <button
              type="button"
              onClick={handleOpenCreate}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)]/60 text-[12.5px] font-medium hover:border-[var(--ink)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Atlas Deck
            </button>
            {atlasDecks.map((d) => {
              const active = d.id === activeDeck?.id;
              const coreCount = (d.coreCards || []).reduce((s, c) => s + (c.qty || 1), 0);
              const poolCount = (d.poolCards || []).reduce((s, c) => s + (c.qty || 1), 0);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedDeckId(d.id);
                    setPullChecked({});
                  }}
                  className={`w-full p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                      : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {d.markStyle === 'line' ? (
                      <span className="w-[5px] h-4 rounded-[2px] border border-black/30 shrink-0" style={{ backgroundColor: d.color }} />
                    ) : (
                      <span className="w-3 h-3 rounded-full border border-black/30 shrink-0" style={{ backgroundColor: d.color }} />
                    )}
                    <span className="text-[13.5px] font-semibold truncate">{d.name}</span>
                  </div>
                  <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)] mt-1">
                    {d.format} · Core {coreCount} · Pool {poolCount}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Selected Atlas Deck Details */}
          {activeDeck ? (
            <div className="space-y-5">
              {/* Deck Header */}
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <SleeveEdgeMarks decks={[activeDeck]} />
                    <h2 className="text-[20px] font-semibold tracking-[-0.02em] truncate">
                      {activeDeck.name}
                    </h2>
                    <span className="font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                      {activeDeck.format}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-mono-num text-[var(--ink-muted)]">Mark:</span>
                    {ATLAS_MARK_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => onUpdateAtlasDeck(activeDeck.id, { color: c.hex })}
                        className={`w-4 h-4 rounded-full border cursor-pointer ${
                          activeDeck.color === c.hex ? 'ring-2 ring-[var(--ink)] border-white' : 'border-black/25'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.label}
                      />
                    ))}
                    <div className="inline-flex ml-1 p-0.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]">
                      {ATLAS_MARK_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onUpdateAtlasDeck(activeDeck.id, { markStyle: st.id })}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer ${
                            (activeDeck.markStyle || 'dot') === st.id
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setImportModalState({ open: true, initialDeckId: activeDeck.id })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                    title="Import TXT, CSV, or Excel decklist — sort into Global Pool, Core & Buy List"
                  >
                    <Upload className="w-3 h-3" />
                    Import List
                  </button>
                  <button
                    type="button"
                    onClick={() => onReturnDeckToPool(activeDeck.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Return Pool Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => onPlaytestAtlasDeck(activeDeck)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold hover:opacity-90 cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    Playtest
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteAtlasDeck(activeDeck.id)}
                    className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                    title="Delete Atlas Deck"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Non-Destructive Collection Ownership Strip */}
              {activeDeckOwnership.totalCoreCopies > 0 && (
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <div className="flex flex-wrap items-center gap-2">
                    {activeDeckOwnership.missing.length === 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--positive)]">
                        <PackageCheck className="w-3.5 h-3.5" />
                        Collection Check: all {activeDeckOwnership.totalCoreCopies} Core copies owned
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
                        <ShoppingBag className="w-3.5 h-3.5 text-[var(--warning)]" />
                        Collection Check: <span className="font-mono-num">{activeDeckOwnership.ownedCoreCopies}/{activeDeckOwnership.totalCoreCopies}</span> Core owned ·{' '}
                        <span className="text-[var(--warning)] font-mono-num">{activeDeckOwnership.missing.length} to acquire</span>
                      </span>
                    )}
                    <span className="text-[11px] text-[var(--ink-muted)] hidden sm:inline">
                      (check only — nothing is allocated from your vault)
                    </span>
                  </div>
                  {activeDeckOwnership.unboughtMissing.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        onAddMissingToWishlist?.(
                          activeDeckOwnership.unboughtMissing.map(({ name, qty }) => ({ name, qty })),
                          `Atlas: ${activeDeck.name}`
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--bg)] text-[11.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <ShoppingBag className="w-3 h-3" />
                      Add {activeDeckOwnership.unboughtMissing.length} Missing to Buy List
                    </button>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {/* SECTION 1: CORE CARDS (Dedicated to this deck — drag target from Global Pool) */}
                <section
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragZone !== 'core') setDragZone('core');
                  }}
                  onDragLeave={() => setDragZone(null)}
                  onDrop={handleDropToCore}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                    dragZone === 'core'
                      ? 'border-dashed border-[#d8a962] bg-[#d8a962]/10'
                      : 'border-[var(--line)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                    <div>
                      <h3 className="text-[14px] font-semibold">Core Cards</h3>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        Independent to {activeDeck.name} (other decks keep their own copy) · drag right to share
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenAddCoreCard(activeDeck.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      Add Core
                    </button>
                  </div>
                  {(activeDeck.coreCards || []).length === 0 ? (
                    <div className="py-8 text-center text-[12px] text-[var(--ink-muted)]">
                      No core cards yet — add cards, import a list, or drag here from Global Pool.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
                      {activeDeck.coreCards.map((c) => {
                        const card = getCard(c.name);
                        return (
                          <div
                            key={c.name}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', JSON.stringify({ from: 'core', name: c.name }));
                            }}
                            onDragEnd={() => setDragZone(null)}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/60 cursor-grab active:cursor-grabbing"
                            onMouseEnter={(e) => setHoverPreview({ card, name: c.name, x: e.clientX, y: e.clientY })}
                            onMouseMove={(e) => setHoverPreview((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : null))}
                            onMouseLeave={() => setHoverPreview(null)}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 cursor-pointer" onClick={() => onInspectCard?.(c.name)}>
                              <GripVertical className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                              <CardArtwork card={card} variant="thumb" className="w-6 h-8 rounded-[3px] shrink-0" />
                              <div className="min-w-0">
                                <div className="text-[12.5px] font-medium truncate">{c.name}</div>
                                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                                  {formatPrintMeta(c) && (
                                    <span className="font-mono-num text-[9.5px] text-[var(--ink-muted)]">
                                      {formatPrintMeta(c)}
                                    </span>
                                  )}
                                  {(() => {
                                    const need = Math.max(1, Number(c.qty) || 1);
                                    const owned = lookupOwnedQty(ownedMap, c.name);
                                    const onWish = wishlistLower.has(c.name.toLowerCase());
                                    if (owned >= need) {
                                      return (
                                        <span className="inline-flex items-center gap-0.5 font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--positive-soft)] text-[var(--positive)]">
                                          <PackageCheck className="w-2.5 h-2.5" />
                                          Owned ×{owned}
                                        </span>
                                      );
                                    }
                                    return (
                                      <>
                                        <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--warning)]/15 text-[var(--warning)]">
                                          {owned > 0 ? `Own ${owned}/${need}` : 'Need to acquire'}
                                        </span>
                                        {onWish ? (
                                          <span className="inline-flex items-center gap-0.5 font-mono-num text-[9.5px] text-[var(--positive)]">
                                            <Check className="w-2.5 h-2.5" />
                                            On Buy List
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onAddToWishlist?.(c.name, need - owned);
                                            }}
                                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--line-strong)] bg-[var(--surface)] font-mono-num text-[9.5px] text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                                          >
                                            + Buy List
                                          </button>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onUpdateCoreCardQty(activeDeck.id, c.name, -1)}
                                className="p-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono-num text-[11px] w-4 text-center">{c.qty || 1}</span>
                              <button
                                type="button"
                                onClick={() => onUpdateCoreCardQty(activeDeck.id, c.name, 1)}
                                className="p-0.5 rounded hover:bg-[var(--surface-subtle)] cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveCoreCard(activeDeck.id, c.name)}
                                className="p-0.5 ml-1 rounded text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* SECTION 2: GLOBAL POOL CARDS (Pulled from Atlas binder — drag target from Core Cards) */}
                <section
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragZone !== 'pool') setDragZone('pool');
                  }}
                  onDragLeave={() => setDragZone(null)}
                  onDrop={handleDropToPool}
                  className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                    dragZone === 'pool'
                      ? 'border-dashed border-[#74ba95] bg-[#74ba95]/10'
                      : 'border-[#d8a962]/40 bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] pb-2.5">
                    <div>
                      <h3 className="text-[14px] font-semibold inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#d8a962]" />
                        Grabbed from Global Pool
                      </h3>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        1× shared staples sorted by binder slot ({sortedPullList.length} linked)
                      </p>
                    </div>
                    {sortedPullList.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          for (const pc of sortedPullList) {
                            onSetLoadedLocation(pc.name, activeDeck.id);
                          }
                          onNotify?.(`Marked ${sortedPullList.length} Atlas staples as loaded in ${activeDeck.name}`);
                        }}
                        className="px-2.5 py-1 rounded-full border border-[#d8a962]/55 bg-[#d8a962]/15 text-[#d8a962] text-[11px] font-semibold cursor-pointer"
                      >
                        Load All
                      </button>
                    )}
                  </div>

                  {/* Assigned Pool Cards Pull List */}
                  {sortedPullList.length > 0 && (
                    <div className="space-y-1 max-h-[190px] overflow-y-auto">
                      {sortedPullList.map((pc) => {
                        const card = getCard(pc.name);
                        const isPulled = Boolean(pullChecked[pc.name]);
                        const loc = atlasLoadedState[pc.name] || 'pool';
                        const inOther = loc !== 'pool' && loc !== activeDeck.id;
                        const otherName = inOther ? atlasDecks.find((d) => d.id === loc)?.name : '';
                        return (
                          <div
                            key={pc.name}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', JSON.stringify({ from: 'pool', name: pc.name }));
                            }}
                            onDragEnd={() => setDragZone(null)}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border cursor-grab active:cursor-grabbing ${
                              isPulled
                                ? 'border-[var(--positive)]/40 bg-[var(--positive-soft)]/30'
                                : 'border-[var(--line)] bg-[var(--bg)]/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setPullChecked((p) => ({ ...p, [pc.name]: !p[pc.name] }))}
                              className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
                            >
                              <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                isPulled ? 'bg-[var(--positive)] border-[var(--positive)] text-white' : 'border-[var(--line-strong)]'
                              }`}>
                                {isPulled && <Check className="w-2.5 h-2.5" />}
                              </span>
                              <span className="font-mono-num text-[10px] font-bold text-[#d8a962] shrink-0">
                                {slotMap[pc.name] || 'A-00'}
                              </span>
                              <span
                                className="min-w-0 flex flex-col"
                                onMouseEnter={(e) => setHoverPreview({ card, name: pc.name, x: e.clientX, y: e.clientY })}
                                onMouseMove={(e) => setHoverPreview((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : null))}
                                onMouseLeave={() => setHoverPreview(null)}
                              >
                                <span className="text-[12.5px] font-medium truncate">{pc.name}</span>
                                {formatPrintMeta(globalPoolByName.get(pc.name)) && (
                                  <span className="font-mono-num text-[9.5px] text-[var(--ink-muted)] truncate">
                                    {formatPrintMeta(globalPoolByName.get(pc.name))}
                                  </span>
                                )}
                              </span>
                            </button>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {inOther && (
                                <span className="font-mono-num text-[9.5px] text-[var(--warning)] truncate max-w-[90px]">
                                  In {otherName}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => onTogglePoolCardInDeck(activeDeck.id, pc.name)}
                                className="p-0.5 text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                                title="Unlink from deck"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Quick-Link Picker From Global Pool */}
                  <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
                    <div className="font-mono-num text-[9.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Toggle From Global Pool ({atlasPool.length})
                    </div>
                    {atlasPool.length === 0 ? (
                      <button
                        type="button"
                        onClick={onOpenAddPoolCard}
                        className="text-[12px] text-[#d8a962] hover:underline cursor-pointer"
                      >
                        + Add shared staples to Global Pool first
                      </button>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 max-h-[140px] overflow-y-auto">
                        {atlasPool.map((p) => {
                          const linked = activeDeckPoolNames.has(p.name);
                          return (
                            <button
                              key={p.name}
                              type="button"
                              onClick={() => onTogglePoolCardInDeck(activeDeck.id, p.name)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition-colors ${
                                linked
                                  ? 'bg-[#d8a962] text-[#120f0d] border-[#d8a962]'
                                  : 'bg-[var(--bg)] border-[var(--line-strong)] text-[var(--ink-secondary)] hover:border-[var(--ink)]'
                              }`}
                            >
                              {linked && <Check className="w-2.5 h-2.5" />}
                              {p.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center space-y-2.5">
              <Layers className="w-8 h-8 text-[var(--ink-muted)] mx-auto opacity-70" />
              <h3 className="text-[16px] font-semibold">No Atlas Decks yet</h3>
              <p className="text-[13px] text-[var(--ink-secondary)]">
                Create an Atlas Deck to split its list into Core Cards and Global Pool staples with automatic color dot/line marks.
              </p>
            </div>
          )}
        </div>
      )}

      {/* === TAB 3: LEARN ATLAS & VISUAL GUIDE === */}
      {subTab === 'guide' && (() => {
        const exampleDecks = atlasDecks.length >= 2
          ? atlasDecks.slice(0, 4).map((d, i) => ({
              id: d.id,
              name: d.name,
              color: d.color || ATLAS_MARK_PALETTE[i % ATLAS_MARK_PALETTE.length].hex,
              markStyle: d.markStyle || (i % 2 === 0 ? 'dot' : 'line'),
            }))
          : [
              { id: 'ex-1', name: 'Alela Faeries', color: '#4d82c4', markStyle: 'dot' },
              { id: 'ex-2', name: 'Etali Ramp', color: '#cf6d66', markStyle: 'line' },
              { id: 'ex-3', name: 'Lathril Elves', color: '#5fa87c', markStyle: 'dot' },
            ];
        return (
          <div className="space-y-6">
            {/* Before vs After Visual Comparison */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-[19px] font-semibold tracking-[-0.02em]">Why use Atlas?</h2>
                <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed max-w-3xl">
                  Instead of buying three copies of the same expensive staple for three decks, keep <strong>one physical copy</strong> in your <strong>Global Pool</strong> binder and tag its inner sleeve with tiny color marks. Every deck keeps its own Core cards separate.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {/* Without Atlas */}
                <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--ink)]">Without Atlas</span>
                    <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full bg-[var(--danger-soft)] text-[var(--danger)]">
                      3 copies · $126*
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {['Deck A', 'Deck B', 'Deck C'].map((label) => (
                      <div key={label} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-1">
                        <div className="text-[11px] font-medium text-[var(--ink-secondary)]">{label}</div>
                        <div className="text-[11.5px] font-semibold text-[var(--ink)] leading-tight">Rhystic Study</div>
                        <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">$42 copy</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11.5px] text-[var(--ink-muted)]">
                    Repeated staples eat up your budget every time you build a new deck.
                  </p>
                </div>

                {/* With Atlas */}
                <div className="rounded-xl border border-[var(--positive)]/40 bg-[var(--positive-soft)]/30 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--ink)]">With Atlas</span>
                    <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                      1 copy · $42* (Save $84)
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <div className="rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-3 py-2.5 text-center shrink-0 min-w-[122px]">
                      <div className="flex items-center justify-center gap-1.5 mb-1.5">
                        {exampleDecks.slice(0, 3).map((d) =>
                          d.markStyle === 'line' ? (
                            <span key={d.id} className="w-[5px] h-3.5 rounded-[2px]" style={{ backgroundColor: d.color }} />
                          ) : (
                            <span key={d.id} className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                          )
                        )}
                      </div>
                      <div className="text-[12px] font-semibold text-[var(--ink)]">Rhystic Study</div>
                      <div className="font-mono-num text-[10px] text-[var(--ink-muted)]">Global Pool · 1×</div>
                    </div>
                    <div className="flex flex-wrap sm:flex-col gap-1.5 flex-1 justify-center">
                      {exampleDecks.slice(0, 3).map((d) => (
                        <div key={d.id} className="inline-flex items-center gap-2 text-[11.5px] text-[var(--ink-secondary)]">
                          {d.markStyle === 'line' ? (
                            <span className="w-[5px] h-3 rounded-[2px] shrink-0" style={{ backgroundColor: d.color }} />
                          ) : (
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                          )}
                          <span className="truncate">{d.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11.5px] text-[var(--ink-muted)]">
                    *Illustrative example. Your real live estimate shows in the <strong>Est. Savings</strong> box above.
                  </p>
                </div>
              </div>
            </section>

            {/* 4-Step Visual Workflow */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <h2 className="text-[17px] font-semibold tracking-[-0.02em]">How to set up Atlas in 4 steps</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    step: 'Step 1',
                    title: 'Build your Global Pool',
                    desc: 'Add cards you use in 2+ decks (tutors, fast mana, fetchlands, staples). Pool cards stay separate from regular Decks.',
                  },
                  {
                    step: 'Step 2',
                    title: 'Split each Atlas Deck',
                    desc: 'Each deck has two buckets: Core Cards unique to that deck, and linked Global Pool cards pulled when you play.',
                  },
                  {
                    step: 'Step 3',
                    title: 'Mark the inner sleeve',
                    desc: 'Put each Global Pool card in a clear inner sleeve and place one tiny Dot or vertical Line per deck on its top edge.',
                  },
                  {
                    step: 'Step 4',
                    title: 'Swap in ~60 seconds',
                    desc: 'Use the deck pull list to grab every card wearing that deck’s color mark. After the game, return marked cards to the Pool.',
                  },
                ].map((s) => (
                  <div key={s.step} className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/55 p-4 space-y-1.5">
                    <div className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      {s.step}
                    </div>
                    <div className="text-[13.5px] font-semibold text-[var(--ink)]">{s.title}</div>
                    <p className="text-[12px] text-[var(--ink-secondary)] leading-relaxed">{s.desc}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Visual Inner-Sleeve Edge Diagram (Card Anatomy) */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
              <div className="space-y-1">
                <h2 className="text-[17px] font-semibold tracking-[-0.02em]">Visual example: marking inner sleeves</h2>
                <p className="text-[13px] text-[var(--ink-secondary)] leading-relaxed max-w-3xl">
                  Marks go on the <strong>clear perfect-fit inner sleeve</strong> — never on the card itself. Keep marks along the <strong>top edge</strong> so they hide cleanly inside opaque outer sleeves during play, yet remain readable when fanned inside your binder.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    label: 'Dot mark (1 deck)',
                    card: 'Vampiric Tutor',
                    caption: 'Used only by the first deck — one clean color dot.',
                    marks: [exampleDecks[0]],
                  },
                  {
                    label: 'Line mark (1 deck)',
                    card: 'Arcane Signet',
                    caption: 'Vertical line helps distinguish decks without needing extra colors.',
                    marks: [exampleDecks[1]],
                  },
                  {
                    label: 'Shared staple (3 decks)',
                    card: 'Sol Ring',
                    caption: 'Three marks side by side — pull it whenever any of those decks plays.',
                    marks: exampleDecks.slice(0, 3),
                  },
                ].map((ex) => (
                  <div key={ex.label} className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/60 p-4 flex flex-col items-center text-center gap-3">
                    <div className="w-[152px] rounded-xl border-2 border-[var(--line-strong)] bg-[var(--surface)] overflow-hidden">
                      {/* Top Inner-Sleeve Edge Strip */}
                      <div className="h-9 border-b border-dashed border-[var(--line-strong)] bg-[var(--surface-subtle)] flex items-center justify-center gap-2.5 px-2">
                        {ex.marks.map((m) =>
                          m.markStyle === 'line' ? (
                            <span
                              key={m.id}
                              className="w-[6px] h-5 rounded-[2px] border border-black/30"
                              style={{ backgroundColor: m.color }}
                              title={m.name}
                            />
                          ) : (
                            <span
                              key={m.id}
                              className="w-3.5 h-3.5 rounded-full border border-black/30"
                              style={{ backgroundColor: m.color }}
                              title={m.name}
                            />
                          )
                        )}
                      </div>
                      {/* Card Body Representation */}
                      <div className="px-3 py-4 space-y-1.5">
                        <div className="text-[12px] font-semibold text-[var(--ink)]">{ex.card}</div>
                        <div className="h-8 rounded border border-[var(--line)] bg-[var(--bg)]/70 flex items-center justify-center font-mono-num text-[9.5px] text-[var(--ink-muted)]">
                          Inner sleeve only
                        </div>
                      </div>
                    </div>
                    <div className="space-y-0.5">
                      <div className="text-[12.5px] font-semibold text-[var(--ink)]">{ex.label}</div>
                      <p className="text-[11.5px] text-[var(--ink-secondary)] leading-snug">{ex.caption}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 px-4 py-3 text-[12px] text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="text-[var(--ink)]">Pro tip:</strong> Use the same sleeve brand and color across all your Atlas decks so pulling cards between decks takes seconds and stays tournament-consistent.
                </span>
                <button
                  type="button"
                  onClick={handlePrintSlips}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
                >
                  <Printer className="w-3 h-3" />
                  Print Binder Slips
                </button>
              </div>
            </section>

            {/* Your Auto-Assigned Deck Marks */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
                  Your deck mark legend
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenAddPoolCard}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Pool Staple
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 cursor-pointer"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    New Atlas Deck
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {atlasDecks.length === 0 ? (
                  <div className="col-span-full text-[13px] text-[var(--ink-muted)] p-6 text-center border border-dashed border-[var(--line)] rounded-xl">
                    Create your first Atlas Deck above — Vellum will automatically assign a distinct color Dot or Line here.
                  </div>
                ) : (
                  atlasDecks.map((d, idx) => (
                    <div key={d.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg border border-[var(--line-strong)] bg-[var(--bg)] flex items-center justify-center shrink-0">
                          {d.markStyle === 'line' ? (
                            <span className="w-[6px] h-5 rounded-[2px] border border-black/25" style={{ backgroundColor: d.color }} />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full border border-black/25" style={{ backgroundColor: d.color }} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-semibold truncate">{d.name}</div>
                          <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                            Pos {idx + 1} · {d.markStyle === 'line' ? 'Line' : 'Dot'} · {(d.poolCards || []).length} shared
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)]">
                        {ATLAS_MARK_PALETTE.find((c) => c.hex.toLowerCase() === String(d.color || '').toLowerCase())?.label || d.color}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        );
      })()}

      {/* Create Atlas Deck Modal */}
      {showCreateDeck && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={() => setShowCreateDeck(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateDeckSubmit}
            className="animate-modal w-full max-w-md rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] p-5 space-y-4"
            style={{ boxShadow: 'var(--shadow-float)' }}
          >
            <div>
              <h3 className="text-[17px] font-semibold">New Atlas Deck</h3>
              <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
                Independent from regular decks · split into Core Cards &amp; Global Pool.
              </p>
            </div>
            <div className="space-y-2.5">
              <input
                value={newDeckName}
                onChange={(e) => setNewDeckName(e.target.value)}
                placeholder="Deck name (e.g. Yuriko Tempo)"
                autoFocus
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
              />
              <select
                value={newDeckFormat}
                onChange={(e) => setNewDeckFormat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
              >
                <option value="Commander">Commander (EDH)</option>
                <option value="Modern">Modern</option>
                <option value="Standard">Standard</option>
                <option value="Pioneer">Pioneer</option>
              </select>
            </div>
            <div className="space-y-2">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Suggested Sleeve Mark Color
              </div>
              <div className="flex flex-wrap gap-2">
                {ATLAS_MARK_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setNewDeckColor(c.hex)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] cursor-pointer ${
                      newDeckColor === c.hex
                        ? 'border-[var(--ink)] bg-[var(--accent-soft)] font-semibold'
                        : 'border-[var(--line)] bg-[var(--bg)]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full border border-black/25" style={{ backgroundColor: c.hex }} />
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                Mark Style (Simple Edge Code)
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ATLAS_MARK_STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setNewDeckStyle(st.id)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left cursor-pointer ${
                      newDeckStyle === st.id
                        ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                        : 'border-[var(--line)] bg-[var(--bg)]'
                    }`}
                  >
                    <span className="w-6 h-6 rounded border border-[var(--line-strong)] bg-[var(--surface)] flex items-center justify-center shrink-0">
                      {st.id === 'line' ? (
                        <span className="w-[5px] h-3.5 rounded-[2px]" style={{ backgroundColor: newDeckColor }} />
                      ) : (
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: newDeckColor }} />
                      )}
                    </span>
                    <div>
                      <div className="text-[12px] font-semibold">{st.label}</div>
                      <div className="text-[10px] text-[var(--ink-muted)]">{st.desc}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={() => setShowCreateDeck(false)}
                className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newDeckName.trim()}
                className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                Create Atlas Deck
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Multi-Format Atlas Import & Review Window */}
      <AtlasImportModal
        open={importModalState.open}
        initialDeckId={importModalState.initialDeckId}
        atlasDecks={atlasDecks}
        atlasPool={atlasPool}
        ownedMap={ownedMap}
        wishlist={wishlist}
        getCard={getCard}
        scryfallCache={scryfallCache}
        onClose={() => setImportModalState({ open: false, initialDeckId: null })}
        onCacheCards={onCacheCards}
        onImportBundle={(bundle) => {
          const id = onImportAtlasBundle?.(bundle);
          if (id) {
            setSelectedDeckId(id);
            setSubTab('decks');
          }
        }}
        onNotify={onNotify}
      />

      <CardHoverPreview preview={hoverPreview} />
    </div>
  );
}
