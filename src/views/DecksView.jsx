import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Play,
  ArrowLeft,
  Download,
  Copy,
  Check,
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  List,
  Minus,
  Trash2,
  ShoppingBag,
  X,
  Upload,
  Printer,
  Share2,
  Lightbulb,
  Search,
  Loader2,
  Crown,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { CardHoverPreview } from '../components/CardHoverPreview.jsx';
import { PrintPickerModal } from '../components/PrintPickerModal.jsx';
import { DeckBuilderCoach } from '../components/decks/DeckBuilderCoach.jsx';
import { getSharedDeckUrl } from '../services/deckShare.js';
import { ColorIdentityPips, ManaCost, ManaPip } from '../components/ManaSymbols.jsx';
import {
  downloadTextFile,
  formatDecklistText,
  formatUSD,
  hypergeometricAtLeast,
  parseManaCost,
  searchScryfallCards,
} from '../services/scryfall.js';
import { BASIC_LANDS, FORMAT_RULES } from '../data/seedData.js';

function CommanderSearchPicker({ selectedCommander, onSelect, onClear }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (selectedCommander) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        let hits = await searchScryfallCards(`${trimmed} is:commander`, ctrl.signal);
        if (!hits.length) {
          hits = await searchScryfallCards(trimmed, ctrl.signal);
        }
        setResults(hits.slice(0, 8));
      } catch (err) {
        if (err.name !== 'AbortError') setResults([]);
      } finally {
        setLoading(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [query, selectedCommander]);

  const derivedColors = selectedCommander
    ? selectedCommander.colorIdentity?.length
      ? selectedCommander.colorIdentity
      : ['C']
    : [];

  if (selectedCommander) {
    return (
      <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-[var(--ink)] bg-[var(--accent-soft)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-14 rounded-md overflow-hidden border border-[var(--line)] shrink-0">
            <CardArtwork card={selectedCommander} variant="thumb" className="w-full h-full" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="text-[13px] font-semibold text-[var(--ink)] truncate">
              {selectedCommander.name}
            </div>
            <div className="flex items-center gap-1.5">
              <ColorIdentityPips colors={derivedColors} size="xs" />
              <span className="text-[10.5px] font-mono-num text-[var(--ink-muted)]">
                Color identity
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onClear();
            setQuery('');
          }}
          className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] font-medium cursor-pointer shrink-0"
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search your commander (e.g. Etali, Alela, Smaug)…"
          className="w-full pl-9 pr-9 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
        />
        {loading && (
          <Loader2 className="w-4 h-4 animate-spin text-[var(--ink-muted)] absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>
      {results.length > 0 && (
        <div className="max-h-[196px] overflow-y-auto rounded-xl border border-[var(--line)] bg-[var(--bg)] divide-y divide-[var(--line)]">
          {results.map((card) => (
            <button
              key={`${card.name}-${card.set}`}
              type="button"
              onClick={() => onSelect(card)}
              className="w-full flex items-center justify-between gap-2.5 px-3 py-2 hover:bg-[var(--surface-subtle)] text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-10 rounded-[3px] overflow-hidden border border-[var(--line)] shrink-0">
                  <CardArtwork card={card} variant="thumb" className="w-full h-full" />
                </div>
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--ink)] truncate">
                    {card.name}
                  </div>
                  <div className="text-[10.5px] text-[var(--ink-muted)] truncate">
                    {card.typeLine}
                  </div>
                </div>
              </div>
              <ColorIdentityPips
                colors={card.colorIdentity?.length ? card.colorIdentity : ['C']}
                size="xs"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AssignCommanderModal({ open, deckName, onClose, onAssign }) {
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (!open) setSelected(null);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 sm:p-6 space-y-4"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.02em]">Assign Commander</h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5">
              Sets the color identity of <strong>{deckName}</strong> automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <CommanderSearchPicker
          selectedCommander={selected}
          onSelect={setSelected}
          onClear={() => setSelected(null)}
        />

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selected}
            onClick={() => {
              onAssign(selected);
              onClose();
            }}
            className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            Set Commander
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function CreateDeckModal({ open, onClose, onCreate }) {
  const [format, setFormat] = useState('Commander');
  const [selectedCommander, setSelectedCommander] = useState(null);
  const [name, setName] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!open) {
      setSelectedCommander(null);
      setName('');
      setSubtitle('');
      setFormError('');
      setFormat('Commander');
    }
  }, [open]);

  if (!open) return null;

  const derivedColors = selectedCommander
    ? selectedCommander.colorIdentity?.length
      ? selectedCommander.colorIdentity
      : ['C']
    : [];

  const handleSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    if (format === 'Commander' && !selectedCommander) {
      setFormError('Choose your Commander first — the deck’s color identity is taken automatically from it.');
      return;
    }
    const finalName = name.trim() || selectedCommander?.name?.split(',')[0] || '';
    if (!finalName) {
      setFormError('Enter a deck name.');
      return;
    }
    onCreate({
      name: finalName,
      subtitle: subtitle.trim() || (selectedCommander ? `${selectedCommander.name} build` : 'Custom brew'),
      format,
      colors: derivedColors,
      commanderCard: format === 'Commander' ? selectedCommander : null,
    });
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl bg-[var(--surface)] border border-[var(--line)] p-5 sm:p-6 space-y-4"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-semibold tracking-[-0.02em]">Create New Deck</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Format first */}
          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1.5">Format</label>
            <div className="grid grid-cols-2 gap-2">
              {['Commander', 'Modern', 'Standard', 'Pioneer'].map((fmt) => (
                <button
                  type="button"
                  key={fmt}
                  onClick={() => {
                    setFormat(fmt);
                    setFormError('');
                  }}
                  className={`px-3 py-2 rounded-lg border text-[13px] font-medium cursor-pointer transition-colors ${
                    format === fmt
                      ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                      : 'border-[var(--line-strong)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          {/* Commander-first required step for Commander format */}
          {format === 'Commander' && (
            <div className="space-y-2">
              <label className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink)]">
                <Crown className="w-3.5 h-3.5 text-[#d8a962] shrink-0" />
                <span>Commander (sets color identity automatically)</span>
              </label>
              <CommanderSearchPicker
                selectedCommander={selectedCommander}
                onSelect={(card) => {
                  setSelectedCommander(card);
                  if (!name.trim()) setName(card.name.split(',')[0]);
                  setFormError('');
                }}
                onClear={() => setSelectedCommander(null)}
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1">Deck Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={selectedCommander ? selectedCommander.name.split(',')[0] : 'e.g. Dimir Reanimator'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[14px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
          </div>
          <div>
            <label className="block text-[12px] text-[var(--ink-secondary)] mb-1">Archetype Note</label>
            <input
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="e.g. Treasure ramp & burn"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[14px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
            />
          </div>
          {format !== 'Commander' && (
            <p className="text-[11.5px] text-[var(--ink-muted)]">
              Color identity automatically updates from the cards you add to this deck.
            </p>
          )}
        </div>

        {formError && (
          <div className="text-[12px] text-[var(--danger)] px-3 py-2 rounded-lg bg-[var(--danger-soft)]">
            {formError}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full text-[13px] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={format === 'Commander' && !selectedCommander}
            className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
          >
            Create Deck
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function ProxySheetModal({ open, deck, getCard, ownedMap, onClose }) {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'missing' | 'proxy'
  const [includeSideboard, setIncludeSideboard] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onAfterPrint = () => document.body.classList.remove('printing-proxies');
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      window.removeEventListener('afterprint', onAfterPrint);
      document.body.classList.remove('printing-proxies');
    };
  }, [open]);

  const counts = useMemo(() => {
    if (!deck) return { all: 0, missing: 0, proxy: 0 };
    let all = 0;
    let missing = 0;
    let proxy = 0;
    for (const c of deck.cards || []) {
      if (!includeSideboard && c.board === 'sideboard') continue;
      const qty = c.qty || 1;
      all += qty;
      const have = ownedMap?.[c.name] || 0;
      if (qty > have) missing += qty - have;
      if (c.proxy) proxy += qty;
    }
    return { all, missing, proxy };
  }, [deck, ownedMap, includeSideboard]);

  const cardsToPrint = useMemo(() => {
    if (!deck) return [];
    const list = [];
    for (const c of deck.cards || []) {
      if (!includeSideboard && c.board === 'sideboard') continue;
      const qty = c.qty || 1;
      let copies = 0;
      if (filterMode === 'all') {
        copies = qty;
      } else if (filterMode === 'missing') {
        const have = ownedMap?.[c.name] || 0;
        copies = Math.max(0, qty - have);
      } else if (filterMode === 'proxy') {
        copies = c.proxy ? qty : 0;
      }
      if (copies <= 0) continue;
      const card = getCard(c.name);
      for (let i = 0; i < copies; i++) {
        list.push({ key: `${c.board}-${c.name}-${i}`, name: c.name, card });
      }
    }
    return list;
  }, [deck, getCard, ownedMap, filterMode, includeSideboard]);

  if (!open || !deck) return null;

  const MAX_CARDS = 108;
  const displayed = cardsToPrint.slice(0, MAX_CARDS);
  const omittedCount = Math.max(0, cardsToPrint.length - displayed.length);

  const handlePrint = () => {
    if (!displayed.length) return;
    document.body.classList.add('printing-proxies');
    setTimeout(() => {
      try {
        window.print();
      } catch {
        document.body.classList.remove('printing-proxies');
      }
    }, 60);
  };

  return createPortal(
    <div
      id="vellum-print-sheet"
      className="fixed inset-0 z-[115] flex items-center justify-center p-3 sm:p-5 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Printable proxy sheet for ${deck.name}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="proxy-sheet-shell animate-modal w-full max-w-4xl max-h-[90dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="proxy-no-print flex flex-wrap items-start justify-between gap-3 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 border-b border-[var(--line)]">
          <div className="min-w-0 flex-1">
            <h2 className="text-[18px] font-semibold tracking-[-0.02em] truncate">
              Proxy Sheet · {deck.name}
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
              {displayed.length} card{displayed.length === 1 ? '' : 's'} · 63×88mm (3×3 per page) · Print at 100% scale
              {omittedCount > 0 ? ` · ${omittedCount} omitted` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
            aria-label="Close proxy sheet"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="proxy-no-print flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 border-b border-[var(--line)] bg-[var(--bg)]/50">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['all', `All (${counts.all})`],
              ['missing', `Missing (${counts.missing})`],
              ['proxy', `Proxy-Tagged (${counts.proxy})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilterMode(id)}
                className={`px-3 py-1.5 rounded-full text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  filterMode === id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border border-[var(--line-strong)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ink-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeSideboard}
                onChange={(e) => setIncludeSideboard(e.target.checked)}
                className="accent-[var(--ink)]"
              />
              Include sideboard
            </label>
            <button
              type="button"
              disabled={!displayed.length}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>

        <div className="proxy-grid-scroll flex-1 overflow-y-auto p-4 sm:p-6 bg-[var(--bg)]">
          {displayed.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-[13.5px] text-[var(--ink-secondary)]">
                {filterMode === 'missing'
                  ? 'You already own every card in this selection.'
                  : filterMode === 'proxy'
                  ? 'No cards in this deck are flagged as Proxy yet.'
                  : 'This deck has no cards yet.'}
              </p>
              {filterMode !== 'all' && counts.all > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className="px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
                >
                  Show All {counts.all} Cards
                </button>
              )}
            </div>
          ) : (
            <div className="proxy-grid grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-w-[680px] mx-auto">
              {displayed.map((item) => (
                <div
                  key={item.key}
                  className="proxy-card aspect-[63/88] border border-dashed border-[#999] overflow-hidden bg-white"
                >
                  <CardArtwork
                    card={item.card}
                    variant="normal"
                    loading="eager"
                    className="w-full h-full"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export function DecksView({
  decks,
  activeDeckId,
  sharedDeck = null,
  onSaveSharedDeck,
  onExitSharedDeck,
  onSelectDeck,
  getCard,
  ownedMap,
  onCreateDeck,
  onSetDeckCommander,
  onDeleteDeck,
  onUpdateDeckCardQty,
  onToggleDeckCardProxy,
  onMoveDeckCardBoard,
  onOpenAddCardToDeck,
  onAddSuggestedToDeck,
  onCacheCards,
  lastAddedDeckCard = null,
  onInspectCard,
  onPlaytestDeck,
  onOpenBuyListForDeck,
  onOpenImportDeck,
  onOpenImportExport,
  onShareToCommunity,
  onNotify,
  createModalOpen,
  setCreateModalOpen,
}) {
  const [groupBy, setGroupBy] = useState('type'); // 'type' | 'mv' | 'ownership'
  const [listMode, setListMode] = useState('visual'); // 'visual' | 'list'
  const [mvFilter, setMvFilter] = useState(null);
  const [folderFilter, setFolderFilter] = useState('All');
  const [copied, setCopied] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachPickingCard, setCoachPickingCard] = useState(null);
  const [assignCommanderOpen, setAssignCommanderOpen] = useState(false);
  const [proxySheetOpen, setProxySheetOpen] = useState(false);

  const activeDeck = sharedDeck || decks.find((d) => d.id === activeDeckId) || null;
  const isSharedView = Boolean(sharedDeck);

  const deckAnalysis = useMemo(() => {
    if (!activeDeck) return null;
    const rule = FORMAT_RULES[activeDeck.format] || FORMAT_RULES.Commander;

    let mainCount = 0;
    let cmdrCount = 0;
    let sideCount = 0;
    let ownedMain = 0;
    let missingMain = 0;
    let missingCost = 0;
    let totalValue = 0;
    let nonlandCount = 0;
const ANY_NUMBER_CARDS = new Set([
  'Relentless Rats',
  'Shadowborn Apostle',
  'Persistent Petitioners',
  "Dragon's Approach",
  'Hare Apparent',
  'Slime Against Humanity',
  'Nazgûl',
  'Rat Colony',
  'Tempest Hawk',
]);

    let mvSum = 0;

    const curve = Array.from({ length: 8 }, (_, i) => ({ mv: i, label: i === 7 ? '7+' : String(i), count: 0 }));
    const colorPips = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };
    const typeCounts = {};
    const issues = [];

    for (const entry of activeDeck.cards) {
      const card = getCard(entry.name);
      const ownedQty = ownedMap[entry.name] || 0;
      const have = Math.min(ownedQty, entry.qty);
      const miss = Math.max(0, entry.qty - ownedQty);

      if (entry.board === 'sideboard') {
        sideCount += entry.qty;
        const fmtKey = activeDeck.format.toLowerCase();
        const legality = card.legalities?.[fmtKey];
        if (legality === 'banned') {
          issues.push(`${entry.name} (Sideboard) is banned in ${activeDeck.format}`);
        } else if (legality === 'not_legal') {
          issues.push(`${entry.name} (Sideboard) is not legal in ${activeDeck.format}`);
        }
        continue;
      }

      if (entry.board === 'commander') cmdrCount += entry.qty;
      mainCount += entry.qty;
      ownedMain += have;
      if (!entry.proxy) {
        missingMain += miss;
        missingCost += (card.usd || 0) * miss;
      }
      totalValue += (card.usd || 0) * entry.qty;

      const st = card.superType || 'Other';
      typeCounts[st] = (typeCounts[st] || 0) + entry.qty;

      if (st !== 'Land' && entry.board !== 'commander') {
        nonlandCount += entry.qty;
        const mv = Math.min(7, Math.floor(card.cmc || 0));
        curve[mv].count += entry.qty;
        mvSum += (card.cmc || 0) * entry.qty;
      }

      const syms = parseManaCost(card.manaCost);
      for (const s of syms) {
        const clean = s.replace(/[{}]/g, '').toUpperCase();
        if (colorPips[clean] !== undefined) colorPips[clean] += entry.qty;
        else if (clean.includes('/')) {
          clean.split('/').forEach((p) => {
            if (['W', 'U', 'B', 'R', 'G'].includes(p)) colorPips[p] += entry.qty * 0.5;
          });
        }
      }

      // Legality check (including Commander color identity & any-number exceptions!)
      const fmtKey = activeDeck.format.toLowerCase();
      if (card.legalities?.[fmtKey] === 'banned') {
        issues.push(`${entry.name} is banned in ${activeDeck.format}.`);
      } else if (card.legalities?.[fmtKey] === 'not_legal') {
        issues.push(`${entry.name} is not legal in ${activeDeck.format}.`);
      }
      if (activeDeck.format === 'Commander' && entry.board !== 'commander') {
        const deckIdSet = new Set(activeDeck.colors || []);
        const offColors = (card.colorIdentity || []).filter((c) => c !== 'C' && !deckIdSet.has(c));
        if (offColors.length > 0 && (card.colorIdentity || []).length > 0) {
          issues.push(`${entry.name} violates Commander color identity (${offColors.join('')}).`);
        }
      }
      const allowsAnyNumber = BASIC_LANDS.has(entry.name) || ANY_NUMBER_CARDS.has(entry.name);
      if (rule.singleton && entry.qty > 1 && !allowsAnyNumber) {
        issues.push(`${entry.name} exceeds singleton limit (${entry.qty} copies).`);
      }
      if (!rule.singleton && entry.qty > 4 && !allowsAnyNumber) {
        issues.push(`${entry.name} exceeds 4-copy limit (${entry.qty} copies).`);
      }
    }

    if (activeDeck.format === 'Commander' && cmdrCount === 0) {
      issues.unshift('Commander deck has no commander assigned.');
    }
    if (mainCount !== rule.mainSize) {
      issues.unshift(`Deck has ${mainCount}/${rule.mainSize} main cards.`);
    }
    if (sideCount > rule.maxSideboard) {
      issues.push(
        rule.maxSideboard === 0
          ? `${activeDeck.format} does not allow a sideboard (${sideCount} cards).`
          : `Sideboard exceeds ${rule.maxSideboard} cards (${sideCount}).`
      );
    }

    const totalPips = ['W', 'U', 'B', 'R', 'G'].reduce((a, k) => a + (colorPips[k] || 0), 0) || 1;
    const maxCurve = Math.max(...curve.map((c) => c.count), 1);
    const landCount = typeCounts.Land || 0;
    const lowCostSpells = (curve[0]?.count || 0) + (curve[1]?.count || 0);
    const earlySpells = lowCostSpells + (curve[2]?.count || 0);
    const librarySize = Math.max(1, mainCount - cmdrCount);

    // Exact hypergeometric opening hand & draw probabilities (uses 99-card library in Commander!)
    const odds = {
      t1Play: Math.round(hypergeometricAtLeast(librarySize, lowCostSpells, 7, 1) * 100),
      t2Play: Math.round(hypergeometricAtLeast(librarySize, earlySpells, 8, 1) * 100),
      t3Land: Math.round(hypergeometricAtLeast(librarySize, landCount, 9, 3) * 100),
      t4Land: Math.round(hypergeometricAtLeast(librarySize, landCount, 10, 4) * 100),
      openerLands: Math.round(hypergeometricAtLeast(librarySize, landCount, 7, 2) * 100),
    };

    return {
      rule,
      mainCount,
      cmdrCount,
      sideCount,
      ownedMain,
      missingMain,
      missingCost,
      totalValue,
      avgMV: nonlandCount > 0 ? mvSum / nonlandCount : 0,
      curve,
      maxCurve,
      colorPips,
      totalPips,
      typeCounts,
      issues,
      odds,
      completionPct: mainCount > 0 ? Math.round((ownedMain / mainCount) * 100) : 0,
    };
  }, [activeDeck, getCard, ownedMap]);

  const groupedSections = useMemo(() => {
    if (!activeDeck) return [];
    const filtered = activeDeck.cards.filter((entry) => {
      if (mvFilter === null) return true;
      const card = getCard(entry.name);
      if (card.superType === 'Land') return false;
      const mv = Math.min(7, Math.floor(card.cmc || 0));
      return mv === mvFilter;
    });

    const groups = new Map();
    const put = (key, item) => {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    };

    for (const entry of filtered) {
      const card = getCard(entry.name);
      if (entry.board === 'sideboard') {
        put('Sideboard', { entry, card });
        continue;
      }
      if (entry.board === 'commander') {
        put('Commander', { entry, card });
        continue;
      }
      if (groupBy === 'type') {
        put(card.superType || 'Other', { entry, card });
      } else if (groupBy === 'mv') {
        if (card.superType === 'Land') put('Lands', { entry, card });
        else put(`Mana Value ${Math.min(7, Math.floor(card.cmc || 0))}${card.cmc >= 7 ? '+' : ''}`, { entry, card });
      } else {
        const have = ownedMap[entry.name] || 0;
        if (entry.proxy) put('Proxied', { entry, card });
        else if (have >= entry.qty) put('Owned', { entry, card });
        else put('Missing', { entry, card });
      }
    }

    const order =
      groupBy === 'type'
        ? ['Commander', 'Creature', 'Planeswalker', 'Instant', 'Sorcery', 'Enchantment', 'Artifact', 'Land', 'Other', 'Sideboard']
        : groupBy === 'ownership'
        ? ['Commander', 'Owned', 'Proxied', 'Missing', 'Sideboard']
        : ['Commander', 'Mana Value 0', 'Mana Value 1', 'Mana Value 2', 'Mana Value 3', 'Mana Value 4', 'Mana Value 5', 'Mana Value 6', 'Mana Value 7+', 'Lands', 'Sideboard'];

    return order
      .filter((k) => groups.has(k))
      .map((k) => ({
        title: k,
        items: groups.get(k).sort((a, b) => a.entry.name.localeCompare(b.entry.name)),
        count: groups.get(k).reduce((s, x) => s + x.entry.qty, 0),
      }));
  }, [activeDeck, groupBy, mvFilter, getCard, ownedMap]);

  const handleCopyDeck = () => {
    if (!activeDeck) return;
    navigator.clipboard?.writeText(formatDecklistText(activeDeck));
    setCopied(true);
    onNotify?.('Copied Arena/MTGO decklist to clipboard');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadDeck = () => {
    if (!activeDeck) return;
    if (onOpenImportExport) {
      onOpenImportExport({ tab: 'export', deckId: activeDeck.id });
      return;
    }
    downloadTextFile(`${activeDeck.name.toLowerCase().replace(/\s+/g, '-')}.txt`, formatDecklistText(activeDeck));
    onNotify?.(`Exported ${activeDeck.name}.txt`);
  };

  // --- DECK LIBRARY VIEW ---
  if (!activeDeck) {
    const folderTabs = ['All', 'Commander', 'Modern', 'Standard', 'Brewing', 'Competitive', 'Casual'];
    const filteredDecks = decks.filter((d) => {
      if (folderFilter === 'All') return true;
      return d.format === folderFilter || d.folder === folderFilter;
    });

    return (
      <div className="animate-view space-y-6 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-6">
          <div>
            <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
              Decks
            </h1>
            <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
              Construct, analyze mana curves, check draw odds, and track missing copies per build.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                onOpenImportExport
                  ? onOpenImportExport({ tab: 'import', deckId: null })
                  : onOpenImportDeck?.()
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import
            </button>
            <button
              onClick={() => setCreateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Deck
            </button>
          </div>
        </div>

        {/* Folder / Format Filter Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {folderTabs.map((tab) => {
            const count =
              tab === 'All'
                ? decks.length
                : decks.filter((d) => d.format === tab || d.folder === tab).length;
            if (tab !== 'All' && count === 0) return null;
            const active = folderFilter === tab;
            return (
              <button
                key={tab}
                onClick={() => setFolderFilter(tab)}
                className={`px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {tab}
                <span className="font-mono-num text-[11px] ml-1.5 opacity-65">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredDecks.map((deck) => {
            const cover = getCard(deck.coverCard || deck.commander || deck.cards[0]?.name);
            let req = 0;
            let own = 0;
            let val = 0;
            for (const c of deck.cards) {
              if (c.board === 'sideboard') continue;
              const cd = getCard(c.name);
              req += c.qty;
              own += Math.min(ownedMap[c.name] || 0, c.qty);
              val += (cd.usd || 0) * c.qty;
            }
            const pct = req > 0 ? Math.round((own / req) * 100) : 0;
            const rule = FORMAT_RULES[deck.format] || FORMAT_RULES.Commander;

            return (
              <article
                key={deck.id}
                className="group rounded-[14px] border border-[var(--line)] bg-[var(--surface)] overflow-hidden plate-ticks flex flex-col transition-colors hover:border-[var(--line-strong)]"
              >
                <div
                  className="relative aspect-[16/9] cursor-pointer overflow-hidden"
                  onClick={() => onSelectDeck(deck.id)}
                >
                  <CardArtwork
                    card={cover}
                    variant="art_crop"
                    className="w-full h-full transition-transform duration-500 ease-out group-hover:scale-[1.04]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="font-mono-num text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded-full bg-black/60 text-white backdrop-blur-sm">
                      {deck.format}
                    </span>
                    <span className="font-mono-num text-[10px] px-2 py-0.5 rounded-full bg-black/60 text-white/90 backdrop-blur-sm">
                      {req}/{rule.mainSize}
                    </span>
                  </div>
                  <div className="absolute top-3 right-3">
                    <ColorIdentityPips colors={deck.colors} size="xs" />
                  </div>
                  <div className="absolute bottom-3.5 left-4 right-4 text-white">
                    <h2 className="text-[21px] font-semibold tracking-[-0.025em] leading-tight">
                      {deck.name}
                    </h2>
                    <p className="text-[12.5px] text-white/75 mt-0.5 truncate">{deck.subtitle}</p>
                  </div>
                </div>

                <div className="p-4 flex flex-col gap-3.5 flex-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--ink-secondary)]">
                        {own} of {req} owned
                      </span>
                      <span className="font-mono-num font-medium">{pct}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct === 100 ? 'var(--positive)' : 'var(--ink)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-[var(--line)] mt-auto">
                    <span className="font-mono-num text-[13px] font-medium">
                      {formatUSD(val)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onPlaytestDeck(deck.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-[var(--line)] text-[12px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Goldfish
                      </button>
                      <button
                        onClick={() => onSelectDeck(deck.id)}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-medium hover:opacity-90 cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <CreateDeckModal
          open={createModalOpen}
          onClose={() => setCreateModalOpen(false)}
          onCreate={onCreateDeck}
        />
      </div>
    );
  }

  // --- INTERACTIVE DECKBUILDER STUDIO ---
  const cover = getCard(activeDeck.coverCard || activeDeck.commander || activeDeck.cards[0]?.name);
  const {
    rule,
    mainCount,
    sideCount,
    missingMain,
    missingCost,
    totalValue,
    avgMV,
    curve,
    maxCurve,
    colorPips,
    totalPips,
    issues,
    odds,
    completionPct,
  } = deckAnalysis;

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Read-Only Shared Deck Banner (#deck= link) */}
      {isSharedView && (
        <div className="rounded-2xl border border-[#d8a962]/50 bg-[#d8a962]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13px]">
            <strong className="text-[var(--ink)]">Shared Read-Only Deck</strong>
            <span className="text-[var(--ink-secondary)]"> — Save a copy to edit, track owned singles, or playtest it.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSaveSharedDeck?.(activeDeck)}
              className="px-3.5 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12px] font-semibold cursor-pointer"
            >
              Save Copy to My Decks
            </button>
            <button
              type="button"
              onClick={() => onPlaytestDeck?.(activeDeck.id)}
              className="px-3 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium cursor-pointer"
            >
              Playtest
            </button>
            <button
              type="button"
              onClick={() => onExitSharedDeck?.()}
              className="px-3 py-1.5 rounded-full border border-[var(--line)] text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {/* Back Breadcrumb & Wrapping Action Bar (prevents mobile overflow!) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          onClick={() => {
            setMvFilter(null);
            onSelectDeck(null);
          }}
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          All Decks
        </button>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            onClick={handleCopyDeck}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy List'}
          </button>
          <button
            onClick={() =>
              onOpenImportExport
                ? onOpenImportExport({ tab: 'import', deckId: activeDeck.id })
                : onOpenImportDeck?.()
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import
          </button>
          <button
            type="button"
            onClick={() => setProxySheetOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            title="Open printable 3×3 proxy sheet (63×88mm with cut lines)"
          >
            <Printer className="w-3.5 h-3.5" />
            Proxies
          </button>
          <button
            type="button"
            onClick={async () => {
              const url = getSharedDeckUrl(activeDeck);
              if (!url) return;
              try {
                await navigator.clipboard.writeText(url);
                onNotify?.(`Copied read-only share link for "${activeDeck.name}"`);
              } catch {
                window.prompt('Copy this shareable deck link:', url);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            title="Copy read-only shareable deck link (#deck=...)"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share Link
          </button>
          {!isSharedView && onShareToCommunity && (
            <button
              type="button"
              onClick={() => onShareToCommunity(activeDeck)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
              title="Post this deck to your Friends Community Feed"
            >
              Post to Feed
            </button>
          )}
          <button
            onClick={handleDownloadDeck}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          {!isSharedView && (
            <button
              onClick={() => {
                if (window.confirm(`Delete deck "${activeDeck.name}"?`)) {
                  onDeleteDeck(activeDeck.id);
                }
              }}
              className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
              title="Delete deck"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Deck Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[var(--line)] min-h-[190px] flex items-end plate-ticks">
        <div className="absolute inset-0">
          <CardArtwork card={cover} variant="art_crop" loading="eager" className="w-full h-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/50 to-black/20" />
        </div>

        <div className="relative z-10 w-full p-4 sm:p-6 md:p-7 flex flex-wrap items-end justify-between gap-4 sm:gap-6 text-white">
          <div className="space-y-2 max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-[10.5px] uppercase tracking-[0.12em] px-2.5 py-0.5 rounded-full bg-white/18 backdrop-blur-sm">
                {activeDeck.format}
              </span>
              <span
                className={`inline-flex items-center gap-1 font-mono-num text-[10.5px] px-2.5 py-0.5 rounded-full backdrop-blur-sm ${
                  issues.length === 0
                    ? 'bg-[#2b6b4d]/85 text-white'
                    : 'bg-[#9a6213]/85 text-white'
                }`}
              >
                {issues.length === 0 ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <AlertTriangle className="w-3 h-3" />
                )}
                {issues.length === 0 ? 'Legal' : `${issues.length} notice${issues.length > 1 ? 's' : ''}`}
              </span>
              <ColorIdentityPips colors={activeDeck.colors} size="xs" />
            </div>
            <h1 className="text-[26px] sm:text-[32px] md:text-[38px] font-semibold tracking-[-0.03em] leading-none">
              {activeDeck.name}
            </h1>
            <p className="text-[13.5px] text-white/80">
              {activeDeck.subtitle} · <span className="font-mono-num">{mainCount}/{rule.mainSize} main</span>
              {sideCount > 0 && <span className="font-mono-num"> · {sideCount} sideboard</span>}
              {' · '}
              <span className="font-mono-num">{formatUSD(totalValue)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {missingMain > 0 && (
              <button
                onClick={() => onOpenBuyListForDeck(activeDeck.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[13px] font-medium backdrop-blur-sm hover:bg-white/25 transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Buy {missingMain} Missing ({formatUSD(missingCost)})
              </button>
            )}
            <button
              onClick={() => setCoachOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full border text-[13px] font-medium backdrop-blur-sm transition-colors cursor-pointer ${
                coachOpen
                  ? 'bg-[#d8a962] border-[#d8a962] text-[#15171a]'
                  : 'bg-white/15 border-white/30 text-white hover:bg-white/25'
              }`}
              title="Open Deck Builder Coach (bracket baseline, live feedback & card suggestions)"
            >
              <Lightbulb className="w-4 h-4" />
              Builder Coach
            </button>
            <button
              onClick={() => onPlaytestDeck(activeDeck.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 border border-white/30 text-white text-[13px] font-medium backdrop-blur-sm hover:bg-white/25 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Playtest
            </button>
            <button
              onClick={() => onOpenAddCardToDeck(activeDeck.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#15171a] text-[13px] font-medium hover:bg-white/90 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Card
            </button>
          </div>
        </div>
      </div>

      {/* Builder Coach Panel (toggled from Deck Banner) */}
      {coachOpen && !isSharedView && (
        <DeckBuilderCoach
          deck={activeDeck}
          getCard={getCard}
          ownedMap={ownedMap}
          lastAddedCard={lastAddedDeckCard?.deckId === activeDeck.id ? lastAddedDeckCard.name : null}
          onClose={() => setCoachOpen(false)}
          onAddSuggestedCard={(card) => setCoachPickingCard(card)}
          onInspectCard={onInspectCard}
          onCacheCards={onCacheCards}
        />
      )}

      {/* Analytics Row: Mana Curve + Color Distribution + Ownership & Legality */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
        {/* Mana Curve */}
        <div className="lg:col-span-5 space-y-3 lg:border-r border-[var(--line)] lg:pr-6">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold">Mana Curve</div>
            <div className="flex items-center gap-2 text-[11.5px] font-mono-num text-[var(--ink-muted)]">
              <span>Avg MV {avgMV.toFixed(2)}</span>
              {mvFilter !== null && (
                <button
                  onClick={() => setMvFilter(null)}
                  className="text-[var(--ink)] underline cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-8 gap-2 items-end h-[112px] pt-4">
            {curve.map((bucket) => {
              const heightPct = bucket.count > 0 ? Math.max(10, (bucket.count / maxCurve) * 100) : 0;
              const active = mvFilter === bucket.mv;
              return (
                <button
                  key={bucket.mv}
                  onClick={() => setMvFilter(active ? null : bucket.mv)}
                  className="flex flex-col items-center justify-end h-full gap-1.5 group cursor-pointer"
                  title={`Filter MV ${bucket.label} (${bucket.count} spells)`}
                >
                  <span className="font-mono-num text-[10px] text-[var(--ink-muted)] group-hover:text-[var(--ink)]">
                    {bucket.count || ''}
                  </span>
                  <div className="w-full h-[68px] flex items-end rounded-sm bg-[var(--surface-subtle)]/70 overflow-hidden">
                    <div
                      className="w-full rounded-t-[3px] transition-all duration-300"
                      style={{
                        height: `${heightPct}%`,
                        backgroundColor: active ? 'var(--mana-u)' : 'var(--ink)',
                        opacity: mvFilter !== null && !active ? 0.3 : 1,
                      }}
                    />
                  </div>
                  <span
                    className={`font-mono-num text-[11px] ${
                      active ? 'text-[var(--ink)] font-semibold' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {bucket.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pip Breakdown */}
        <div className="lg:col-span-3 space-y-3 lg:border-r border-[var(--line)] lg:pr-6">
          <div className="flex items-center justify-between">
            <div className="text-[13px] font-semibold">Mana Pips</div>
            <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">{totalPips} symbols</span>
          </div>
          <div className="h-3 rounded-full overflow-hidden flex bg-[var(--surface-subtle)]">
            {[
              ['W', 'var(--mana-w)'],
              ['U', 'var(--mana-u)'],
              ['B', 'var(--mana-b)'],
              ['R', 'var(--mana-r)'],
              ['G', 'var(--mana-g)'],
            ].map(([c, col]) => {
              const pct = (colorPips[c] / totalPips) * 100;
              if (pct <= 0) return null;
              return (
                <div
                  key={c}
                  style={{ width: `${pct}%`, backgroundColor: col }}
                  title={`${c}: ${colorPips[c]} pips`}
                />
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            {['W', 'U', 'B', 'R', 'G'].map((c) => {
              if (colorPips[c] === 0 && !activeDeck.colors.includes(c)) return null;
              return (
                <div key={c} className="flex items-center gap-1.5 font-mono-num text-[12px]">
                  <ManaPip symbol={c} size="xs" />
                  <span>{colorPips[c]}</span>
                </div>
              );
            })}
          </div>
          <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between text-[12px]">
            <span className="text-[var(--ink-secondary)]">Ownership</span>
            <span className="font-mono-num font-medium">
              {completionPct}% owned
            </span>
          </div>
        </div>

        {/* Legality Checklist */}
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[13px] font-semibold">Legality Check</div>
            {activeDeck.format === 'Commander' && !activeDeck.commander && !isSharedView && onSetDeckCommander && (
              <button
                type="button"
                onClick={() => setAssignCommanderOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-medium cursor-pointer hover:opacity-90 shrink-0"
              >
                <Crown className="w-3 h-3" />
                Assign Commander
              </button>
            )}
          </div>
          {issues.length === 0 ? (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--positive-soft)] text-[var(--positive)] text-[12.5px]">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-medium">Ready to sleeve for {activeDeck.format}</div>
                <div className="opacity-85 text-[11.5px] mt-0.5">
                  Card count, copy limits, and banned list checks passed.
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[115px] overflow-y-auto pr-1">
              {issues.map((issue, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 px-2.5 py-1.5 rounded-md bg-[var(--warning-soft)] text-[var(--warning)] text-[12px]"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{issue}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Hypergeometric Draw Odds Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-[12px]">
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-0.5">
          <span className="text-[var(--ink-muted)]">2+ lands in opener</span>
          <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">{odds.openerLands}%</span>
        </div>
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-0.5">
          <span className="text-[var(--ink-muted)]">3+ lands by Turn 3</span>
          <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">{odds.t3Land}%</span>
        </div>
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-0.5">
          <span className="text-[var(--ink-muted)]">4+ lands by Turn 4</span>
          <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">{odds.t4Land}%</span>
        </div>
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-0.5">
          <span className="text-[var(--ink-muted)]">Turn 1 play (≤1 MV)</span>
          <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">{odds.t1Play}%</span>
        </div>
        <div className="flex items-center justify-between sm:flex-col sm:items-start gap-0.5 col-span-2 sm:col-span-1">
          <span className="text-[var(--ink-muted)]">Early spell (≤2 MV)</span>
          <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">{odds.t2Play}%</span>
        </div>
      </div>

      {/* Grouping & View Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5 text-[12.5px]">
          {[
            ['type', 'By Type'],
            ['mv', 'By Mana Value'],
            ['ownership', 'By Ownership'],
          ].map(([k, label]) => (
            <button
              key={k}
              onClick={() => setGroupBy(k)}
              className={`px-3.5 py-1.5 rounded-full font-medium transition-colors cursor-pointer ${
                groupBy === k
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
          <button
            onClick={() => setListMode('visual')}
            className={`p-1.5 rounded-md cursor-pointer ${
              listMode === 'visual' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
            }`}
            title="Visual grid"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            onClick={() => setListMode('list')}
            className={`p-1.5 rounded-md cursor-pointer ${
              listMode === 'list' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
            }`}
            title="Compact list"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Deck Sections */}
      {groupedSections.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-[var(--line-strong)] rounded-2xl">
          <p className="text-[14px] text-[var(--ink-secondary)]">
            {mvFilter !== null ? `No spells at mana value ${mvFilter}.` : 'This deck is empty.'}
          </p>
          <button
            onClick={() =>
              mvFilter !== null ? setMvFilter(null) : onOpenAddCardToDeck(activeDeck.id)
            }
            className="mt-3 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium cursor-pointer"
          >
            {mvFilter !== null ? 'Show All Cards' : 'Add First Card'}
          </button>
        </div>
      ) : listMode === 'visual' ? (
        <div className="space-y-8">
          {groupedSections.map((section) => (
            <section key={section.title} className="space-y-3">
              <div className="flex items-baseline gap-2.5 border-b border-[var(--line)] pb-2">
                <h2 className="text-[15px] font-semibold tracking-[-0.015em]">{section.title}</h2>
                <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
                  {section.count}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
                {section.items.map(({ entry, card }) => {
                  const have = ownedMap[entry.name] || 0;
                  const missing = Math.max(0, entry.qty - have);
                  return (
                    <div key={`${entry.board}-${entry.name}`} className="group flex flex-col">
                      <div
                        onClick={() => onInspectCard(entry.name)}
                        onMouseEnter={(e) =>
                          setHoverPreview({ card, name: entry.name, x: e.clientX, y: e.clientY })
                        }
                        onMouseMove={(e) =>
                          setHoverPreview((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : null))
                        }
                        onMouseLeave={() => setHoverPreview(null)}
                        className="relative aspect-[63/88] rounded-[10px] overflow-hidden cursor-pointer plate-ticks transition-transform duration-300 ease-out group-hover:-translate-y-1"
                        style={{ boxShadow: 'var(--shadow-card)' }}
                      >
                        <CardArtwork card={card} className="w-full h-full" />

                        {/* Delete card button (top-right, above hover preview) */}
                        {!isSharedView && (
                          <button
                            type="button"
                            onMouseEnter={() => setHoverPreview(null)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setHoverPreview(null);
                              onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, -entry.qty);
                            }}
                            className="absolute top-2 right-2 z-20 p-1.5 rounded-full bg-black/75 text-white hover:bg-[#b83324] backdrop-blur-sm opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                            title={`Remove ${entry.name} from deck`}
                            aria-label={`Remove ${entry.name} from deck`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}

                        <div
                          className="absolute bottom-2 inset-x-2 z-20 flex items-center justify-between opacity-100 sm:opacity-0 sm:group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity"
                          onMouseEnter={() => setHoverPreview(null)}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center rounded-full bg-black/75 text-white overflow-hidden">
                            <button
                              onClick={() => onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, -1)}
                              aria-label={`Remove one ${entry.name}`}
                              className="p-1.5 hover:bg-white/20 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, 1)}
                              aria-label={`Add one ${entry.name}`}
                              className="p-1.5 hover:bg-white/20 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <button
                            onClick={() => onToggleDeckCardProxy(activeDeck.id, entry.name, entry.board)}
                            className="px-2 py-1 rounded-full bg-black/75 text-white text-[10px] hover:bg-white/25 cursor-pointer"
                          >
                            {entry.proxy ? 'Unproxy' : 'Proxy'}
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 px-0.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[12px]">
                          <span className="truncate font-medium text-[var(--ink)]">{entry.name}</span>
                          <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                            {formatUSD(card.usd || 0)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono-num text-[10.5px]">
                          <span className="text-[var(--ink-secondary)] font-medium">{entry.qty}×</span>
                          {entry.proxy ? (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--accent-seal)] text-[#15171a]">
                              Proxy
                            </span>
                          ) : missing > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-[var(--danger-soft)] text-[var(--danger)] font-medium">
                              Need {missing}
                            </span>
                          ) : (() => {
                            const otherDeck = decks.find(
                              (d) => d.id !== activeDeck.id && d.cards.some((c) => c.name === entry.name && c.board !== 'sideboard' && !c.proxy)
                            );
                            return (
                              <>
                                <span className="text-[var(--positive)]">Owned</span>
                                {otherDeck && (
                                  <span className="px-1 py-0.5 rounded border border-[var(--line)] text-[9px] text-[var(--ink-muted)] truncate max-w-[96px]" title={`Also used in ${otherDeck.name}`}>
                                    In {otherDeck.name.split(' ')[0]}
                                  </span>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {groupedSections.map((section) => (
            <section
              key={section.title}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden"
            >
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--line)] bg-[var(--surface-subtle)]/50">
                <span className="text-[13px] font-semibold">{section.title}</span>
                <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
                  {section.count}
                </span>
              </div>
              <div className="divide-y divide-[var(--line)]">
                {section.items.map(({ entry, card }) => {
                  const have = ownedMap[entry.name] || 0;
                  const missing = Math.max(0, entry.qty - have);
                  return (
                    <div
                      key={`${entry.board}-${entry.name}`}
                      className="flex items-center justify-between gap-2 px-4 py-2 hover:bg-[var(--surface-subtle)]/50 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="inline-flex items-center rounded border border-[var(--line)] shrink-0">
                          <button
                            onClick={() => onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, -1)}
                            className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <span className="font-mono-num text-[11.5px] px-1.5 font-medium">
                            {entry.qty}
                          </span>
                          <button
                            onClick={() => onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, 1)}
                            className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => onInspectCard(entry.name)}
                          className="text-[13px] font-medium text-[var(--ink)] hover:underline truncate cursor-pointer text-left"
                        >
                          {entry.name}
                        </button>
                        {entry.proxy ? (
                          <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--accent-seal)] text-[#15171a] shrink-0">
                            Proxy
                          </span>
                        ) : missing > 0 ? (
                          <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--danger-soft)] text-[var(--danger)] shrink-0">
                            -{missing}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <ManaCost cost={card.manaCost} size="xs" />
                        <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)] w-14 text-right">
                          {formatUSD((card.usd || 0) * entry.qty)}
                        </span>
                        {entry.board !== 'commander' && (
                          <button
                            onClick={() =>
                              onMoveDeckCardBoard(
                                activeDeck.id,
                                entry.name,
                                entry.board,
                                entry.board === 'sideboard' ? 'main' : 'sideboard'
                              )
                            }
                            className="text-[10.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] font-mono-num cursor-pointer"
                            title="Move between Main and Sideboard"
                          >
                            {entry.board === 'sideboard' ? '→Main' : '→Side'}
                          </button>
                        )}
                        {!isSharedView && (
                          <button
                            type="button"
                            onClick={() => onUpdateDeckCardQty(activeDeck.id, entry.name, entry.board, -entry.qty)}
                            className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer"
                            title={`Remove ${entry.name} from deck`}
                            aria-label={`Remove ${entry.name} from deck`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <CreateDeckModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreate={onCreateDeck}
      />
      <AssignCommanderModal
        open={assignCommanderOpen}
        deckName={activeDeck?.name || ''}
        onClose={() => setAssignCommanderOpen(false)}
        onAssign={(card) => onSetDeckCommander?.(activeDeck.id, card)}
      />
      <ProxySheetModal
        open={proxySheetOpen}
        deck={activeDeck}
        getCard={getCard}
        ownedMap={ownedMap}
        onClose={() => setProxySheetOpen(false)}
      />
      <CardHoverPreview preview={hoverPreview} />
      <PrintPickerModal
        cardName={coachPickingCard?.name || null}
        currentSet={coachPickingCard?.set || ''}
        currentCollectorNumber={coachPickingCard?.collectorNumber || ''}
        confirmLabel={activeDeck ? `Adds 1× to ${activeDeck.name}` : ''}
        onClose={() => setCoachPickingCard(null)}
        onSelectPrint={(selectedPrint) => {
          onAddSuggestedToDeck?.(activeDeck.id, selectedPrint);
          setCoachPickingCard(null);
        }}
      />
    </div>
  );
}
