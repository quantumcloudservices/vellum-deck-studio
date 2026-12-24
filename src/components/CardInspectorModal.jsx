import React, { useEffect, useState } from 'react';
import {
  X,
  Sparkles,
  ExternalLink,
  Plus,
  Minus,
  Layers,
  Heart,
  ShoppingBag,
  Trash2,
  Check,
  Image as ImageIcon,
  AlertTriangle,
} from 'lucide-react';
import { CardArtwork } from './CardArtwork.jsx';
import { ManaCost, OracleText } from './ManaSymbols.jsx';
import { PrintPickerModal } from './PrintPickerModal.jsx';
import { formatUSD } from '../services/scryfall.js';
import {
  analyzeCardPlayability,
  getExternalLinks,
  getMarketBreakdown,
} from '../services/cardInsights.js';

const CONDITIONS = ['NM', 'LP', 'MP', 'HP'];

export function CardInspectorModal({
  cardName,
  getCard,
  collection,
  binders = [],
  decks,
  wishlist,
  onClose,
  onUpdateCollectionEntry,
  onAddCollectionEntry,
  onDeleteCollectionEntry,
  onAddCardToDeck,
  onAddToWishlist,
  onSelectPrint,
  onNotify,
}) {
  const binderNames = binders.length ? binders.map((b) => b.name) : ['Staples', 'Trade Binder', 'Showcase', 'Bulk'];
  const [selectedDeckId, setSelectedDeckId] = useState(decks[0]?.id || '');
  const [previewFoil, setPreviewFoil] = useState(null); // null = auto from owned, boolean = explicit toggle
  const [pickingPrint, setPickingPrint] = useState(false);

  useEffect(() => {
    setPreviewFoil(null);
    setPickingPrint(false);
  }, [cardName]);

  useEffect(() => {
    if (!decks.some((d) => d.id === selectedDeckId)) {
      setSelectedDeckId(decks[0]?.id || '');
    }
  }, [decks, selectedDeckId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !pickingPrint) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pickingPrint]);

  if (!cardName) return null;
  const card = getCard(cardName);
  const ownedEntries = collection.filter((e) => e.name === cardName);
  const totalOwned = ownedEntries.reduce((s, e) => s + e.qty, 0);
  const decksUsing = decks
    .map((d) => ({
      deck: d,
      qty: d.cards.filter((c) => c.name === cardName && c.board !== 'sideboard' && !c.proxy).reduce((s, c) => s + c.qty, 0),
    }))
    .filter((x) => x.qty > 0);
  const totalReserved = decksUsing.reduce((s, x) => s + x.qty, 0);
  const spareCopies = totalOwned - totalReserved;
  const inWishlist = wishlist.find((w) => w.name === cardName);

  const unitUsd = card.usd ?? 0;
  const unitFoil = card.usdFoil ?? unitUsd * 1.65;
  const hasFoilOwned = ownedEntries.some((e) => e.foil);
  const effectivePreviewFoil = previewFoil !== null ? previewFoil : hasFoilOwned;

  const legalList = [
    ['Commander', card.legalities?.commander],
    ['Modern', card.legalities?.modern],
    ['Standard', card.legalities?.standard],
    ['Pioneer', card.legalities?.pioneer],
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect ${card.name}`}
    >
      <aside
        className="animate-drawer w-full max-w-[460px] h-full bg-[var(--surface)] border-l border-[var(--line)] overflow-y-auto flex flex-col"
        onClick={(e) => e.stopPropagation()}
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Top Bar */}
        <div className="sticky top-0 z-20 flex items-center justify-between px-6 py-4 bg-[var(--surface)]/95 backdrop-blur-sm border-b border-[var(--line)]">
          <div className="min-w-0">
            <div className="font-mono-num text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)] truncate">
              {card.set || 'MTG'} · #{card.collectorNumber || '—'} · {card.rarity}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPreviewFoil((v) => !(v !== null ? v : hasFoilOwned))}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                effectivePreviewFoil
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                  : 'border-[var(--line-strong)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
              }`}
              title="Toggle foil sheen preview"
            >
              <Sparkles className="w-3 h-3" />
              Foil
            </button>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
              aria-label="Close inspector"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* Card Plate Preview */}
          <div className="flex flex-col items-center gap-3">
            <div
              className={`group w-[250px] aspect-[63/88] rounded-[13px] overflow-hidden plate-ticks ${
                effectivePreviewFoil ? 'foil-active' : ''
              }`}
              style={{ boxShadow: 'var(--shadow-card)' }}
            >
              <CardArtwork
                card={card}
                variant="normal"
                foil={effectivePreviewFoil}
                tilt
                loading="eager"
                className="w-full h-full"
              />
            </div>
            <button
              onClick={() => setPickingPrint(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Change Print / Art ({card.set} #{card.collectorNumber || '—'})
            </button>
          </div>

          {/* Card Identity */}
          <div className="space-y-2 border-b border-[var(--line)] pb-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[22px] font-semibold tracking-[-0.025em] leading-tight text-[var(--ink)]">
                {card.name}
              </h2>
              <ManaCost cost={card.manaCost} size="md" className="mt-1" />
            </div>
            <div className="text-[13px] text-[var(--ink-secondary)] flex items-center justify-between gap-2">
              <span>{card.typeLine}</span>
              <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                MV {card.cmc ?? 0}
              </span>
            </div>
            {card.oracleText && (
              <div className="mt-3 pt-3 border-t border-[var(--line)] text-[13.5px] text-[var(--ink)]">
                <OracleText text={card.oracleText} />
              </div>
            )}
            {card.artist && (
              <div className="pt-2 text-[11px] text-[var(--ink-muted)]">
                Illustrated by {card.artist} · {card.setName}
              </div>
            )}
          </div>

          {/* Market Price & Physical Copy Reservation */}
          <div className="space-y-3 border-b border-[var(--line)] pb-5">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">Non-Foil</div>
                <div className="font-mono-num text-[17px] font-medium mt-0.5 text-[var(--ink)]">
                  {formatUSD(unitUsd)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">Foil Est.</div>
                <div className="font-mono-num text-[17px] font-medium mt-0.5 text-[var(--ink)]">
                  {formatUSD(unitFoil)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[var(--ink-muted)]">Owned / Free</div>
                <div className="font-mono-num text-[17px] font-medium mt-0.5 text-[var(--ink)]">
                  {totalOwned}
                  <span
                    className={`text-[12.5px] ml-1.5 ${
                      spareCopies < 0
                        ? 'text-[var(--danger)]'
                        : spareCopies === 0
                        ? 'text-[var(--warning)]'
                        : 'text-[var(--positive)]'
                    }`}
                  >
                    ({spareCopies >= 0 ? `${spareCopies} free` : `${spareCopies}`})
                  </span>
                </div>
              </div>
            </div>
            {spareCopies < 0 && totalReserved > 0 && (
              <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[var(--warning-soft)] text-[var(--warning)] text-[11.5px]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Decks reserve <strong>{totalReserved}</strong> {totalReserved === 1 ? 'copy' : 'copies'}, but you own <strong>{totalOwned}</strong>. You’ll need to swap between decks or pick up {Math.abs(spareCopies)} more.
                </span>
              </div>
            )}
          </div>

          {/* Playability Guide & Combos */}
          {(() => {
            const info = analyzeCardPlayability(card);
            const mkt = getMarketBreakdown(card, effectivePreviewFoil);
            const links = getExternalLinks(card);
            return (
              <div className="space-y-3 border-t border-[var(--line)] pt-5">
                <div className="flex items-center justify-between">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
                    Playability & Combos
                  </div>
                  <span className="font-mono-num text-[11.5px] font-semibold text-[var(--ink)]">
                    {info.rating}/10 · {info.tierLabel}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {info.roles.map((r) => (
                    <span
                      key={r}
                      className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink)] font-medium"
                    >
                      {r}
                    </span>
                  ))}
                  <span className="font-mono-num text-[11px] px-2 py-0.5 rounded-full border border-[var(--line)] text-[var(--ink-muted)]">
                    Buylist ~{formatUSD(mkt.buylistEst)}
                  </span>
                </div>

                {info.combos.length > 0 ? (
                  <div className="space-y-2">
                    {info.combos.map((c, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/50 space-y-1">
                        <span className="font-mono-num text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded bg-[var(--accent-seal)] text-[#15171a] font-medium">
                          {c.tag}
                        </span>
                        <div className="text-[12px] font-medium text-[var(--ink)]">
                          With: {c.partners.join(' · ')}
                        </div>
                        <div className="text-[11.5px] text-[var(--ink-secondary)]">{c.result}</div>
                      </div>
                    ))}
                  </div>
                ) : info.suggestedSynergies.length > 0 ? (
                  <div className="text-[12px] text-[var(--ink-secondary)]">
                    Synergy ideas: <strong className="text-[var(--ink)]">{info.suggestedSynergies.join(', ')}</strong>
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-1.5 pt-1">
                  <a href={links.tcgplayer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-subtle)]/60 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    TCGplayer <ExternalLink className="w-3 h-3" />
                  </a>
                  <a href={links.cardkingdom} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-subtle)]/60 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    Card Kingdom <ExternalLink className="w-3 h-3" />
                  </a>
                  <a href={links.cardmarket} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line-strong)] bg-[var(--surface-subtle)]/60 text-[11px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    Cardmarket <ExternalLink className="w-3 h-3" />
                  </a>
                  <a href={links.spellbook} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    Spellbook <ExternalLink className="w-3 h-3" />
                  </a>
                  <a href={links.edhrec} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    EDHREC <ExternalLink className="w-3 h-3" />
                  </a>
                  <a href={links.scryfall} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--line)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                    Scryfall <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })()}

          {/* Format Legalities */}
          <div className="space-y-2.5">
            <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Format Legality
            </div>
            <div className="grid grid-cols-2 gap-2">
              {legalList.map(([fmt, status]) => {
                const isLegal = status === 'legal';
                const isBanned = status === 'banned';
                return (
                  <div
                    key={fmt}
                    className="flex items-center justify-between px-3 py-2 rounded-lg border border-[var(--line)] text-[12px]"
                  >
                    <span className="text-[var(--ink)]">{fmt}</span>
                    <span
                      className={`font-mono-num text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded ${
                        isLegal
                          ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                          : isBanned
                          ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                          : 'bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
                      }`}
                    >
                      {isLegal ? 'Legal' : isBanned ? 'Banned' : 'Not Legal'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Owned Copies Management */}
          <div className="space-y-3 border-t border-[var(--line)] pt-5">
            <div className="flex items-center justify-between">
              <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
                In Your Vault
              </div>
              <button
                onClick={() => onAddCollectionEntry(card.name, { foil: false, condition: 'NM', binder: 'Staples' })}
                className="text-[12px] font-medium text-[var(--ink)] inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Copy
              </button>
            </div>

            {ownedEntries.length === 0 ? (
              <div className="text-[13px] text-[var(--ink-muted)] py-3 px-3.5 rounded-lg bg-[var(--surface-subtle)]">
                Not yet in your collection. Add a copy above or add it to your buy list.
              </div>
            ) : (
              <div className="space-y-2">
                {ownedEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--bg)]/45"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="inline-flex items-center rounded-md border border-[var(--line-strong)] bg-[var(--surface)]">
                        <button
                          onClick={() =>
                            entry.qty <= 1
                              ? onDeleteCollectionEntry(entry.id)
                              : onUpdateCollectionEntry(entry.id, { qty: entry.qty - 1 })
                          }
                          className="p-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono-num text-[12px] px-2 font-medium">
                          {entry.qty}
                        </span>
                        <button
                          onClick={() =>
                            onUpdateCollectionEntry(entry.id, { qty: entry.qty + 1 })
                          }
                          className="p-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <select
                        value={entry.condition}
                        onChange={(e) =>
                          onUpdateCollectionEntry(entry.id, { condition: e.target.value })
                        }
                        className="text-[11px] font-mono-num bg-[var(--surface)] border border-[var(--line-strong)] rounded-md px-1.5 py-1 cursor-pointer"
                      >
                        {CONDITIONS.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        value={entry.binder}
                        onChange={(e) =>
                          onUpdateCollectionEntry(entry.id, { binder: e.target.value })
                        }
                        className="text-[11px] bg-[var(--surface)] border border-[var(--line-strong)] rounded-md px-1.5 py-1 truncate max-w-[100px] cursor-pointer"
                      >
                        {binderNames.map((b) => (
                          <option key={b} value={b}>{b}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => onUpdateCollectionEntry(entry.id, { foil: !entry.foil })}
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          entry.foil
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                            : 'border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                        title="Toggle foil"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onUpdateCollectionEntry(entry.id, { favorite: !entry.favorite })}
                        className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                          entry.favorite
                            ? 'border-[var(--danger)] text-[var(--danger)]'
                            : 'border-[var(--line)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                        title="Favorite"
                      >
                        <Heart className="w-3.5 h-3.5" fill={entry.favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        onClick={() => onDeleteCollectionEntry(entry.id)}
                        className="p-1.5 rounded-md text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                        title="Remove entry"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Add to Deck */}
          <div className="space-y-2.5 border-t border-[var(--line)] pt-5">
            <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
              Decks
            </div>
            {decksUsing.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {decksUsing.map(({ deck, qty }) => (
                  <span
                    key={deck.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-subtle)] text-[12px] text-[var(--ink)]"
                  >
                    <Layers className="w-3 h-3 text-[var(--ink-muted)]" />
                    {deck.name}
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">×{qty}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <select
                value={selectedDeckId}
                onChange={(e) => setSelectedDeckId(e.target.value)}
                className="flex-1 text-[13px] px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] cursor-pointer"
              >
                {decks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.format})
                  </option>
                ))}
              </select>
              <button
                onClick={() => selectedDeckId && onAddCardToDeck(selectedDeckId, card.name)}
                className="px-3.5 py-2 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
              >
                Add to Deck
              </button>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 px-6 py-4 bg-[var(--surface)]/95 backdrop-blur-sm border-t border-[var(--line)] flex items-center justify-between gap-3">
          <button
            onClick={() => onAddToWishlist(card.name)}
            className="flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-[var(--line-strong)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            {inWishlist ? <Check className="w-4 h-4 text-[var(--positive)]" /> : <ShoppingBag className="w-4 h-4" />}
            {inWishlist ? 'On Buy List' : 'Add to Buy List'}
          </button>
          {card.scryfallUri ? (
            <a
              href={card.scryfallUri}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[var(--line)] text-[13px] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              Scryfall
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : null}
        </div>
      </aside>

      <PrintPickerModal
        cardName={pickingPrint ? card.name : null}
        currentSet={card.set}
        currentCollectorNumber={card.collectorNumber}
        currentFoil={effectivePreviewFoil}
        onClose={() => setPickingPrint(false)}
        onSelectPrint={(print, isFoilSelected) => {
          const nextFoil = isFoilSelected !== undefined ? Boolean(isFoilSelected) : effectivePreviewFoil;
          setPreviewFoil(nextFoil);
          // Sync foil state onto owned entries for this card when user explicitly switches finish in Print Picker
          if (ownedEntries.length > 0 && isFoilSelected !== undefined) {
            onUpdateCollectionEntry(ownedEntries[0].id, { foil: nextFoil });
          }
          onSelectPrint?.(print);
          onNotify?.(
            `Updated ${print.name} to ${print.set} #${print.collectorNumber} (${nextFoil ? 'Foil' : 'Non-Foil'})`
          );
        }}
      />
    </div>
  );
}
