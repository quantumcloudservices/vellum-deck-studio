import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  LayoutDashboard,
  Library,
  Layers,
  Play,
  ShoppingBag,
  ArrowRight,
  Plus,
  Wand2,
  Share2,
  ScanLine,
  Compass,
  UserCheck,
  Users,
} from 'lucide-react';
import { CardArtwork } from './CardArtwork.jsx';
import { ManaCost } from './ManaSymbols.jsx';

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenDeck,
  onPlaytestDeck,
  onInspectCard,
  onOpenAddCard,
  decks,
  catalog,
  getCard,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 40);
    } else {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const views = [
    { id: 'overview', label: 'Overview', desc: 'Portfolio value & deck status', icon: LayoutDashboard },
    { id: 'collection', label: 'Collection & Binders', desc: 'Browse, create binders, export CSV', icon: Library },
    { id: 'scanner', label: 'Camera Bulk Scanner', desc: 'Scan cards via camera or photos (OCR)', icon: ScanLine },
    { id: 'decks', label: 'Decks & Builder', desc: 'Build lists, mana curve, legality, proxies', icon: Layers },
    { id: 'atlas', label: 'Atlas Shared Pool', desc: 'Global staple pool, Core decks & edge marks', icon: Compass },
    { id: 'smartbrew', label: 'Smart Brew', desc: 'Prompt-to-deck builder via Scryfall', icon: Wand2 },
    { id: 'playtest', label: 'Playtest Studio', desc: 'Commander arena, bot & PvP testing', icon: Play },
    { id: 'tradelist', label: 'Shareable Trade List', desc: 'Public link, calculator & pricing', icon: Share2 },
    { id: 'buylist', label: 'Buy List & Checkout', desc: 'Missing cards & direct vendor links', icon: ShoppingBag },
    { id: 'community', label: 'Community & Friends', desc: 'Feed, DMs, friend binders & card trades', icon: Users },
    { id: 'account', label: 'Account & Cloud Sync', desc: 'Sign in, create account, profile & backups', icon: UserCheck },
  ].filter((v) => !q || v.label.toLowerCase().includes(q) || v.desc.toLowerCase().includes(q));

  const matchingDecks = decks.filter(
    (d) => !q || d.name.toLowerCase().includes(q) || d.format.toLowerCase().includes(q)
  );

  const playtestActions = onPlaytestDeck
    ? decks
        .filter((d) => !q || `playtest ${d.name} ${d.format}`.toLowerCase().includes(q))
        .slice(0, 3)
    : [];

  const matchingCards = q
    ? catalog.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6)
    : catalog.slice(0, 4);

  const flatActions = [
    ...views.map((v) => ({ key: `v-${v.id}`, run: () => { onNavigate(v.id); onClose(); } })),
    ...playtestActions.map((d) => ({ key: `pt-${d.id}`, run: () => { onPlaytestDeck(d.id); onClose(); } })),
    ...matchingDecks.map((d) => ({ key: `d-${d.id}`, run: () => { onOpenDeck(d.id); onClose(); } })),
    ...matchingCards.map((c) => ({ key: `c-${c.name}`, run: () => { onInspectCard(c.name); onClose(); } })),
    { key: 'add-card', run: () => { onClose(); onOpenAddCard(); } },
  ];

  const getFlatIdx = (key) => flatActions.findIndex((a) => a.key === key);
  const rowHighlight = (key) =>
    getFlatIdx(key) === activeIndex
      ? 'bg-[var(--surface-subtle)] ring-1 ring-[var(--line-strong)]'
      : 'hover:bg-[var(--surface-subtle)]';

  const handleInputKeyDown = (e) => {
    if (!flatActions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % flatActions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + flatActions.length) % flatActions.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      flatActions[Math.min(activeIndex, flatActions.length - 1)]?.run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick navigation"
    >
      <div
        className="animate-modal w-full max-w-xl rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--line)]">
          <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Jump to a view, playtest deck, or card…"
            className="flex-1 bg-transparent text-[14px] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
          <kbd className="font-mono-num text-[10px] px-1.5 py-0.5 rounded border border-[var(--line-strong)] text-[var(--ink-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3">
          {views.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                Views
              </div>
              {views.map((v) => {
                const Icon = v.icon;
                return (
                  <button
                    key={v.id}
                    onMouseEnter={() => setActiveIndex(getFlatIdx(`v-${v.id}`))}
                    onClick={() => {
                      onNavigate(v.id);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${rowHighlight(`v-${v.id}`)}`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4 text-[var(--ink-secondary)]" />
                      <div>
                        <div className="text-[13px] font-medium text-[var(--ink)]">{v.label}</div>
                        <div className="text-[11px] text-[var(--ink-muted)]">{v.desc}</div>
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  </button>
                );
              })}
            </div>
          )}

          {playtestActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                Quick Playtest
              </div>
              {playtestActions.map((d) => (
                <button
                  key={`pt-${d.id}`}
                  onMouseEnter={() => setActiveIndex(getFlatIdx(`pt-${d.id}`))}
                  onClick={() => {
                    onPlaytestDeck(d.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${rowHighlight(`pt-${d.id}`)}`}
                >
                  <div className="flex items-center gap-3">
                    <Play className="w-3.5 h-3.5 text-[var(--positive)]" />
                    <span className="text-[13px] font-medium text-[var(--ink)]">Playtest {d.name}</span>
                  </div>
                  <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">{d.format}</span>
                </button>
              ))}
            </div>
          )}

          {matchingDecks.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                Decks
              </div>
              {matchingDecks.map((d) => (
                <button
                  key={d.id}
                  onMouseEnter={() => setActiveIndex(getFlatIdx(`d-${d.id}`))}
                  onClick={() => {
                    onOpenDeck(d.id);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${rowHighlight(`d-${d.id}`)}`}
                >
                  <div className="flex items-center gap-3">
                    <CardArtwork
                      card={getCard(d.coverCard || d.commander || d.cards[0]?.name)}
                      variant="art_crop"
                      className="w-9 h-6 rounded shrink-0"
                    />
                    <span className="text-[13px] font-medium text-[var(--ink)]">{d.name}</span>
                  </div>
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    {d.format}
                  </span>
                </button>
              ))}
            </div>
          )}

          {matchingCards.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                Cards in Vault
              </div>
              {matchingCards.map((c) => {
                const full = getCard(c.name);
                return (
                  <button
                    key={c.name}
                    onMouseEnter={() => setActiveIndex(getFlatIdx(`c-${c.name}`))}
                    onClick={() => {
                      onInspectCard(c.name);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${rowHighlight(`c-${c.name}`)}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CardArtwork card={full} variant="thumb" className="w-6 h-8 rounded-[3px] shrink-0" />
                      <span className="text-[13px] text-[var(--ink)] truncate">{c.name}</span>
                    </div>
                    <ManaCost cost={full.manaCost} size="xs" />
                  </button>
                );
              })}
            </div>
          )}

          {views.length === 0 && matchingDecks.length === 0 && matchingCards.length === 0 && (
            <div className="px-3 py-5 text-center text-[12.5px] text-[var(--ink-muted)]">
              No local matches for “{query}” — press Enter to search Scryfall.
            </div>
          )}

          <button
            onMouseEnter={() => setActiveIndex(getFlatIdx('add-card'))}
            onClick={() => {
              onClose();
              onOpenAddCard();
            }}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg border border-dashed border-[var(--line-strong)] text-[13px] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer ${rowHighlight('add-card')}`}
          >
            <Plus className="w-4 h-4" />
            Search Scryfall to add any new card…
          </button>
        </div>
      </div>
    </div>
  );
}
