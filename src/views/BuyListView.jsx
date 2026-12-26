import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Maximize2,
  Sparkles,
  Loader2,
  TrendingDown,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ManaCost } from '../components/ManaSymbols.jsx';
import { MarketLogo } from '../components/MarketLogo.jsx';
import { PrintPickerModal } from '../components/PrintPickerModal.jsx';
import {
  csvEscapeCell,
  downloadTextFile,
  fetchCardPrints,
  formatUSD,
  getPrintTreatmentLabel,
} from '../services/scryfall.js';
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

function getVendorLinks(item) {
  const mLinks = getExternalLinks(item.card);
  const printLabel = item.card.set
    ? `${item.card.set}${item.card.collectorNumber ? ` #${item.card.collectorNumber}` : ''}`
    : 'this print';
  const rows = [
    {
      key: 'tcgplayer',
      label: 'TCGplayer',
      sub: 'US singles marketplace',
      href: mLinks.tcgplayer,
      exact: mLinks.exactPrint.tcgplayer,
      price: item.prices.tcg,
      barColor: '#2563eb',
    },
    {
      key: 'cardkingdom',
      label: 'Card Kingdom',
      sub: 'Direct single-package store',
      href: mLinks.cardkingdom,
      exact: mLinks.exactPrint.cardkingdom,
      price: item.prices.ck,
      barColor: '#d97706',
    },
    {
      key: 'cardmarket',
      label: 'Cardmarket',
      sub: 'EU market equivalent',
      href: mLinks.cardmarket,
      exact: mLinks.exactPrint.cardmarket,
      price: item.prices.cm,
      barColor: '#0284c7',
    },
  ];
  if (mLinks.exactPrint.cardhoarder) {
    rows.push({
      key: 'cardhoarder',
      label: 'Cardhoarder',
      sub: 'Digital · MTGO listing',
      href: mLinks.cardhoarder,
      exact: true,
      price: null,
      barColor: '#0d9488',
    });
  }
  return { mLinks, printLabel, rows };
}

function isSamePrint(a, b) {
  if (!a || !b) return false;
  return (
    String(a.set || '').toUpperCase() === String(b.set || '').toUpperCase() &&
    String(a.collectorNumber || '') === String(b.collectorNumber || '')
  );
}

