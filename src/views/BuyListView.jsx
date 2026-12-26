import React, { useMemo, useState } from 'react';
import {
  Plus,
  Check,
  Download,
  Copy,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  Minus,
  ExternalLink,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ManaCost } from '../components/ManaSymbols.jsx';
import { PrintPickerModal } from '../components/PrintPickerModal.jsx';
import { csvEscapeCell, downloadTextFile, formatUSD } from '../services/scryfall.js';
import { getExternalLinks, getTcgplayerMassEntryUrl } from '../services/cardInsights.js';

// Illustrative vendor multipliers anchored to Scryfall market USD snapshot
function getVendorPrices(baseUsd) {
  const base = Math.max(0.15, baseUsd || 0.25);
  return {
    tcg: +(base * 0.96).toFixed(2),
    ck: +(base * 1.12).toFixed(2),
    cm: +(base * 0.91).toFixed(2),
  };
}

export function BuyListView({
  decks,
  atlasDecks = [],
  wishlist,
  ownedMap,
  getCard,
  initialScope = 'all',
  onOpenAddWishlist,
  onUpdateWishlistQty,
  onRemoveWishlist,
  onMarkPurchased,
  onSelectPrint,
  onInspectCard,
  onNotify,
}) {
  const [scope, setScope] = useState(initialScope); // 'all' | 'custom' | deckId
  const [vendorMode, setVendorMode] = useState('best'); // 'best' | 'tcg' | 'ck' | 'cm'
  const [purchaseTarget, setPurchaseTarget] = useState('collection'); // 'collection' | 'atlas_pool' | 'atlas_core'
  const [purchaseAtlasDeckId, setPurchaseAtlasDeckId] = useState('');
  const [checked, setChecked] = useState({}); // key -> boolean (default true)
  const [copied, setCopied] = useState(false);
  const [pickingCard, setPickingCard] = useState(null);

  React.useEffect(() => {
    setScope(initialScope);
  }, [initialScope]);

  React.useEffect(() => {
    if (purchaseAtlasDeckId && !atlasDecks.some((d) => d.id === purchaseAtlasDeckId)) {
      setPurchaseAtlasDeckId(atlasDecks[0]?.id || '');
    }
  }, [atlasDecks, purchaseAtlasDeckId]);

  const items = useMemo(() => {
    const map = new Map();
    const wishQtyMap = new Map();
    for (const w of wishlist) {
      wishQtyMap.set(w.name.toLowerCase(), (wishQtyMap.get(w.name.toLowerCase()) || 0) + (w.qty || 1));
    }
    const ownedLower = {};
    for (const [k, v] of Object.entries(ownedMap || {})) ownedLower[k.toLowerCase()] = v;

    const addItem = (name, qty, source, isCustom = false, priority = 'Needed', note = '') => {
      if (qty <= 0) return;
      const key = name.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.qty = isCustom && existing.sources.every((s) => s !== 'Wishlist')
          ? Math.max(existing.qty, qty)
          : existing.qty + qty;
        if (isCustom) {
          existing.isCustom = true;
          existing.wishQty = wishQtyMap.get(key) || qty;
        }
        if (!existing.sources.includes(source)) existing.sources.push(source);
      } else {
        const card = getCard(name);
        map.set(key, {
          name,
          qty,
          wishQty: isCustom ? wishQtyMap.get(key) || qty : 0,
          card,
          sources: [source],
          isCustom,
          priority,
          note,
          prices: getVendorPrices(card.usd),
        });
      }
    };

    if (scope !== 'custom') {
      const targetDecks = scope === 'all' ? decks : decks.filter((d) => d.id === scope);
      const remainingOwned = { ...ownedLower };
      for (const deck of targetDecks) {
        for (const c of deck.cards) {
          if (c.board === 'sideboard' || c.proxy) continue;
          const k = c.name.toLowerCase();
          const avail = remainingOwned[k] || 0;
          const used = Math.min(c.qty, avail);
          remainingOwned[k] = avail - used;
          const missing = c.qty - used;
          if (missing > 0) {
            addItem(c.name, missing, deck.name, false, 'Deck Missing');
          }
        }
      }
    }

    if (scope === 'all' || scope === 'custom') {
      for (const w of wishlist) {
        addItem(w.name, w.qty, 'Wishlist', true, w.priority || 'Medium', w.note || '');
      }
    }

    return [...map.values()].sort((a, b) => b.prices.tcg * b.qty - a.prices.tcg * a.qty);
  }, [scope, decks, wishlist, ownedMap, getCard]);

  const isSelected = (name) => (checked[name] !== undefined ? checked[name] : true);

  const toggleItem = (name) => {
    setChecked((prev) => ({ ...prev, [name]: !isSelected(name) }));
  };

  const totals = useMemo(() => {
    let tcg = 0;
    let ck = 0;
    let cm = 0;
    let best = 0;
    let count = 0;

    for (const item of items) {
      if (!isSelected(item.name)) continue;
      count += item.qty;
      tcg += item.prices.tcg * item.qty;
      ck += item.prices.ck * item.qty;
      cm += item.prices.cm * item.qty;
      best += Math.min(item.prices.tcg, item.prices.ck, item.prices.cm) * item.qty;
    }

    const shipping = {
      best: 0, // combined cross-vendor shipping varies by seller carts
      tcg: tcg >= 50 || tcg === 0 ? 0 : 2.99,
      ck: ck >= 75 || ck === 0 ? 0 : 5.99,
      cm: cm > 0 ? 6.50 : 0,
    };

    const chosenSubtotal =
      vendorMode === 'tcg' ? tcg : vendorMode === 'ck' ? ck : vendorMode === 'cm' ? cm : best;

    return {
      count,
      tcg,
      ck,
      cm,
      best,
      shipping,
      chosenSubtotal,
      chosenTotal: chosenSubtotal + shipping[vendorMode],
    };
  }, [items, checked, vendorMode]);

  const selectedItems = items.filter((i) => isSelected(i.name));

  const handlePurchaseSelected = () => {
    if (selectedItems.length === 0) return;
    onMarkPurchased(
      selectedItems.map((i) => ({ name: i.name, qty: i.qty })),
      {
        target: purchaseTarget,
        atlasDeckId: purchaseTarget === 'atlas_core' ? purchaseAtlasDeckId || atlasDecks[0]?.id || '' : '',
      }
    );
    setChecked({});
  };

  const handleCopyMassEntry = async () => {
    const text = selectedItems
      .map((i) => `${i.qty} ${i.name}${i.card?.set && i.card?.collectorNumber ? ` (${i.card.set}) ${i.card.collectorNumber}` : ''}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify?.(`Copied ${selectedItems.length} cards for mass entry`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify?.('Clipboard unavailable — use Export CSV or TCGplayer Mass Entry.');
    }
  };

  const handleExportCSV = () => {
    const header = ['Name', 'Set', 'Collector Number', 'Qty', 'Sources', 'TCGplayer Est', 'Card Kingdom Est', 'Cardmarket Est'];
    const rows = selectedItems.map((i) =>
      [
        csvEscapeCell(i.name),
        csvEscapeCell(i.card?.set || ''),
        csvEscapeCell(i.card?.collectorNumber || ''),
        i.qty,
        csvEscapeCell(i.sources.join('; ')),
        i.prices.tcg.toFixed(2),
        i.prices.ck.toFixed(2),
        i.prices.cm.toFixed(2),
      ].join(',')
    );
    downloadTextFile('vellum-buylist.csv', [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    onNotify?.(`Exported ${selectedItems.length} buy list items to CSV`);
  };

  const getActiveUnit = (item) => {
    if (vendorMode === 'tcg') return item.prices.tcg;
    if (vendorMode === 'ck') return item.prices.ck;
    if (vendorMode === 'cm') return item.prices.cm;
    return Math.min(item.prices.tcg, item.prices.ck, item.prices.cm);
  };

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Buy List
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            Missing deck singles and custom wishlist items with illustrative vendor estimates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyMassEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Mass Entry'}
          </button>
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={onOpenAddWishlist}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Wish
          </button>
        </div>
      </div>

      {/* Scope Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'all', label: 'All Missing + Wishlist' },
          ...decks.map((d) => ({ id: d.id, label: d.name })),
          { id: 'custom', label: 'Custom Wishlist Only' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setScope(tab.id)}
            className={`px-3.5 py-1.5 rounded-full border text-[12.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
              scope === tab.id
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Split: Item Table + Checkout Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_310px] gap-6 items-start">
        <div className="min-w-0">
          {items.length === 0 ? (
            <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)]/60">
              <CheckCircle2 className="w-8 h-8 text-[var(--positive)] mx-auto mb-2" />
              <div className="text-[15px] font-medium">You own every card in this scope</div>
              <p className="text-[13px] text-[var(--ink-muted)] mt-1">
                Switch scope or add wishlist targets to plan your next pickup.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--line)] font-mono-num text-[10.5px] uppercase tracking-[0.07em] text-[var(--ink-muted)]">
                    <th className="py-3 pl-3.5 pr-2 w-8">
                      <span className="sr-only">Include</span>
                    </th>
                    <th className="py-3 px-2 font-medium">Card</th>
                    <th className="py-3 px-2 font-medium text-center whitespace-nowrap">Qty</th>
                    <th className="py-3 px-2 font-medium text-right whitespace-nowrap hidden xl:table-cell">TCG</th>
                    <th className="py-3 px-2 font-medium text-right whitespace-nowrap hidden xl:table-cell">CK</th>
                    <th className="py-3 px-2 font-medium text-right whitespace-nowrap hidden xl:table-cell">CM</th>
                    <th className="py-3 pl-2 pr-3.5 font-medium text-right whitespace-nowrap">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-[12.5px]">
                  {items.map((item) => {
                    const active = isSelected(item.name);
                    const minPrice = Math.min(item.prices.tcg, item.prices.ck, item.prices.cm);
                    return (
                      <tr
                        key={item.name}
                        className={`transition-colors ${
                          active ? 'hover:bg-[var(--surface-subtle)]/50' : 'opacity-45'
                        }`}
                      >
                        <td className="py-3 pl-3.5 pr-2">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={() => toggleItem(item.name)}
                            className="w-4 h-4 rounded accent-[var(--ink)] cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex items-center gap-2.5 text-left group">
                            <button
                              type="button"
                              onClick={() => onInspectCard(item.name)}
                              className="shrink-0 cursor-pointer"
                              aria-label={`Inspect ${item.name}`}
                            >
                              <CardArtwork
                                card={item.card}
                                variant="thumb"
                                className="w-7 h-10 rounded-[3px] border border-[var(--line)]"
                              />
                            </button>
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onInspectCard(item.name)}
                                className="font-medium text-[var(--ink)] hover:underline truncate max-w-[180px] xl:max-w-[230px] block text-left cursor-pointer"
                              >
                                {item.name}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                <ManaCost cost={item.card.manaCost} size="xs" />
                                <button
                                  type="button"
                                  onClick={() => setPickingCard(item.card)}
                                  className="font-mono-num text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] cursor-pointer transition-colors"
                                  title={`Change printing for ${item.name} to update exact-print store links`}
                                >
                                  {item.card.set || 'Print'}
                                  {item.card.collectorNumber ? ` #${item.card.collectorNumber}` : ''}
                                </button>
                                {item.sources.map((src) => (
                                  <span
                                    key={src}
                                    className={`text-[10px] px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                                      src === 'Wishlist'
                                        ? 'bg-[var(--accent-seal)] text-[#15171a]'
                                        : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                                    }`}
                                  >
                                    {src}
                                  </span>
                                ))}
                              </div>
                              {(() => {
                                const mLinks = getExternalLinks(item.card);
                                const printLabel = item.card.set
                                  ? `${item.card.set}${item.card.collectorNumber ? ` #${item.card.collectorNumber}` : ''}`
                                  : 'this print';
                                const vendors = [
                                  {
                                    key: 'tcgplayer',
                                    label: 'TCGplayer',
                                    href: mLinks.tcgplayer,
                                    exact: mLinks.exactPrint.tcgplayer,
                                  },
                                  {
                                    key: 'cardkingdom',
                                    label: 'Card Kingdom',
                                    href: mLinks.cardkingdom,
                                    exact: mLinks.exactPrint.cardkingdom,
                                  },
                                  {
                                    key: 'cardmarket',
                                    label: 'Cardmarket',
                                    href: mLinks.cardmarket,
                                    exact: mLinks.exactPrint.cardmarket,
                                  },
                                  ...(mLinks.exactPrint.cardhoarder
                                    ? [
                                        {
                                          key: 'cardhoarder',
                                          label: 'Cardhoarder',
                                          href: mLinks.cardhoarder,
                                          exact: true,
                                        },
                                      ]
                                    : []),
                                ];
                                return (
                                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                    {vendors.map((v) => (
                                      <a
                                        key={v.key}
                                        href={v.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className={`inline-flex items-center gap-1 font-mono-num text-[9.5px] px-1.5 py-0.5 rounded border transition-colors whitespace-nowrap ${
                                          v.exact
                                            ? 'border-[var(--line-strong)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--ink)]'
                                            : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--line-strong)]'
                                        }`}
                                        title={
                                          v.exact
                                            ? `Direct listing for exact print (${printLabel}) on ${v.label}`
                                            : `Search ${item.name}${item.card.setName ? ` (${item.card.setName})` : ''} on ${v.label}`
                                        }
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                            v.exact ? 'bg-[var(--positive)]' : 'border border-[var(--ink-muted)]'
                                          }`}
                                          aria-hidden="true"
                                        />
                                        {v.label}
                                        <ExternalLink className="w-2.5 h-2.5 opacity-60 shrink-0" />
                                      </a>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2 text-center whitespace-nowrap">
                          {item.isCustom ? (
                            <div className="inline-flex items-center gap-1">
                              <div className="inline-flex items-center rounded border border-[var(--line)]">
                                <button
                                  onClick={() => {
                                    const wq = item.wishQty || item.qty;
                                    return wq <= 1
                                      ? onRemoveWishlist(item.name)
                                      : onUpdateWishlistQty(item.name, wq - 1);
                                  }}
                                  className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                                  aria-label={`Decrease wishlist qty for ${item.name}`}
                                >
                                  <Minus className="w-2.5 h-2.5" />
                                </button>
                                <span className="font-mono-num text-[11.5px] px-1.5 font-medium">
                                  {item.qty}
                                </span>
                                <button
                                  onClick={() => onUpdateWishlistQty(item.name, (item.wishQty || item.qty) + 1)}
                                  className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                                  aria-label={`Increase wishlist qty for ${item.name}`}
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                </button>
                              </div>
                              <button
                                onClick={() => onRemoveWishlist(item.name)}
                                className="p-1 text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono-num text-[12px] font-medium">
                              ×{item.qty}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                            item.prices.tcg === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {(() => {
                            const l = getExternalLinks(item.card);
                            return (
                              <a
                                href={l.tcgplayer}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                                title={l.exactPrint.tcgplayer ? `Direct exact-print listing on TCGplayer` : `Search ${item.name} on TCGplayer`}
                              >
                                {formatUSD(item.prices.tcg)}
                              </a>
                            );
                          })()}
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                            item.prices.ck === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {(() => {
                            const l = getExternalLinks(item.card);
                            return (
                              <a
                                href={l.cardkingdom}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                                title={l.exactPrint.cardkingdom ? `Direct exact-print listing on Card Kingdom` : `Search ${item.name} on Card Kingdom`}
                              >
                                {formatUSD(item.prices.ck)}
                              </a>
                            );
                          })()}
                        </td>
                        <td
                          className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                            item.prices.cm === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {(() => {
                            const l = getExternalLinks(item.card);
                            return (
                              <a
                                href={l.cardmarket}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:underline"
                                title={l.exactPrint.cardmarket ? `Direct exact-print listing on Cardmarket` : `Search ${item.name} on Cardmarket`}
                              >
                                {formatUSD(item.prices.cm)}
                              </a>
                            );
                          })()}
                        </td>
                        <td className="py-3 pl-2 pr-3.5 text-right font-mono-num text-[12.5px] font-medium whitespace-nowrap">
                          {formatUSD(getActiveUnit(item) * item.qty)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="px-3.5 py-2 border-t border-[var(--line)] bg-[var(--bg)]/50 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" />
                  Direct exact-print listing (Scryfall)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full border border-[var(--ink-muted)]" />
                  Store search fallback
                </span>
                <span className="ml-auto hidden sm:inline">Click any set badge to switch print &amp; update links</span>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Checkout Summary */}
        <aside className="lg:sticky lg:top-8 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--line)] pb-3.5">
            <h2 className="text-[16px] font-semibold tracking-[-0.015em]">Checkout Estimate</h2>
            <span className="font-mono-num text-[12px] text-[var(--ink-muted)]">
              {totals.count} {totals.count === 1 ? 'card' : 'cards'}
            </span>
          </div>

          <div className="space-y-2">
            {[
              { id: 'best', label: 'Lowest Combined', sub: 'Mix across vendors', price: totals.best },
              { id: 'tcg', label: 'TCGplayer', sub: `Free shipping ${formatUSD(50)}+`, price: totals.tcg },
              { id: 'ck', label: 'Card Kingdom', sub: `Single package · ${formatUSD(75)}+ free`, price: totals.ck },
              { id: 'cm', label: 'Cardmarket', sub: 'EU market equivalent', price: totals.cm },
            ].map((opt) => {
              const active = vendorMode === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => setVendorMode(opt.id)}
                  className={`w-full flex items-center justify-between p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--surface-subtle)]/70'
                      : 'border-[var(--line)] hover:bg-[var(--surface-subtle)]/40'
                  }`}
                >
                  <div>
                    <div className="text-[13px] font-medium text-[var(--ink)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--ink-muted)]">{opt.sub}</div>
                  </div>
                  <div className="font-mono-num text-[13.5px] font-semibold text-[var(--ink)]">
                    {formatUSD(opt.price)}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--line)] text-[13px]">
            <div className="flex justify-between text-[var(--ink-secondary)]">
              <span>Cards subtotal</span>
              <span className="font-mono-num">{formatUSD(totals.chosenSubtotal)}</span>
            </div>
            <div className="flex justify-between text-[var(--ink-secondary)]">
              <span>Est. shipping</span>
              <span className="font-mono-num">
                {totals.shipping[vendorMode] === 0 ? 'Free' : formatUSD(totals.shipping[vendorMode])}
              </span>
            </div>
            <div className="flex justify-between pt-2.5 border-t border-[var(--line)] text-[16px] font-semibold text-[var(--ink)]">
              <span>Estimated Total</span>
              <span className="font-mono-num">{formatUSD(totals.chosenTotal)}</span>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--line)]">
            <label className="block text-[11px] font-mono-num uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Allocate Purchases To
            </label>
            <select
              value={purchaseTarget}
              onChange={(e) => {
                const v = e.target.value;
                setPurchaseTarget(v);
                if (v === 'atlas_core' && !purchaseAtlasDeckId) setPurchaseAtlasDeckId(atlasDecks[0]?.id || '');
              }}
              className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
            >
              <option value="collection">General Collection (Default)</option>
              <option value="atlas_pool">Atlas Global Pool (1× Shared Staple)</option>
              {atlasDecks.length > 0 && (
                <option value="atlas_core">Atlas Deck · Core Pool</option>
              )}
            </select>
            {purchaseTarget === 'atlas_core' && atlasDecks.length > 0 && (
              <select
                value={purchaseAtlasDeckId || atlasDecks[0]?.id || ''}
                onChange={(e) => setPurchaseAtlasDeckId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[12.5px] cursor-pointer"
              >
                {atlasDecks.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
          </div>

          <button
            disabled={selectedItems.length === 0}
            onClick={handlePurchaseSelected}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13.5px] font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            Mark {totals.count} as Purchased
          </button>

          {selectedItems.length > 0 && (
            <a
              href={getTcgplayerMassEntryUrl(selectedItems)}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full border border-[var(--line-strong)] bg-[var(--surface-subtle)]/60 text-[var(--ink)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] transition-colors"
            >
              Open in TCGplayer Mass Entry
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <p className="text-[11px] leading-relaxed text-[var(--ink-muted)] text-center">
            Marking purchased adds the cards straight into your vault and updates deck completion live. Vendor prices are illustrative estimates derived from Scryfall market snapshots.
          </p>
        </aside>
      </div>

      <PrintPickerModal
        cardName={pickingCard?.name || null}
        currentSet={pickingCard?.set || ''}
        currentCollectorNumber={pickingCard?.collectorNumber || ''}
        confirmLabel="Updates Buy List exact-print links"
        onClose={() => setPickingCard(null)}
        onSelectPrint={(selectedPrint) => {
          onSelectPrint?.(selectedPrint);
          setPickingCard(null);
          onNotify?.(`Updated ${selectedPrint.name} printing to ${selectedPrint.set} #${selectedPrint.collectorNumber}`);
        }}
      />
    </div>
  );
}
