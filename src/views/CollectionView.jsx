import React, { useMemo, useState } from 'react';
import {
  Search,
  LayoutGrid,
  List,
  Plus,
  Upload,
  Download,
  Sparkles,
  Minus,
  Heart,
  ShoppingBag,
  ArrowUpDown,
  X,
  FolderPlus,
  Pencil,
  Trash2,
  SlidersHorizontal,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ManaCost, ManaPip } from '../components/ManaSymbols.jsx';
import { exportCollectionCSV, formatUSD } from '../services/scryfall.js';
import { TRACKED_SETS } from '../data/seedData.js';

const BINDER_COLORS = ['#2864a8', '#2b6b4d', '#c7a24b', '#c44a32', '#6f5a8a', '#7c8087'];

function BinderModal({ open, initialBinder, onClose, onSave, onDelete }) {
  const [name, setName] = useState(initialBinder?.name || '');
  const [description, setDescription] = useState(initialBinder?.description || '');
  const [color, setColor] = useState(initialBinder?.color || '#2864a8');
  const [tradable, setTradable] = useState(initialBinder?.tradable ?? false);

  React.useEffect(() => {
    if (open) {
      setName(initialBinder?.name || '');
      setDescription(initialBinder?.description || '');
      setColor(initialBinder?.color || '#2864a8');
      setTradable(initialBinder?.tradable ?? false);
    }
  }, [open, initialBinder]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      id: initialBinder?.id || null,
      name: name.trim(),
      description: description.trim(),
      color,
      tradable,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-md rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-6 space-y-5"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-semibold tracking-[-0.02em]">
            {initialBinder ? 'Edit Binder' : 'Create Binder'}
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1">Binder Name</label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Modern Staples, Foil Dragons"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[14px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
          </div>
          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1">Description</label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional note about what goes inside"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
          </div>
          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1.5">Spine Color</label>
            <div className="flex items-center gap-2">
              {BINDER_COLORS.map((hex) => (
                <button
                  type="button"
                  key={hex}
                  onClick={() => setColor(hex)}
                  className={`w-7 h-7 rounded-full transition-transform cursor-pointer ${
                    color === hex ? 'ring-2 ring-offset-2 ring-[var(--ink)] scale-105' : 'opacity-70 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex, '--tw-ring-offset-color': 'var(--surface)' }}
                  aria-label={`Select color ${hex}`}
                />
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2.5 pt-1 text-[13px] text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={tradable}
              onChange={(e) => setTradable(e.target.checked)}
              className="w-4 h-4 accent-[var(--ink)] cursor-pointer"
            />
            Include by default in my Shareable Trade List
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          {initialBinder && onDelete ? (
            <button
              type="button"
              onClick={() => {
                onDelete(initialBinder.id);
                onClose();
              }}
              className="text-[12.5px] text-[var(--danger)] hover:underline cursor-pointer"
            >
              Delete Binder
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
            >
              {initialBinder ? 'Save' : 'Create'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'];
const CONDITIONS = ['All', 'NM', 'LP', 'MP', 'HP'];
const RARITIES = ['All', 'mythic', 'rare', 'uncommon', 'common'];

export function CollectionView({
  collection,
  binders = [],
  getCard,
  onInspectCard,
  onUpdateEntry,
  onDeleteEntry,
  onSaveBinder,
  onDeleteBinder,
  onOpenAddCard,
  onOpenImportExport,
  onAddToWishlist,
  onNotify,
}) {
  const [binderTab, setBinderTab] = useState('All Cards');
  const [binderModal, setBinderModal] = useState({ open: false, editing: null });
  const [query, setQuery] = useState('');
  const [selectedColors, setSelectedColors] = useState([]);
  const [rarity, setRarity] = useState('All');
  const [condition, setCondition] = useState('All');
  const [sortBy, setSortBy] = useState('value_desc');
  const [viewMode, setViewMode] = useState('grid');
  const [showSets, setShowSets] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const activeFilterCount =
    (selectedColors.length > 0 ? 1 : 0) +
    (rarity !== 'All' ? 1 : 0) +
    (condition !== 'All' ? 1 : 0);

  const binderNames = useMemo(() => binders.map((b) => b.name), [binders]);
  const binderTabs = useMemo(
    () => ['All Cards', ...binderNames, 'Foils', 'Favorites'],
    [binderNames]
  );
  React.useEffect(() => {
    if (!binderTabs.includes(binderTab)) setBinderTab('All Cards');
  }, [binderTabs, binderTab]);
  const liveSetOwned = useMemo(() => {
    const sets = {};
    for (const entry of collection) {
      const code = String(entry.set || getCard(entry.name)?.set || '').toUpperCase();
      if (!code) continue;
      if (!sets[code]) sets[code] = new Set();
      sets[code].add(entry.name.toLowerCase());
    }
    return sets;
  }, [collection, getCard]);
  const activeBinderObj = binders.find((b) => b.name === binderTab) || null;

  const toggleColor = (c) => {
    setSelectedColors((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
    );
  };

  const enriched = useMemo(() => {
    return collection.map((entry) => {
      const card = getCard(entry.name);
      const unitPrice = entry.foil
        ? card.usdFoil ?? (card.usd || 0) * 1.65
        : card.usd || 0;
      return {
        ...entry,
        card,
        unitPrice,
        totalPrice: unitPrice * entry.qty,
      };
    });
  }, [collection, getCard]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enriched
      .filter((item) => {
        if (binderTab === 'Foils' && !item.foil) return false;
        if (binderTab === 'Favorites' && !item.favorite) return false;
        if (
          binderTab !== 'All Cards' &&
          binderTab !== 'Foils' &&
          binderTab !== 'Favorites' &&
          item.binder !== binderTab
        ) {
          return false;
        }
        if (condition !== 'All' && item.condition !== condition) return false;
        if (rarity !== 'All' && item.card.rarity !== rarity) return false;
        if (selectedColors.length > 0) {
          const id = item.card.colorIdentity || [];
          if (selectedColors.includes('C') && id.length === 0) {
            // matches colorless
          } else {
            const match = selectedColors.some((c) => id.includes(c));
            if (!match) return false;
          }
        }
        if (q) {
          const hay = `${item.name} ${item.card.typeLine || ''} ${item.card.oracleText || ''} ${item.card.set || ''} ${item.card.setName || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'value_desc':
            return b.unitPrice - a.unitPrice;
          case 'value_asc':
            return a.unitPrice - b.unitPrice;
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'qty_desc':
            return b.qty - a.qty;
          case 'cmc_asc':
            return (a.card.cmc ?? 0) - (b.card.cmc ?? 0);
          case 'set_asc':
            return (a.card.set || '').localeCompare(b.card.set || '');
          default:
            return 0;
        }
      });
  }, [enriched, binderTab, query, selectedColors, rarity, condition, sortBy]);

  const totalFilteredValue = filtered.reduce((s, x) => s + x.totalPrice, 0);
  const totalFilteredCopies = filtered.reduce((s, x) => s + x.qty, 0);

  const handleExport = () => {
    if (onOpenImportExport) {
      onOpenImportExport({ tab: 'export', entries: filtered, label: binderTab });
      return;
    }
    exportCollectionCSV(filtered, getCard);
    onNotify?.(`Exported ${filtered.length} entries to CSV`);
  };

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[var(--line)] pb-4 sm:pb-5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Collection
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] sm:text-[13px] text-[var(--ink-secondary)] mt-1 font-mono-num">
            <span>{totalFilteredCopies} copies</span>
            <span>·</span>
            <span>{filtered.length} entries</span>
            <span>·</span>
            <span className="text-[var(--ink)] font-medium">{formatUSD(totalFilteredValue)}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar max-w-full pb-0.5 sm:pb-0">
          <button
            onClick={() => setShowSets((v) => !v)}
            className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full border text-[12px] sm:text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showSets
                ? 'bg-[var(--surface-subtle)] border-[var(--line-strong)] text-[var(--ink)]'
                : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            Sets
          </button>
          <button
            onClick={() => onOpenImportExport?.({ tab: 'import', entries: filtered, label: binderTab })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] sm:text-[12.5px] font-medium text-[var(--ink)] whitespace-nowrap shrink-0 hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] sm:text-[12.5px] font-medium text-[var(--ink)] whitespace-nowrap shrink-0 hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            onClick={onOpenAddCard}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] sm:text-[12.5px] font-medium whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            Add Card
          </button>
        </div>
      </div>

      {/* Collapsible Set Completion Strip */}
      {showSets && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 p-4 rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          {TRACKED_SETS.map((s) => {
            const ownedCount = liveSetOwned[s.code.toUpperCase()]?.size || 0;
            const pct = Math.min(100, Math.round((ownedCount / s.total) * 100));
            return (
              <div key={s.code} className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-semibold tracking-[0.06em] text-[var(--ink)]">
                    {s.code}
                  </span>
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    {pct}%
                  </span>
                </div>
                <div className="text-[12.5px] text-[var(--ink-secondary)] truncate">{s.name}</div>
                <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--ink)]"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  {ownedCount} / {s.total} unique owned
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Binder Tabs */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 min-w-0">
            {binderTabs.map((tab) => {
              const active = binderTab === tab;
              const bObj = binders.find((b) => b.name === tab);
              const count =
                tab === 'All Cards'
                  ? enriched.length
                  : tab === 'Foils'
                  ? enriched.filter((x) => x.foil).length
                  : tab === 'Favorites'
                  ? enriched.filter((x) => x.favorite).length
                  : enriched.filter((x) => x.binder === tab).length;
              return (
                <button
                  key={tab}
                  onClick={() => setBinderTab(tab)}
                  className={`relative pb-3 text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                    active ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {bObj && (
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: bObj.color }}
                    />
                  )}
                  <span>{tab}</span>
                  <span className="font-mono-num text-[11px] opacity-65">{count}</span>
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--ink)] rounded-full" />
                  )}
                </button>
              );
            })}
          </div>
          <button
            onClick={() => setBinderModal({ open: true, editing: null })}
            className="pb-2.5 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            New Binder
          </button>
        </div>

        {activeBinderObj && (
          <div className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-[var(--surface-subtle)]/65 text-[12.5px]">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: activeBinderObj.color }}
              />
              <span className="text-[var(--ink-secondary)] truncate">
                {activeBinderObj.description || 'Custom binder'}
              </span>
              {activeBinderObj.tradable && (
                <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)] shrink-0">
                  Tradable
                </span>
              )}
            </div>
            <button
              onClick={() => setBinderModal({ open: true, editing: activeBinderObj })}
              className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] shrink-0 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              Edit
            </button>
          </div>
        )}
      </div>

      {/* Filter Bar (collapsible on mobile so cards appear above the fold!) */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0">
          <div className="flex items-center gap-2 w-full sm:w-auto sm:flex-1 sm:min-w-[180px] sm:max-w-[260px]">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter name, type, set…"
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] placeholder:text-[var(--ink-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/15"
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              className={`sm:hidden inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-[12.5px] font-medium shrink-0 cursor-pointer ${
                mobileFiltersOpen || activeFilterCount > 0
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'bg-[var(--surface)] border-[var(--line-strong)] text-[var(--ink-secondary)]'
              }`}
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>

          <div
            className={`${
              mobileFiltersOpen ? 'flex' : 'hidden'
            } sm:flex flex-wrap xl:flex-nowrap items-center gap-2 w-full sm:w-auto`}
          >
            <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] shrink-0 max-w-full overflow-x-auto no-scrollbar">
              {COLORS.map((c) => {
                const active = selectedColors.includes(c);
                return (
                  <button
                    key={c}
                    onClick={() => toggleColor(c)}
                    className={`p-1 rounded-full transition-all cursor-pointer ${
                      active ? 'ring-2 ring-[var(--ink)] scale-105' : 'opacity-45 hover:opacity-100'
                    }`}
                    title={`Filter by ${c}`}
                  >
                    <ManaPip symbol={c} size="xs" />
                  </button>
                );
              })}
            </div>

            <select
              value={rarity}
              onChange={(e) => setRarity(e.target.value)}
              className="px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] capitalize cursor-pointer shrink-0"
            >
              {RARITIES.map((r) => (
                <option key={r} value={r}>
                  {r === 'All' ? 'All Rarities' : r}
                </option>
              ))}
            </select>

            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px] font-mono-num cursor-pointer shrink-0"
            >
              {CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? 'Any Cond.' : c}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
          <div className="inline-flex flex-1 sm:flex-none min-w-0 items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[12.5px]">
            <ArrowUpDown className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-transparent focus:outline-none cursor-pointer w-full sm:w-auto min-w-0"
            >
              <option value="value_desc">Value: High → Low</option>
              <option value="value_asc">Value: Low → High</option>
              <option value="name_asc">Name: A → Z</option>
              <option value="qty_desc">Quantity: High → Low</option>
              <option value="cmc_asc">Mana Value</option>
              <option value="set_asc">Set Code</option>
            </select>
          </div>

          <div className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              title="Gallery grid"
              aria-label="Gallery grid"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                viewMode === 'table'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
              title="Archival ledger table"
              aria-label="Archival ledger table"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-[var(--line-strong)] rounded-2xl">
          <div className="text-[15px] font-medium text-[var(--ink)]">No cards match these filters</div>
          <p className="text-[13px] text-[var(--ink-muted)] mt-1">
            Clear a filter or search Scryfall to catalog a new card.
          </p>
          <button
            onClick={() => {
              setQuery('');
              setSelectedColors([]);
              setRarity('All');
              setCondition('All');
              setBinderTab('All Cards');
            }}
            className="mt-4 px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* Gallery Plate Grid */
        <div
          key={`grid-${binderTab}`}
          className="animate-view grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-x-3 sm:gap-x-4 gap-y-5 sm:gap-y-6"
        >
          {filtered.map((item) => (
            <div key={item.id} className="group flex flex-col">
              <div
                onClick={() => onInspectCard(item.name)}
                className="relative aspect-[63/88] bg-transparent cursor-pointer transition-transform duration-300 ease-out group-hover:-translate-y-1"
                style={{ borderRadius: '4.8% / 3.45%' }}
              >
                <CardArtwork card={item.card} foil={item.foil} tilt className="w-full h-full drop-shadow-[0_14px_24px_rgba(16,18,22,0.22)]" />

                {/* Delete button (top-right, above tilt stacking context) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteEntry(item.id);
                  }}
                  className="absolute top-2 right-2 z-20 p-1.5 rounded-full bg-black/75 text-white hover:bg-[#b83324] backdrop-blur-sm opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200 cursor-pointer"
                  title={`Remove ${item.name} from collection`}
                  aria-label={`Remove ${item.name} from collection`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>

                {/* Hover quick controls (z-20 lifts above CardArtwork tilt z-index: 5) */}
                <div
                  className="absolute bottom-2 inset-x-2 z-20 flex items-center justify-between gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity duration-200"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="inline-flex items-center rounded-full bg-black/75 text-white backdrop-blur-sm overflow-hidden">
                    <button
                      onClick={() =>
                        item.qty <= 1
                          ? onDeleteEntry(item.id)
                          : onUpdateEntry(item.id, { qty: item.qty - 1 })
                      }
                      className="p-1.5 hover:bg-white/20 cursor-pointer"
                      title="Decrease"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => onUpdateEntry(item.id, { qty: item.qty + 1 })}
                      className="p-1.5 hover:bg-white/20 cursor-pointer"
                      title="Increase"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <button
                    onClick={() => onUpdateEntry(item.id, { favorite: !item.favorite })}
                    className={`p-1.5 rounded-full backdrop-blur-sm cursor-pointer ${
                      item.favorite ? 'bg-[#b43c2c] text-white' : 'bg-black/75 text-white hover:bg-white/25'
                    }`}
                    title="Favorite"
                  >
                    <Heart className="w-3 h-3" fill={item.favorite ? 'currentColor' : 'none'} />
                  </button>
                </div>
              </div>

              <div className="mt-2.5 px-0.5 space-y-0.5">
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    onClick={() => onInspectCard(item.name)}
                    className="text-[13px] font-medium text-[var(--ink)] truncate text-left hover:underline cursor-pointer"
                  >
                    {item.name}
                  </button>
                  {item.foil && (
                    <Sparkles className="w-3 h-3 text-[var(--ink-muted)] shrink-0" title="Foil" />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--ink-muted)]">
                  <span>
                    <strong className="text-[var(--ink)] font-medium">{item.qty}×</strong> · {item.card.set} · {item.condition}
                  </span>
                  <span className="text-[var(--ink)] font-medium">
                    {formatUSD(item.unitPrice)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Archival Ledger Table */
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] text-[10.5px] font-mono-num uppercase tracking-[0.07em] text-[var(--ink-muted)]">
                <th className="py-3 pl-4 pr-2 font-medium">Card</th>
                <th className="py-3 px-2 font-medium hidden xl:table-cell">Cost</th>
                <th className="py-3 px-2 font-medium">Finish</th>
                <th className="py-3 px-2 font-medium">Cond.</th>
                <th className="py-3 px-2 font-medium">Binder</th>
                <th className="py-3 px-2 font-medium">Qty</th>
                <th className="py-3 px-2 font-medium text-right whitespace-nowrap">Unit</th>
                <th className="py-3 px-2 font-medium text-right whitespace-nowrap">Total</th>
                <th className="py-3 pr-3 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-[12.5px]">
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  className="hover:bg-[var(--surface-subtle)]/55 transition-colors"
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <button
                      onClick={() => onInspectCard(item.name)}
                      className="flex items-center gap-2.5 text-left group cursor-pointer"
                    >
                      <CardArtwork
                        card={item.card}
                        variant="thumb"
                        foil={item.foil}
                        className="w-7 h-10 rounded-[3px] shrink-0 border border-[var(--line)]"
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--ink)] group-hover:underline truncate max-w-[180px] xl:max-w-[210px]">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-[var(--ink-muted)] truncate max-w-[180px] xl:max-w-[210px] font-mono-num">
                          {item.card.set} · {item.card.superType}
                        </div>
                      </div>
                    </button>
                  </td>
                  <td className="py-2.5 px-2 hidden xl:table-cell">
                    <ManaCost cost={item.card.manaCost} size="xs" />
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <button
                      onClick={() => onUpdateEntry(item.id, { foil: !item.foil })}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border cursor-pointer transition-colors ${
                        item.foil
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'border-[var(--line-strong)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      {item.foil && <Sparkles className="w-2.5 h-2.5" />}
                      {item.foil ? 'Foil' : 'Regular'}
                    </button>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <select
                      value={item.condition}
                      onChange={(e) => onUpdateEntry(item.id, { condition: e.target.value })}
                      className="font-mono-num text-[11.5px] bg-transparent border border-[var(--line)] rounded px-1.5 py-0.5 cursor-pointer"
                    >
                      {['NM', 'LP', 'MP', 'HP'].map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <select
                      value={item.binder}
                      onChange={(e) => onUpdateEntry(item.id, { binder: e.target.value })}
                      className="text-[11.5px] text-[var(--ink-secondary)] bg-transparent border border-[var(--line)] rounded px-1.5 py-0.5 whitespace-nowrap cursor-pointer"
                    >
                      {binderNames.map((b) => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    <div className="inline-flex items-center rounded border border-[var(--line-strong)]">
                      <button
                        onClick={() =>
                          item.qty <= 1
                            ? onDeleteEntry(item.id)
                            : onUpdateEntry(item.id, { qty: item.qty - 1 })
                        }
                        className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono-num text-[11.5px] px-1.5 font-medium">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => onUpdateEntry(item.id, { qty: item.qty + 1 })}
                        className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-[12px] text-[var(--ink-secondary)] whitespace-nowrap">
                    {formatUSD(item.unitPrice)}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-[12px] font-medium text-[var(--ink)] whitespace-nowrap">
                    {formatUSD(item.totalPrice)}
                  </td>
                  <td className="py-2.5 pr-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onAddToWishlist(item.name)}
                        className="p-1.5 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                        title="Add to Buy List"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(item.id)}
                        className="p-1.5 rounded-md text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                        title={`Delete ${item.name} from collection`}
                        aria-label={`Delete ${item.name} from collection`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <BinderModal
        open={binderModal.open}
        initialBinder={binderModal.editing}
        onClose={() => setBinderModal({ open: false, editing: null })}
        onSave={(data) => {
          onSaveBinder?.(data);
          if (data.name && binderModal.editing && binderModal.editing.name !== data.name) {
            setBinderTab(data.name);
          } else if (!binderModal.editing && data.name) {
            setBinderTab(data.name);
          }
        }}
        onDelete={
          binders.length > 1
            ? (id) => {
                onDeleteBinder?.(id);
                setBinderTab('All Cards');
              }
            : null
        }
      />
    </div>
  );
}