const MAX_INLINE_PRINTS = 16;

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
  const [focusedName, setFocusedName] = useState(null);
  const [navDir, setNavDir] = useState(1); // 1 = next, -1 = prev
  const [printsCache, setPrintsCache] = useState({}); // cardName -> Array<print>
  const [printsLoading, setPrintsLoading] = useState(false);
  const [foilPreviewMap, setFoilPreviewMap] = useState({}); // cardName -> boolean
  const [printPulseKey, setPrintPulseKey] = useState(0);
  const [exitingCard, setExitingCard] = useState(null); // { card, name, foil, dir, key }
  const [exitingBackdrop, setExitingBackdrop] = useState(null); // { src, key }
  const [cardSwapSeq, setCardSwapSeq] = useState(0);
  const prevFocusedRef = useRef(null);
  const prevBackdropRef = useRef(null);
  const exitTimerRef = useRef(null);
  const backdropTimerRef = useRef(null);
  const visualizerRef = useRef(null);
  const printStripRef = useRef(null);

  useEffect(() => {
    setScope(initialScope);
  }, [initialScope]);

  useEffect(() => {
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

  const focusedIdx = useMemo(() => {
    if (!items.length) return -1;
    if (!focusedName) return 0;
    const idx = items.findIndex((i) => i.name.toLowerCase() === focusedName.toLowerCase());
    return idx >= 0 ? idx : 0;
  }, [items, focusedName]);

  const focusedItem = focusedIdx >= 0 ? items[focusedIdx] : null;
  const focusedKey = focusedItem?.name || '';
  const prevItem = items.length > 1 && focusedIdx >= 0 ? items[(focusedIdx - 1 + items.length) % items.length] : null;
  const nextItem = items.length > 1 && focusedIdx >= 0 ? items[(focusedIdx + 1) % items.length] : null;

  const otherItems = useMemo(() => {
    if (!focusedItem) return [];
    return items.filter((i) => i.name.toLowerCase() !== focusedItem.name.toLowerCase());
  }, [items, focusedItem]);

  const stepFocus = useCallback(
    (delta) => {
      if (items.length <= 1 || focusedIdx < 0) return;
      setNavDir(delta >= 0 ? 1 : -1);
      const nextIdx = (focusedIdx + delta + items.length) % items.length;
      setFocusedName(items[nextIdx].name);
    },
    [items, focusedIdx]
  );

  const focusFromQueue = useCallback(
    (name) => {
      const targetIdx = items.findIndex((i) => i.name.toLowerCase() === name.toLowerCase());
      if (targetIdx >= 0 && focusedIdx >= 0) setNavDir(targetIdx >= focusedIdx ? 1 : -1);
      setFocusedName(name);
      const el = visualizerRef.current;
      if (el && el.getBoundingClientRect().top < 0) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [items, focusedIdx]
  );

  // Load alternate prints inline for the active spotlight card
  useEffect(() => {
    if (!focusedKey) return;
    if (Object.prototype.hasOwnProperty.call(printsCache, focusedKey)) {
      setPrintsLoading(false);
      return;
    }
    let cancelled = false;
    setPrintsLoading(true);
    fetchCardPrints(focusedKey).then((list) => {
      if (cancelled) return;
      setPrintsCache((prev) => ({ ...prev, [focusedKey]: Array.isArray(list) ? list : [] }));
      setPrintsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [focusedKey, printsCache]);

  // Keyboard navigation (← / →) when no input or dialog is focused
  useEffect(() => {
    if (items.length <= 1) return;
    const onKeyDown = (e) => {
      if (pickingCard) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFocus(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFocus(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [items.length, pickingCard, stepFocus]);

  const isSelected = (name) => (checked[name] !== undefined ? checked[name] : true);

  const toggleItem = (name) => {
    setChecked((prev) => ({ ...prev, [name]: !isSelected(name) }));
  };

  const allSelected = items.length > 0 && items.every((i) => isSelected(i.name));

  const toggleAllItems = () => {
    const nextVal = !allSelected;
    const next = {};
    for (const i of items) next[i.name] = nextVal;
    setChecked(next);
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

  const handleApplyPrint = (print, isFoilSave = false) => {
    if (!print) return;
    onSelectPrint?.(print);
    setFoilPreviewMap((prev) => ({ ...prev, [print.name]: Boolean(isFoilSave) }));
    setPrintPulseKey((k) => k + 1);
    onNotify?.(`Updated ${print.name} printing to ${print.set} #${print.collectorNumber}`);
  };

  // Inline prints prepared for the currently focused card
  const allFocusedPrints = focusedItem ? printsCache[focusedItem.name] || [] : [];
  const inlinePrints = useMemo(() => {
    if (!focusedItem || !allFocusedPrints.length) return [];
    const slice = allFocusedPrints.slice(0, MAX_INLINE_PRINTS);
    if (slice.some((p) => isSamePrint(p, focusedItem.card))) return slice;
    const activePrint = allFocusedPrints.find((p) => isSamePrint(p, focusedItem.card));
    if (activePrint) return [activePrint, ...slice.slice(0, MAX_INLINE_PRINTS - 1)];
    return slice;
  }, [allFocusedPrints, focusedItem]);
  const hiddenPrintsCount = Math.max(0, allFocusedPrints.length - inlinePrints.length);

  // Keep the active printing smoothly centered inside the horizontal strip without scrolling the page
  useEffect(() => {
    const strip = printStripRef.current;
    if (!strip || !focusedItem) return;
    const activeEl = strip.querySelector('[aria-pressed="true"]');
    if (!activeEl) return;
    const targetLeft =
      activeEl.offsetLeft - Math.max(0, (strip.clientWidth - activeEl.offsetWidth) / 2);
    strip.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
  }, [focusedItem?.name, focusedItem?.card?.set, focusedItem?.card?.collectorNumber, inlinePrints.length]);

  const focusedShowFoil = focusedItem ? Boolean(foilPreviewMap[focusedItem.name]) : false;
  const focusedVendorData = focusedItem ? getVendorLinks(focusedItem) : null;
  const focusedMinPrice = focusedItem
    ? Math.min(focusedItem.prices.tcg, focusedItem.prices.ck, focusedItem.prices.cm)
    : 0;
  const focusedMaxPrice = focusedItem
    ? Math.max(focusedItem.prices.tcg, focusedItem.prices.ck, focusedItem.prices.cm)
    : 0;
  const focusedSpread = Math.max(0, +(focusedMaxPrice - focusedMinPrice).toFixed(2));
  const focusedTreatment = focusedItem ? getPrintTreatmentLabel(focusedItem.card) : '';
  const focusedHasUsdSnapshot = focusedItem ? Number(focusedItem.card?.usd) > 0 : false;
  const focusedHasFoilPrice = focusedItem ? Number(focusedItem.card?.usdFoil) > 0 : false;
  const focusedArtBackdrop = focusedItem?.card?.imageArtCrop || focusedItem?.card?.imageNormal || null;
  const queueProgressPct = items.length > 0 ? ((focusedIdx + 1) / items.length) * 100 : 0;

  // Dual-layer outgoing card transition whenever focused card changes
  useEffect(() => {
    const prev = prevFocusedRef.current;
    if (prev && focusedItem && prev.name.toLowerCase() !== focusedItem.name.toLowerCase()) {
      clearTimeout(exitTimerRef.current);
      setCardSwapSeq((s) => s + 1);
      setExitingCard({ ...prev, dir: navDir, key: Date.now() });
      exitTimerRef.current = setTimeout(() => setExitingCard(null), 480);
    }
    if (focusedItem) {
      prevFocusedRef.current = {
        name: focusedItem.name,
        card: focusedItem.card,
        foil: focusedShowFoil,
      };
    } else {
      prevFocusedRef.current = null;
    }
  }, [focusedItem?.name, navDir]);

  // Keep latest card print/foil stored for the next outgoing transition
  useEffect(() => {
    if (focusedItem && prevFocusedRef.current?.name === focusedItem.name) {
      prevFocusedRef.current = {
        name: focusedItem.name,
        card: focusedItem.card,
        foil: focusedShowFoil,
      };
    }
  }, [focusedItem?.card, focusedShowFoil]);

  // Dual-layer ambient backdrop crossfade whenever card or printing artwork changes
  useEffect(() => {
    const prevSrc = prevBackdropRef.current;
    if (prevSrc && focusedArtBackdrop && prevSrc !== focusedArtBackdrop) {
      clearTimeout(backdropTimerRef.current);
      setExitingBackdrop({ src: prevSrc, key: Date.now() });
      backdropTimerRef.current = setTimeout(() => setExitingBackdrop(null), 620);
    }
    prevBackdropRef.current = focusedArtBackdrop;
  }, [focusedArtBackdrop]);

  useEffect(() => {
    return () => {
      clearTimeout(exitTimerRef.current);
      clearTimeout(backdropTimerRef.current);
    };
  }, []);

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            Buy List
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            Focus a card to pick its exact printing and compare markets, then queue through the rest below.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyMassEntry}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Mass Entry'}
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onOpenAddWishlist}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer transition-opacity"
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
            type="button"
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

      {/* Main Split: Centric Visualizer + Bottom Queue | Sticky Checkout Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_310px] gap-6 items-start">
        <div className="min-w-0 space-y-6">
          {items.length === 0 ? (
            <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)]/60">
              <CheckCircle2 className="w-8 h-8 text-[var(--positive)] mx-auto mb-2" />
              <div className="text-[15px] font-medium">You own every card in this scope</div>
              <p className="text-[13px] text-[var(--ink-muted)] mt-1">
                Switch scope or add wishlist targets to plan your next pickup.
              </p>
            </div>
          ) : (
            <>
              {/* Centric Card Visualizer Stage */}
              {focusedItem && focusedVendorData && (
                <section
                  ref={visualizerRef}
                  aria-label={`Focused buy list card: ${focusedItem.name}`}
                  className="relative rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden scroll-mt-6"
                >
                  {/* Dynamic Dual-Layer Ambient Artwork Crossfade */}
                  {(focusedArtBackdrop || exitingBackdrop) && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 overflow-hidden z-0"
                    >
                      {exitingBackdrop && (
                        <div key={`bg-out-${exitingBackdrop.key}`} className="absolute inset-0 animate-backdrop-out">
                          <img
                            src={exitingBackdrop.src}
                            alt=""
                            className="ambient-art-blur absolute -left-24 -top-12 w-[520px] h-[520px] object-cover scale-110 opacity-[0.22] dark:opacity-[0.30]"
                          />
                        </div>
                      )}
                      {focusedArtBackdrop && (
                        <div key={`bg-in-${focusedArtBackdrop}`} className="absolute inset-0 animate-backdrop-in">
                          <img
                            src={focusedArtBackdrop}
                            alt=""
                            className="ambient-art-blur absolute -left-24 -top-12 w-[520px] h-[520px] object-cover scale-110 opacity-[0.22] dark:opacity-[0.30]"
                          />
                        </div>
                      )}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(108deg, transparent 0%, var(--surface) 58%)',
                        }}
                      />
                    </div>
                  )}

                  {/* Visualizer Top Stepper Bar with Adjacent Art Peeks */}
                  <div className="relative z-10 px-3.5 sm:px-5 py-2.5 border-b border-[var(--line)] flex items-center justify-between gap-2 bg-[var(--surface)]/55 backdrop-blur-sm">
                    <button
                      type="button"
                      onClick={() => stepFocus(-1)}
                      disabled={items.length <= 1}
                      className="inline-flex items-center gap-2 pl-2 pr-3 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)]/80 text-[12.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-all group"
                      title={prevItem ? `Previous: ${prevItem.name} (←)` : 'Previous card (←)'}
                      aria-label={prevItem ? `Previous card: ${prevItem.name}` : 'Previous card'}
                    >
                      <ChevronLeft className="w-4 h-4 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                      {prevItem && (
                        <CardArtwork
                          card={prevItem.card}
                          variant="thumb"
                          className="hidden sm:block w-4 h-[22px] rounded-[2px] border border-[var(--line-strong)] shrink-0 opacity-85 group-hover:opacity-100 transition-opacity"
                        />
                      )}
                      <span>Back</span>
                    </button>

                    <div className="flex flex-col items-center min-w-0">
                      <span className="font-mono-num text-[12px] font-semibold text-[var(--ink)] whitespace-nowrap">
                        {focusedIdx + 1} / {items.length}
                      </span>
                      {items.length > 1 && (
                        <span className="hidden sm:block font-mono-num text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                          Use ← → keys
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => stepFocus(1)}
                      disabled={items.length <= 1}
                      className="inline-flex items-center gap-2 pl-3 pr-2 py-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-92 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-all group"
                      title={nextItem ? `Next: ${nextItem.name} (→)` : 'Next card (→)'}
                      aria-label={nextItem ? `Next card: ${nextItem.name}` : 'Next card'}
                    >
                      <span>Next</span>
                      {nextItem && (
                        <CardArtwork
                          card={nextItem.card}
                          variant="thumb"
                          className="hidden sm:block w-4 h-[22px] rounded-[2px] ring-1 ring-white/25 dark:ring-black/20 shrink-0 opacity-90 group-hover:opacity-100 transition-opacity"
                        />
                      )}
                      <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </div>

                  {/* Queue Progress Rail */}
                  <div className="relative z-10 h-[2px] w-full bg-[var(--line)] overflow-hidden" aria-hidden="true">
                    <div
                      className="h-full bg-[var(--ink)] transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      style={{ width: `${queueProgressPct}%` }}
                    />
                  </div>

                  {/* Visualizer Body */}
                  <div className="relative z-10 p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[238px_minmax(0,1fr)] xl:grid-cols-[268px_minmax(0,1fr)] gap-6 xl:gap-7 items-start">
                    {/* Hero Card Art Stage (Dual-Layer Directional Cross-Slide) */}
                    <div className="mx-auto w-[216px] sm:w-[240px] md:w-full max-w-[268px] shrink-0">
                      <div className="relative aspect-[63/88]">
                        {exitingCard && (
                          <div
                            key={`exit-${exitingCard.key}`}
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 z-0 ${
                              exitingCard.dir >= 0
                                ? 'animate-spotlight-out-next'
                                : 'animate-spotlight-out-prev'
                            }`}
                          >
                            <CardArtwork
                              card={exitingCard.card}
                              foil={exitingCard.foil}
                              loading="eager"
                              className="w-full h-full drop-shadow-[0_18px_28px_rgba(16,18,22,0.28)]"
                            />
                          </div>
                        )}

                        <div
                          key={`enter-${focusedItem.name}-${cardSwapSeq}`}
                          className={`relative z-10 w-full h-full ${
                            cardSwapSeq > 0
                              ? navDir >= 0
                                ? 'animate-spotlight-next'
                                : 'animate-spotlight-prev'
                              : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onInspectCard?.(focusedItem.name)}
                            className="relative block w-full h-full text-left rounded-[14px] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--ink)] group"
                            aria-label={`Inspect full details for ${focusedItem.name}`}
                          >
                            <div
                              key={`${focusedItem.card.set}-${focusedItem.card.collectorNumber}-${printPulseKey}`}
                              className={`relative w-full h-full bg-transparent ${
                                printPulseKey > 0 ? 'animate-print-swap' : ''
                              }`}
                            >
                              <CardArtwork
                                card={focusedItem.card}
                                foil={focusedShowFoil}
                                tilt
                                loading="eager"
                                className="w-full h-full drop-shadow-[0_22px_36px_rgba(16,18,22,0.34)] transition-[filter] duration-300"
                                overlay={
                                  (printPulseKey > 0 || cardSwapSeq > 0) ? (
                                    <span
                                      key={`glint-${cardSwapSeq}-${printPulseKey}`}
                                      aria-hidden="true"
                                      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
                                      style={{ borderRadius: 'inherit' }}
                                    >
                                      <span
                                        className="block absolute inset-y-0 w-[44%] animate-card-glint"
                                        style={{
                                          background:
                                            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.38) 50%, transparent 100%)',
                                        }}
                                      />
                                    </span>
                                  ) : null
                                }
                              />
                            </div>
                          </button>
                        </div>
                      </div>

                      <div
                        key={`meta-${focusedItem.name}-${focusedItem.card.set}-${focusedItem.card.collectorNumber}`}
                        className="mt-3.5 flex items-center justify-between gap-2 text-[11.5px] animate-price-pop"
                      >
                        <button
                          type="button"
                          onClick={() => setPickingCard(focusedItem.card)}
                          className="inline-flex items-center gap-1.5 font-mono-num text-[11px] px-2.5 py-1 rounded-full bg-[var(--surface-solid)]/80 dark:bg-[var(--surface-subtle)] border border-[var(--line)] text-[var(--ink)] hover:border-[var(--line-strong)] cursor-pointer transition-colors truncate max-w-[70%]"
                          title="Open full print picker with set & finish filters"
                        >
                          <span className="truncate">
                            {focusedItem.card.set || 'SET'}
                            {focusedItem.card.collectorNumber ? ` #${focusedItem.card.collectorNumber}` : ''}
                          </span>
                          {focusedTreatment && (
                            <span className="text-[var(--ink-secondary)] hidden sm:inline">· {focusedTreatment}</span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectCard?.(focusedItem.name)}
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer shrink-0 transition-colors"
                        >
                          <Maximize2 className="w-3 h-3" />
                          Details
                        </button>
                      </div>
                    </div>

                    {/* Right Column: Directional Identity, Persistent Animated Markets & Inline Print Chooser */}
                    <div className="min-w-0 space-y-5">
                      {/* Identity (directional slide matches Back / Next) */}
                      <div
                        key={`info-${focusedItem.name}-${cardSwapSeq}`}
                        className={`space-y-1.5 ${
                          cardSwapSeq > 0
                            ? navDir >= 0
                              ? 'animate-spotlight-info-next'
                              : 'animate-spotlight-info-prev'
                            : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h2 className="text-[23px] sm:text-[27px] font-semibold tracking-[-0.025em] leading-[1.1] text-[var(--ink)] text-balance">
                            {focusedItem.name}
                          </h2>
                          <ManaCost cost={focusedItem.card.manaCost} size="sm" />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--ink-secondary)]">
                          <span>{focusedItem.card.typeLine}</span>
                          {focusedItem.card.setName && (
                            <>
                              <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                              <span className="truncate">{focusedItem.card.setName}</span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {focusedItem.sources.map((src) => (
                            <span
                              key={src}
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${
                                src === 'Wishlist'
                                  ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                  : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                              }`}
                            >
                              {src}
                            </span>
                          ))}
                          {focusedHasFoilPrice && (
                            <button
                              type="button"
                              onClick={() =>
                                setFoilPreviewMap((prev) => ({
                                  ...prev,
                                  [focusedItem.name]: !focusedShowFoil,
                                }))
                              }
                              className={`inline-flex items-center gap-1 text-[11px] font-mono-num px-2 py-0.5 rounded-full border cursor-pointer transition-all ${
                                focusedShowFoil
                                  ? 'border-[var(--ink)] bg-[var(--accent)] text-[var(--accent-ink)]'
                                  : 'border-[var(--line-strong)] bg-[var(--surface)]/70 text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--ink)]'
                              }`}
                              title="Preview foil sheen and Scryfall foil market snapshot"
                            >
                              <Sparkles className="w-3 h-3" />
                              Foil {formatUSD(focusedItem.card.usdFoil)}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Include + Quantity Controls */}
                      <div className="pt-3.5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--ink)] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isSelected(focusedItem.name)}
                            onChange={() => toggleItem(focusedItem.name)}
                            className="w-4 h-4 rounded accent-[var(--ink)] cursor-pointer"
                          />
                          <span>Include in checkout</span>
                        </label>

                        <div className="flex items-center gap-2.5">
                          {focusedItem.isCustom ? (
                            <div className="inline-flex items-center gap-1.5">
                              <div className="inline-flex items-center rounded-full border border-[var(--line-strong)] bg-[var(--surface)]/70 overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const wq = focusedItem.wishQty || focusedItem.qty;
                                    return wq <= 1
                                      ? onRemoveWishlist(focusedItem.name)
                                      : onUpdateWishlistQty(focusedItem.name, wq - 1);
                                  }}
                                  className="px-2.5 py-1 hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
                                  aria-label={`Decrease wishlist qty for ${focusedItem.name}`}
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="font-mono-num text-[12.5px] font-medium px-2 min-w-[28px] text-center">
                                  {focusedItem.qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateWishlistQty(
                                      focusedItem.name,
                                      (focusedItem.wishQty || focusedItem.qty) + 1
                                    )
                                  }
                                  className="px-2.5 py-1 hover:bg-[var(--surface-subtle)] cursor-pointer transition-colors"
                                  aria-label={`Increase wishlist qty for ${focusedItem.name}`}
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveWishlist(focusedItem.name)}
                                className="p-1.5 rounded-full text-[var(--ink-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] cursor-pointer transition-colors"
                                aria-label={`Remove ${focusedItem.name} from wishlist`}
                                title="Remove from wishlist"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-mono-num text-[12.5px] text-[var(--ink-secondary)]">
                              Qty needed: <strong className="text-[var(--ink)] font-semibold">×{focusedItem.qty}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Market Prices with Brand Logos & Animated Comparison Bars */}
                      <div className="pt-3.5 border-t border-[var(--line)] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                              Markets
                            </h3>
                            {focusedSpread >= 0.05 && (
                              <span className="inline-flex items-center gap-1 font-mono-num text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                                <TrendingDown className="w-3 h-3" />
                                Spread {formatUSD(focusedSpread)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-[var(--ink-muted)]">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" aria-hidden="true" />
                              Direct print
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full border border-[var(--ink-muted)]" aria-hidden="true" />
                              Search
                            </span>
                          </div>
                        </div>

                        <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                          {focusedVendorData.rows.map((v) => {
                            const isLowest = v.price !== null && v.price === focusedMinPrice;
                            const delta = v.price !== null ? Math.max(0, +(v.price - focusedMinPrice).toFixed(2)) : 0;
                            const barPct =
                              v.price !== null && focusedMaxPrice > 0
                                ? Math.max(18, Math.round((v.price / focusedMaxPrice) * 100))
                                : 0;
                            return (
                              <a
                                key={v.key}
                                href={v.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between gap-3 py-2.5 px-2.5 -mx-2.5 rounded-xl hover:bg-[var(--surface-subtle)]/75 transition-all group"
                                title={
                                  v.exact
                                    ? `Open direct exact-print listing (${focusedVendorData.printLabel}) on ${v.label}`
                                    : `Search ${focusedItem.name} on ${v.label}`
                                }
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  <div className="relative shrink-0 transition-transform duration-200 group-hover:scale-105">
                                    <MarketLogo vendor={v.key} size="md" />
                                    <span
                                      className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[var(--surface-solid)] ${
                                        v.exact
                                          ? 'bg-[var(--positive)]'
                                          : 'bg-[var(--surface-subtle)] border border-[var(--ink-muted)]'
                                      }`}
                                      aria-hidden="true"
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                      <span className="text-[13.5px] font-medium text-[var(--ink)] group-hover:underline">
                                        {v.label}
                                      </span>
                                      {isLowest ? (
                                        <span className="font-mono-num text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)]">
                                          Lowest
                                        </span>
                                      ) : delta >= 0.01 ? (
                                        <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                                          +{formatUSD(delta)}
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                      {v.exact ? `Exact print (${focusedVendorData.printLabel})` : v.sub}
                                    </div>
                                    {v.price !== null && (
                                      <div className="mt-1.5 h-[4px] w-full max-w-[190px] rounded-full bg-[var(--line)] overflow-hidden" aria-hidden="true">
                                        <div
                                          className="h-full rounded-full transition-[width,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                                          style={{
                                            width: `${barPct}%`,
                                            backgroundColor: isLowest ? 'var(--positive)' : v.barColor,
                                            opacity: isLowest ? 0.94 : 0.72,
                                          }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 shrink-0 text-right">
                                  <div>
                                    <div
                                      key={`${focusedItem.name}-${focusedItem.card.set}-${v.price}`}
                                      className={`font-mono-num text-[14.5px] font-semibold animate-price-pop ${
                                        isLowest ? 'text-[var(--positive)]' : 'text-[var(--ink)]'
                                      }`}
                                    >
                                      {v.price !== null ? formatUSD(v.price) : 'MTGO'}
                                    </div>
                                    {v.price !== null && focusedItem.qty > 1 && (
                                      <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                                        ×{focusedItem.qty} · {formatUSD(v.price * focusedItem.qty)}
                                      </div>
                                    )}
                                  </div>
                                  <ExternalLink className="w-3.5 h-3.5 text-[var(--ink-muted)] group-hover:text-[var(--ink)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0" />
                                </div>
                              </a>
                            );
                          })}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--ink-muted)]">
                          <span>
                            {focusedHasUsdSnapshot
                              ? `Anchored to Scryfall snapshot (${formatUSD(focusedItem.card.usd)})${focusedShowFoil ? ' · foil sheen preview only' : ''}`
                              : 'No Scryfall USD snapshot — showing fallback est.'}
                          </span>
                          <div className="flex items-center gap-3 font-medium">
                            <a
                              href={focusedVendorData.mLinks.scryfall}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 hover:text-[var(--ink)] transition-colors"
                            >
                              <MarketLogo vendor="scryfall" size="xs" />
                              Scryfall
                              <ExternalLink className="w-2.5 h-2.5 opacity-65" />
                            </a>
                            <a
                              href={focusedVendorData.mLinks.edhrec}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 hover:text-[var(--ink)] transition-colors"
                            >
                              <MarketLogo vendor="edhrec" size="xs" />
                              EDHREC
                              <ExternalLink className="w-2.5 h-2.5 opacity-65" />
                            </a>
                          </div>
                        </div>
                      </div>

                      {/* Inline Printing Chooser */}
                      <div className="pt-3.5 border-t border-[var(--line)] space-y-2.5 min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                            Choose Printing
                            {allFocusedPrints.length > 0 && (
                              <span className="ml-2 font-mono-num text-[11.5px] font-normal text-[var(--ink-muted)]">
                                {allFocusedPrints.length} editions
                              </span>
                            )}
                          </h3>
                          <button
                            type="button"
                            onClick={() => setPickingCard(focusedItem.card)}
                            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer transition-colors"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            All prints &amp; filters
                          </button>
                        </div>

                        {printsLoading ? (
                          <div className="flex items-center gap-2.5 py-2 text-[12px] text-[var(--ink-muted)]">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>Loading editions from Scryfall…</span>
                          </div>
                        ) : inlinePrints.length === 0 ? (
                          <p className="text-[12px] text-[var(--ink-muted)] py-1">
                            Alternate printings unavailable right now — use &ldquo;All prints &amp; filters&rdquo; to retry.
                          </p>
                        ) : (
                          <div
                            ref={printStripRef}
                            className="relative flex items-stretch gap-2.5 overflow-x-auto pt-1 pb-2 -mx-1 px-1 max-w-full"
                          >
                            {inlinePrints.map((p) => {
                              const selected = isSamePrint(p, focusedItem.card);
                              const pPrice = p.usd ?? p.usdFoil ?? null;
                              const pTreatment = getPrintTreatmentLabel(p);
                              return (
                                <button
                                  type="button"
                                  key={`${p.set}-${p.collectorNumber}`}
                                  onClick={() => handleApplyPrint(p, !p.usd && Boolean(p.usdFoil))}
                                  aria-pressed={selected}
                                  className={`shrink-0 w-[78px] sm:w-[82px] rounded-lg p-1 text-left transition-all duration-200 cursor-pointer border ${
                                    selected
                                      ? 'border-[var(--ink)] ring-1 ring-[var(--ink)] bg-[var(--surface-subtle)] -translate-y-0.5 shadow-sm'
                                      : 'border-transparent hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:bg-[var(--surface-subtle)]/55'
                                  }`}
                                  title={`${p.setName || p.set} (${p.set} #${p.collectorNumber})${pTreatment ? ` · ${pTreatment}` : ''}${pPrice ? ` · ${formatUSD(pPrice)}` : ''}`}
                                >
                                  <div className="relative aspect-[63/88] rounded-[5px] overflow-hidden bg-[var(--surface-subtle)]">
                                    <img
                                      src={p.imageSmall || p.imageNormal}
                                      alt={`${p.name} ${p.set} #${p.collectorNumber}`}
                                      loading="lazy"
                                      className="w-full h-full object-cover"
                                    />
                                    {selected && (
                                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm">
                                        <Check className="w-2.5 h-2.5" />
                                      </span>
                                    )}
                                    {!selected && pTreatment && (
                                      <span className="absolute bottom-1 left-1 right-1 text-center font-mono-num text-[7.5px] uppercase tracking-[0.04em] px-1 py-0.5 rounded bg-black/70 text-white/95 truncate backdrop-blur-[2px]">
                                        {pTreatment}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1 px-0.5 leading-tight">
                                    <div className="font-mono-num text-[9.5px] font-medium text-[var(--ink)] truncate">
                                      {p.set} #{p.collectorNumber}
                                    </div>
                                    <div className="font-mono-num text-[9.5px] text-[var(--ink-muted)] truncate">
                                      {pPrice !== null ? formatUSD(pPrice) : '—'}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                            {hiddenPrintsCount > 0 && (
                              <button
                                type="button"
                                onClick={() => setPickingCard(focusedItem.card)}
                                className="shrink-0 w-[78px] sm:w-[82px] rounded-lg border border-dashed border-[var(--line-strong)] hover:border-[var(--ink)] hover:bg-[var(--surface-subtle)]/60 flex flex-col items-center justify-center gap-1 p-2 text-center cursor-pointer transition-all hover:-translate-y-0.5"
                              >
                                <span className="font-mono-num text-[13px] font-semibold text-[var(--ink)]">
                                  +{hiddenPrintsCount}
                                </span>
                                <span className="text-[10px] text-[var(--ink-secondary)] leading-tight">
                                  More prints
                                </span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* Bottom Queue: Rest of Cards */}
              {otherItems.length > 0 ? (
                <section aria-label="Rest of buy list" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <div className="flex items-baseline gap-2.5">
                      <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                        Rest of Buy List
                      </h2>
                      <span className="font-mono-num text-[12px] text-[var(--ink-muted)]">
                        {otherItems.length} {otherItems.length === 1 ? 'card' : 'cards'} remaining
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-[12px]">
                      <span className="hidden sm:inline text-[var(--ink-muted)]">
                        Click a row to focus above
                      </span>
                      <button
                        type="button"
                        onClick={toggleAllItems}
                        className="font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer transition-colors"
                      >
                        {allSelected ? 'Clear selection' : 'Select all'}
                      </button>
                    </div>
                  </div>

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
                        {otherItems.map((item) => {
                          const active = isSelected(item.name);
                          const minPrice = Math.min(item.prices.tcg, item.prices.ck, item.prices.cm);
                          const { rows: vendorRows, printLabel } = getVendorLinks(item);
                          return (
                            <tr
                              key={item.name}
                              onClick={() => focusFromQueue(item.name)}
                              className={`cursor-pointer transition-colors group ${
                                active ? 'hover:bg-[var(--surface-subtle)]/55' : 'opacity-45 hover:opacity-75'
                              }`}
                            >
                              <td
                                className="py-3 pl-3.5 pr-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  checked={active}
                                  onChange={() => toggleItem(item.name)}
                                  aria-label={`Include ${item.name} in checkout`}
                                  className="w-4 h-4 rounded accent-[var(--ink)] cursor-pointer"
                                />
                              </td>
                              <td className="py-3 px-2">
                                <div className="flex items-center gap-2.5 text-left">
                                  <CardArtwork
                                    card={item.card}
                                    variant="thumb"
                                    className="w-8 h-11 rounded-[4px] border border-[var(--line)] shrink-0 transition-transform duration-200 group-hover:scale-105"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          focusFromQueue(item.name);
                                        }}
                                        className="font-medium text-[var(--ink)] group-hover:underline truncate max-w-[180px] xl:max-w-[230px] block text-left cursor-pointer"
                                      >
                                        {item.name}
                                      </button>
                                      <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0 hidden sm:block" />
                                    </div>
                                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                                      <ManaCost cost={item.card.manaCost} size="xs" />
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPickingCard(item.card);
                                        }}
                                        className="font-mono-num text-[10.5px] px-1.5 py-0.5 rounded bg-[var(--bg)] border border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] cursor-pointer transition-colors"
                                        title={`Change printing for ${item.name}`}
                                      >
                                        {item.card.set || 'Print'}
                                        {item.card.collectorNumber ? ` #${item.card.collectorNumber}` : ''}
                                      </button>
                                      {item.sources.map((src) => (
                                        <span
                                          key={src}
                                          className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                                            src === 'Wishlist'
                                              ? 'bg-[var(--warning-soft)] text-[var(--warning)]'
                                              : 'bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                                          }`}
                                        >
                                          {src}
                                        </span>
                                      ))}
                                    </div>
                                    <div
                                      className="mt-1.5 flex flex-wrap items-center gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {vendorRows.map((v) => (
                                        <a
                                          key={v.key}
                                          href={v.href}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className={`inline-flex items-center gap-1 font-mono-num text-[9.5px] pl-1 pr-1.5 py-0.5 rounded-full border transition-all whitespace-nowrap ${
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
                                          <MarketLogo vendor={v.key} size="xs" />
                                          <span>{v.label}</span>
                                          {v.exact && (
                                            <span
                                              className="w-1.5 h-1.5 rounded-full bg-[var(--positive)] shrink-0"
                                              aria-hidden="true"
                                            />
                                          )}
                                        </a>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td
                                className="py-3 px-2 text-center whitespace-nowrap"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {item.isCustom ? (
                                  <div className="inline-flex items-center gap-1">
                                    <div className="inline-flex items-center rounded border border-[var(--line)]">
                                      <button
                                        type="button"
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
                                        type="button"
                                        onClick={() => onUpdateWishlistQty(item.name, (item.wishQty || item.qty) + 1)}
                                        className="p-1 hover:bg-[var(--surface-subtle)] cursor-pointer"
                                        aria-label={`Increase wishlist qty for ${item.name}`}
                                      >
                                        <Plus className="w-2.5 h-2.5" />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onRemoveWishlist(item.name)}
                                      className="p-1 text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                                      aria-label={`Remove ${item.name}`}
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
                                onClick={(e) => e.stopPropagation()}
                                className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                                  item.prices.tcg === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                <a
                                  href={vendorRows[0].href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline"
                                  title={vendorRows[0].exact ? 'Direct exact-print listing on TCGplayer' : `Search ${item.name} on TCGplayer`}
                                >
                                  {formatUSD(item.prices.tcg)}
                                </a>
                              </td>
                              <td
                                onClick={(e) => e.stopPropagation()}
                                className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                                  item.prices.ck === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                <a
                                  href={vendorRows[1].href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline"
                                  title={vendorRows[1].exact ? 'Direct exact-print listing on Card Kingdom' : `Search ${item.name} on Card Kingdom`}
                                >
                                  {formatUSD(item.prices.ck)}
                                </a>
                              </td>
                              <td
                                onClick={(e) => e.stopPropagation()}
                                className={`py-3 px-2 text-right font-mono-num text-[11.5px] whitespace-nowrap hidden xl:table-cell ${
                                  item.prices.cm === minPrice ? 'text-[var(--positive)] font-semibold' : 'text-[var(--ink-muted)]'
                                }`}
                              >
                                <a
                                  href={vendorRows[2].href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline"
                                  title={vendorRows[2].exact ? 'Direct exact-print listing on Cardmarket' : `Search ${item.name} on Cardmarket`}
                                >
                                  {formatUSD(item.prices.cm)}
                                </a>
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
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--positive)]" aria-hidden="true" />
                        Direct exact-print listing (Scryfall)
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full border border-[var(--ink-muted)]" aria-hidden="true" />
                        No dot = store search fallback
                      </span>
                      <span className="ml-auto hidden sm:inline">Click any card row to inspect above</span>
                    </div>
                  </div>
                </section>
              ) : (
                <p className="text-center text-[12.5px] text-[var(--ink-muted)] py-2">
                  No other cards remaining in this scope.
                </p>
              )}
            </>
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
                  type="button"
                  key={opt.id}
                  onClick={() => setVendorMode(opt.id)}
                  className={`w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--ink)] bg-[var(--surface-subtle)]/75'
                      : 'border-[var(--line)] hover:bg-[var(--surface-subtle)]/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MarketLogo vendor={opt.id} size="sm" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ink)] truncate">{opt.label}</div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate">{opt.sub}</div>
                    </div>
                  </div>
                  <div className="font-mono-num text-[13.5px] font-semibold text-[var(--ink)] shrink-0">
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
            type="button"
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
              <MarketLogo vendor="tcgplayer" size="xs" />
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
        onSelectPrint={(selectedPrint, isFoilSave) => {
          handleApplyPrint(selectedPrint, isFoilSave);
          setPickingCard(null);
        }}
      />
    </div>
  );
}
