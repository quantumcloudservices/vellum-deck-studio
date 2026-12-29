import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  LayoutGrid,
  List,
  Sparkles,
  ExternalLink,
  Copy,
  Check,
  ShoppingBag,
  X,
  Plus,
  Minus,
  Sun,
  Moon,
  ArrowUpDown,
  Tag,
  MessageSquare,
  Globe,
  Loader2,
  Info,
} from 'lucide-react';
import { CardArtwork } from '../CardArtwork.jsx';
import { ManaCost } from '../ManaSymbols.jsx';
import { MarketLogo } from '../MarketLogo.jsx';
import {
  formatUSD,
  getPrintVariantKey,
  hydrateCardsFromScryfall,
  hydrateExactPrintsFromScryfall,
  loadScryfallCache,
} from '../../services/scryfall.js';
import { getExternalLinks } from '../../services/cardInsights.js';

const EUR_TO_USD = 1.09; // Approximate EUR->USD conversion for Cardmarket trend comparison

const RARITY_RANK = { mythic: 4, rare: 3, uncommon: 2, common: 1, special: 3, bonus: 3 };
const COLOR_LABELS = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green', M: 'Multicolor', C: 'Colorless' };
const COLOR_ORDER = ['White', 'Blue', 'Black', 'Red', 'Green', 'Multicolor', 'Colorless'];

const TYPE_LABELS = {
  trade: { label: 'Trade Binder', tone: 'bg-[var(--positive-soft)] text-[var(--positive)]' },
  sell: { label: 'Sell Catalog', tone: 'bg-[var(--warning-soft)] text-[var(--warning)]' },
  both: { label: 'Trade & Sell', tone: 'bg-[var(--accent-soft)] text-[var(--ink)]' },
};

function getTop3Markets(card, finish = 'nonfoil') {
  const isFoil = finish === 'foil' || finish === 'etched';
  const baseUsd = Number(isFoil ? (card?.usdFoil ?? (Number(card?.usd) || 0) * 1.65) : (card?.usd || 0)) || 0;
  const rawEur = Number(isFoil ? (card?.eurFoil ?? card?.eur ?? 0) : (card?.eur ?? 0)) || 0;
  const hasRealEur = rawEur > 0;
  const cmUsd = hasRealEur ? +(rawEur * EUR_TO_USD).toFixed(2) : +(baseUsd * 0.91).toFixed(2);
  const ckEst = +(baseUsd * 1.12).toFixed(2);
  return {
    tcg: +baseUsd.toFixed(2),
    cmUsd,
    cmEur: hasRealEur ? +rawEur.toFixed(2) : null,
    hasRealEur,
    ck: ckEst,
  };
}

function getColorBucket(card) {
  const id = card?.colorIdentity || card?.colors || [];
  if (id.length === 0) return COLOR_LABELS.C;
  if (id.length > 1) return COLOR_LABELS.M;
  return COLOR_LABELS[id[0]] || COLOR_LABELS.C;
}

function getGroupKey(item, groupBy) {
  if (groupBy === 'sections') return item.section || 'Other Singles';
  if (groupBy === 'binder') return item.binder || 'Trade Binder';
  if (groupBy === 'type') return item.card?.superType || 'Other';
  if (groupBy === 'color') return getColorBucket(item.card);
  if (groupBy === 'rarity') {
    const r = String(item.card?.rarity || 'common').toLowerCase();
    return r[0].toUpperCase() + r.slice(1);
  }
  return '';
}

function PublicCardQuickView({ item, showMarkets, inquiryQty, onSetInquiryQty, onClose }) {
  if (!item) return null;
  const links = getExternalLinks(item.card);
  const m = item.markets;
  const rows = [
    {
      key: 'tcgplayer',
      label: 'TCGplayer',
      sub: m.tcg > 0 ? 'Scryfall USD Market snapshot' : 'No USD snapshot',
      href: links.tcgplayer,
      exact: links.exactPrint.tcgplayer,
      price: m.tcg,
      extra: null,
      barColor: '#2563eb',
    },
    {
      key: 'cardmarket',
      label: 'Cardmarket',
      sub: m.hasRealEur ? `EU Trend · €${m.cmEur.toFixed(2)} real snapshot` : 'Illustrative EU equiv. (×0.91)',
      href: links.cardmarket,
      exact: links.exactPrint.cardmarket,
      price: m.cmUsd,
      extra: m.hasRealEur ? `€${m.cmEur.toFixed(2)}` : null,
      barColor: '#0284c7',
    },
    {
      key: 'cardkingdom',
      label: 'Card Kingdom',
      sub: 'Illustrative retail est. (×1.12)',
      href: links.cardkingdom,
      exact: links.exactPrint.cardkingdom,
      price: m.ck,
      extra: null,
      barColor: '#d97706',
    },
  ];
  const validPrices = rows.map((r) => r.price).filter((p) => p > 0);
  const minP = validPrices.length ? Math.min(...validPrices) : 0;
  const maxP = validPrices.length ? Math.max(...validPrices) : 1;

  return createPortal(
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Card details: ${item.name}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal relative w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface-solid)] text-[var(--ink)] overflow-y-auto"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {(item.card?.imageArtCrop || item.card?.imageNormal) && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[280px] overflow-hidden z-0"
            style={{
              WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 22%, black 60%, transparent 100%)',
              maskImage: 'linear-gradient(to bottom, transparent 0%, black 22%, black 60%, transparent 100%)',
            }}
          >
            <img
              src={item.card.imageArtCrop || item.card.imageNormal}
              alt=""
              className="ambient-art-blur absolute left-1/2 -translate-x-1/2 -top-8 w-[440px] h-[340px] object-cover opacity-[0.22] dark:opacity-[0.3]"
            />
          </div>
        )}

        <div className="relative z-10 p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[20px] sm:text-[23px] font-semibold tracking-[-0.025em] leading-tight">
                  {item.name}
                </h2>
                <ManaCost cost={item.card?.manaCost} size="sm" />
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[var(--ink-secondary)] mt-1">
                <span>{item.card?.typeLine || 'Card'}</span>
                {(item.set || item.card?.set) && (
                  <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)]">
                    {item.set || item.card?.set}
                    {(item.collectorNumber || item.card?.collectorNumber)
                      ? ` #${item.collectorNumber || item.card?.collectorNumber}`
                      : ''}
                  </span>
                )}
                <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface-subtle)]">
                  {item.condition}
                </span>
                {item.finish !== 'nonfoil' && (
                  <span className="font-mono-num text-[10px] uppercase px-1.5 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] font-medium">
                    {item.finish === 'etched' ? 'Etched' : 'Foil'}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
              aria-label="Close card preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[200px_minmax(0,1fr)] gap-5 items-start">
            <div className="mx-auto w-[190px] sm:w-full">
              <CardArtwork
                card={item.card}
                foil={item.finish !== 'nonfoil'}
                tilt
                loading="eager"
                className="w-full aspect-[63/88] drop-shadow-[0_18px_32px_rgba(16,18,22,0.34)]"
              />
            </div>

            <div className="space-y-4 min-w-0">
              {/* Seller Asking Box */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--line)]">
                <div>
                  <div className="text-[11px] text-[var(--ink-muted)] font-mono-num uppercase tracking-[0.06em]">
                    Asking Price {item.customPrice !== null ? '(Custom)' : ''}
                  </div>
                  <div className="font-mono-num text-[26px] font-semibold text-[var(--positive)] leading-tight mt-0.5">
                    {formatUSD(item.asking)}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    {item.qty} available · {item.section || item.binder}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {inquiryQty > 0 ? (
                    <div className="inline-flex items-center rounded-full border border-[var(--line-strong)] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSetInquiryQty(item.key, inquiryQty - 1)}
                        className="px-2.5 py-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                        aria-label="Decrease inquiry quantity"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-num text-[12.5px] font-semibold px-2.5">
                        {inquiryQty}
                      </span>
                      <button
                        type="button"
                        disabled={inquiryQty >= item.qty}
                        onClick={() => onSetInquiryQty(item.key, Math.min(item.qty, inquiryQty + 1))}
                        className="px-2.5 py-1.5 hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                        aria-label="Increase inquiry quantity"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSetInquiryQty(item.key, 1)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add to Inquiry
                    </button>
                  )}
                </div>
              </div>

              {item.cardNote && (
                <div className="px-3 py-2 rounded-xl bg-[var(--surface-subtle)] text-[12.5px] text-[var(--ink-secondary)]">
                  <strong className="text-[var(--ink)]">Owner note:</strong> {item.cardNote}
                </div>
              )}

              {/* Top 3 Market Comparison */}
              {showMarkets && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12px] font-semibold">
                    <span>Top 3 Markets</span>
                    <span className="font-mono-num text-[10.5px] font-normal text-[var(--ink-muted)]">
                      Exact print links
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                    {rows.map((r) => {
                      const isLow = r.price > 0 && r.price === minP;
                      const pct = r.price > 0 ? Math.max(18, Math.round((r.price / maxP) * 100)) : 0;
                      return (
                        <a
                          key={r.key}
                          href={r.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-between gap-2.5 py-2.5 px-1.5 -mx-1.5 rounded-lg hover:bg-[var(--surface-subtle)]/70 transition-colors group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <MarketLogo vendor={r.key} size="sm" />
                              {r.exact && (
                                <span
                                  className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--positive)] ring-1 ring-[var(--surface-solid)]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[12.5px] font-medium group-hover:underline">
                                  {r.label}
                                </span>
                                {isLow && (
                                  <span className="font-mono-num text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--positive-soft)] text-[var(--positive)] font-medium">
                                    Lowest
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-[var(--ink-muted)] truncate">{r.sub}</div>
                              {r.price > 0 && (
                                <div className="mt-1 h-[3px] w-full max-w-[140px] rounded-full bg-[var(--line)] overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${pct}%`,
                                      backgroundColor: isLow ? 'var(--positive)' : r.barColor,
                                    }}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0 font-mono-num text-[13px] font-semibold">
                            <span className={isLow ? 'text-[var(--positive)]' : 'text-[var(--ink)]'}>
                              {r.price > 0 ? formatUSD(r.price) : '—'}
                            </span>
                            <ExternalLink className="w-3 h-3 text-[var(--ink-muted)]" />
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              {item.card?.oracleText && (
                <div className="text-[12px] text-[var(--ink-secondary)] whitespace-pre-line leading-relaxed pt-1 border-t border-[var(--line)] max-h-[120px] overflow-y-auto">
                  {item.card.oracleText}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-1">
                <a
                  href={links.scryfall}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors"
                >
                  <MarketLogo vendor="scryfall" size="xs" /> Scryfall
                </a>
                <a
                  href={links.edhrec}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full border border-[var(--line)] text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors"
                >
                  <MarketLogo vendor="edhrec" size="xs" /> EDHREC
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function PublicCatalogView({
  catalog,
  getCard: parentGetCard,
  standalone = false,
  isSignedIn = false,
  darkMode = false,
  onToggleDark,
  onExit,
  onCreateOwnCatalog,
  onNotify,
}) {
  const [localCache, setLocalCache] = useState(() => loadScryfallCache());
  const [hydrating, setHydrating] = useState(false);

  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState(catalog?.groupBy || 'sections');
  const [sortBy, setSortBy] = useState(catalog?.sortBy || 'custom');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [finishFilter, setFinishFilter] = useState('all'); // 'all' | 'nonfoil' | 'foil' | 'etched'
  const [conditionFilter, setConditionFilter] = useState('All');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'table'
  const [activeCard, setActiveCard] = useState(null);
  const [inquiry, setInquiry] = useState({}); // itemKey -> qty
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const [buyerName, setBuyerName] = useState('');
  const [buyerNote, setBuyerNote] = useState('');
  const [copiedInquiry, setCopiedInquiry] = useState(false);

  useEffect(() => {
    setGroupBy(catalog?.groupBy || 'sections');
    setSortBy(catalog?.sortBy || 'custom');
    setSectionFilter('All');
  }, [catalog?.slug, catalog?.title, catalog?.groupBy, catalog?.sortBy]);

  // Hydrate live Scryfall metadata, artwork & daily market snapshots for all items in public view
  useEffect(() => {
    const items = catalog?.items || [];
    if (!items.length) return;
    let cancelled = false;
    setHydrating(true);
    (async () => {
      try {
        const baseNames = items.map((it) => it.n).filter(Boolean);
        let next = await hydrateCardsFromScryfall(baseNames, localCache, { force: false });
        const exactEntries = items
          .filter((it) => it.s && it.cn)
          .map((it) => ({ name: it.n, set: it.s, collectorNumber: it.cn }));
        if (exactEntries.length > 0) {
          next = await hydrateExactPrintsFromScryfall(exactEntries, next, { force: false });
        }
        if (!cancelled) setLocalCache(next);
      } catch {
        // Offline — keep whatever cache exists
      } finally {
        if (!cancelled) setHydrating(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog?.slug, catalog?.items?.length]);

  const resolveCard = (name, setCode, cn) => {
    if (setCode && cn) {
      const vKey = getPrintVariantKey(name, setCode, cn);
      if (localCache[vKey]?.imageNormal) return localCache[vKey];
    }
    const local = localCache[name];
    if (local?.imageNormal) return local;
    if (parentGetCard) {
      const fromParent = parentGetCard(name, setCode && cn ? { set: setCode, collectorNumber: cn } : null);
      if (fromParent?.imageNormal || fromParent?.usd) return fromParent;
    }
    return local || { name, set: setCode || '', collectorNumber: cn || '', usd: 0, manaCost: '', typeLine: 'Card', superType: 'Other', rarity: 'common', colorIdentity: [] };
  };

  const ratePct = catalog?.ratePct ?? 90;
  const showMarkets = catalog?.showMarkets !== false;

  const items = useMemo(() => {
    return (catalog?.items || []).map((it, idx) => {
      const card = resolveCard(it.n, it.s, it.cn);
      const finish = it.fn || (it.f ? 'foil' : 'nonfoil');
      const markets = getTop3Markets(card, finish);
      const autoAsk = +(markets.tcg * (ratePct / 100)).toFixed(2);
      const customPrice = it.cp !== undefined && it.cp !== null && Number.isFinite(Number(it.cp)) ? +Number(it.cp).toFixed(2) : null;
      const asking = customPrice !== null ? customPrice : autoAsk;
      return {
        key: `${it.n}|${it.s}|${it.cn}|${finish}|${it.c}|${idx}`,
        name: it.n,
        qty: it.q || 1,
        finish,
        foil: finish !== 'nonfoil',
        condition: it.c || 'NM',
        binder: it.b || 'Trade Binder',
        set: (it.s || card.set || '').toUpperCase(),
        collectorNumber: String(it.cn || card.collectorNumber || ''),
        section: it.sec || '',
        cardNote: it.note || '',
        customPrice,
        order: Number.isFinite(Number(it.ord)) ? Number(it.ord) : idx,
        card,
        markets,
        asking,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog?.items, localCache, ratePct, parentGetCard]);

  const availableSections = useMemo(() => {
    const ordered = [];
    const seen = new Set();
    for (const s of catalog?.sections || []) {
      if (s && !seen.has(s)) {
        seen.add(s);
        ordered.push(s);
      }
    }
    for (const it of items) {
      const lbl = it.section || (ordered.length ? 'Other Singles' : '');
      if (lbl && !seen.has(lbl)) {
        seen.add(lbl);
        ordered.push(lbl);
      }
    }
    return ordered;
  }, [catalog?.sections, items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (sectionFilter !== 'All') {
        const effSec = it.section || 'Other Singles';
        if (effSec !== sectionFilter) return false;
      }
      if (finishFilter !== 'all' && it.finish !== finishFilter) return false;
      if (conditionFilter !== 'All' && it.condition !== conditionFilter) return false;
      if (q) {
        const hay = `${it.name} ${it.set} ${it.collectorNumber} ${it.section} ${it.binder} ${it.card?.typeLine || ''} ${it.cardNote}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, query, sectionFilter, finishFilter, conditionFilter]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      switch (sortBy) {
        case 'price_desc':
          return b.asking - a.asking || b.markets.tcg - a.markets.tcg;
        case 'price_asc':
          return a.asking - b.asking || a.markets.tcg - b.markets.tcg;
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'rarity_desc':
          return (RARITY_RANK[b.card?.rarity] || 0) - (RARITY_RANK[a.card?.rarity] || 0) || b.markets.tcg - a.markets.tcg;
        case 'mv_asc':
          return (a.card?.cmc ?? 0) - (b.card?.cmc ?? 0) || a.name.localeCompare(b.name);
        case 'custom':
        default:
          return a.order - b.order;
      }
    });
    return copy;
  }, [filtered, sortBy]);

  const groupedSections = useMemo(() => {
    if (groupBy === 'none') {
      return [{ title: '', items: sorted }];
    }
    const map = new Map();
    for (const it of sorted) {
      const k = getGroupKey(it, groupBy);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(it);
    }
    const keys = [...map.keys()];
    if (groupBy === 'sections') {
      const order = catalog?.sections || [];
      keys.sort((a, b) => {
        const ia = order.indexOf(a);
        const ib = order.indexOf(b);
        if (ia >= 0 && ib >= 0) return ia - ib;
        if (ia >= 0) return -1;
        if (ib >= 0) return 1;
        if (a === 'Other Singles') return 1;
        if (b === 'Other Singles') return -1;
        return a.localeCompare(b);
      });
    } else if (groupBy === 'color') {
      keys.sort((a, b) => COLOR_ORDER.indexOf(a) - COLOR_ORDER.indexOf(b));
    } else if (groupBy === 'rarity') {
      keys.sort((a, b) => (RARITY_RANK[b.toLowerCase()] || 0) - (RARITY_RANK[a.toLowerCase()] || 0));
    } else {
      keys.sort((a, b) => a.localeCompare(b));
    }
    return keys.map((k) => ({ title: k, items: map.get(k) }));
  }, [sorted, groupBy, catalog?.sections]);

  const totals = useMemo(() => {
    let copies = 0;
    let tcg = 0;
    let cmUsd = 0;
    let cmEur = 0;
    let cmRealCount = 0;
    let ck = 0;
    let asking = 0;
    for (const it of items) {
      copies += it.qty;
      tcg += it.markets.tcg * it.qty;
      cmUsd += it.markets.cmUsd * it.qty;
      if (it.markets.cmEur) {
        cmEur += it.markets.cmEur * it.qty;
        cmRealCount += it.qty;
      }
      ck += it.markets.ck * it.qty;
      asking += it.asking * it.qty;
    }
    return { copies, tcg, cmUsd, cmEur, cmRealCount, ck, asking };
  }, [items]);

  const setInquiryQty = (key, qty) => {
    setInquiry((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[key];
      else next[key] = qty;
      return next;
    });
  };

  const inquiryEntries = items
    .filter((it) => (inquiry[it.key] || 0) > 0)
    .map((it) => ({ ...it, reqQty: Math.min(it.qty, inquiry[it.key]) }));
  const inquiryCount = inquiryEntries.reduce((s, e) => s + e.reqQty, 0);
  const inquiryAskTotal = inquiryEntries.reduce((s, e) => s + e.asking * e.reqQty, 0);
  const inquiryTcgTotal = inquiryEntries.reduce((s, e) => s + e.markets.tcg * e.reqQty, 0);

  const handleCopyInquiry = () => {
    const lines = [
      `**Inquiry for ${catalog?.title || 'Catalog'}** (${catalog?.handle || '@collector'})`,
      buyerName.trim() ? `From: ${buyerName.trim()}` : '',
      buyerNote.trim() ? `Message: ${buyerNote.trim()}` : '',
      '',
      ...inquiryEntries.map(
        (e) =>
          `${e.reqQty}× ${e.name}${e.set ? ` (${e.set}${e.collectorNumber ? ` #${e.collectorNumber}` : ''})` : ''} · ${e.condition}${e.finish !== 'nonfoil' ? ` ${e.finish.toUpperCase()}` : ''} — ${formatUSD(e.asking)}`
      ),
      '',
      `Total (${inquiryCount} cards): ${formatUSD(inquiryAskTotal)} asking (${formatUSD(inquiryTcgTotal)} TCGplayer Market)`,
    ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedInquiry(true);
    onNotify?.('Copied inquiry message to clipboard!');
    setTimeout(() => setCopiedInquiry(false), 2000);
  };

  const typeMeta = TYPE_LABELS[catalog?.type] || TYPE_LABELS.trade;

  const content = (
    <div className="animate-view space-y-6 pb-20">
      {/* Storefront Header */}
      <header className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-mono-num text-[10.5px] uppercase tracking-[0.08em] font-semibold px-2.5 py-0.5 rounded-full ${typeMeta.tone}`}>
                {typeMeta.label}
              </span>
              {catalog?.source === 'live' && (
                <span className="inline-flex items-center gap-1 font-mono-num text-[10.5px] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)] text-[var(--ink-secondary)]">
                  <Globe className="w-3 h-3 text-[var(--positive)]" />
                  Live Link
                </span>
              )}
              <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                Default pricing: {ratePct}% market
              </span>
              {hydrating && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Updating market values…
                </span>
              )}
            </div>
            <h1 className="text-[28px] sm:text-[34px] font-semibold tracking-[-0.03em] leading-[1.08] text-[var(--ink)]">
              {catalog?.title || 'Public Catalog'}
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[var(--ink-secondary)]">
              <span className="font-mono-num font-medium text-[var(--ink)]">{catalog?.handle || '@collector'}</span>
              {catalog?.contact && (
                <>
                  <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                  <span>{catalog.contact}</span>
                </>
              )}
            </div>
            {catalog?.note && (
              <p className="text-[13.5px] text-[var(--ink-secondary)] leading-relaxed max-w-[68ch]">
                {catalog.note}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setInquiryOpen(true)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium cursor-pointer transition-all ${
                inquiryCount > 0
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Inquiry{inquiryCount > 0 ? ` (${inquiryCount})` : ''}
            </button>
          </div>
        </div>

        {/* Top 3 Markets + Asking Totals */}
        <div className={`grid grid-cols-2 ${showMarkets ? 'lg:grid-cols-5' : 'lg:grid-cols-2'} gap-3 pt-4 border-t border-[var(--line)]`}>
          <div>
            <div className="text-[11px] text-[var(--ink-muted)]">Available</div>
            <div className="font-mono-num text-[20px] font-semibold mt-0.5">{totals.copies} cards</div>
            <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">{items.length} listings</div>
          </div>

          {showMarkets && (
            <>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                  <MarketLogo vendor="tcgplayer" size="xs" />
                  TCGplayer Market
                </div>
                <div className="font-mono-num text-[20px] font-semibold mt-0.5">{formatUSD(totals.tcg)}</div>
                <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">Scryfall USD source</div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                  <MarketLogo vendor="cardmarket" size="xs" />
                  Cardmarket Trend
                </div>
                <div className="font-mono-num text-[20px] font-semibold mt-0.5">{formatUSD(totals.cmUsd)}</div>
                <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  {totals.copies > 0 && totals.cmRealCount === totals.copies
                    ? `€${totals.cmEur.toFixed(2)} trend`
                    : totals.cmRealCount > 0
                    ? `EU trend on ${totals.cmRealCount}/${totals.copies} copies`
                    : 'Est. ×0.91'}
                </div>
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                  <MarketLogo vendor="cardkingdom" size="xs" />
                  Card Kingdom Est.
                </div>
                <div className="font-mono-num text-[20px] font-semibold mt-0.5">{formatUSD(totals.ck)}</div>
                <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">Illustrative ×1.12</div>
              </div>
            </>
          )}

          <div>
            <div className="flex items-center gap-1 text-[11px] text-[var(--positive)] font-medium">
              <Tag className="w-3 h-3" />
              Catalog Asking Total
            </div>
            <div className="font-mono-num text-[20px] font-semibold text-[var(--positive)] mt-0.5">
              {formatUSD(totals.asking)}
            </div>
            <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
              {ratePct}% base + overrides
            </div>
          </div>
        </div>
      </header>

      {/* Organization, Sorting, Filter & View Controls */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search card, set, section, or note…"
              className="w-full pl-9 pr-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value)}
              className="px-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
              aria-label="Organize cards by"
            >
              <option value="sections">Group: Owner&rsquo;s Sections</option>
              <option value="none">Group: Flat List</option>
              <option value="binder">Group: Binder</option>
              <option value="type">Group: Card Type</option>
              <option value="color">Group: Color Identity</option>
              <option value="rarity">Group: Rarity</option>
            </select>

            <div className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12px]">
              <ArrowUpDown className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="bg-transparent focus:outline-none cursor-pointer"
                aria-label="Sort cards by"
              >
                <option value="custom">Owner&rsquo;s Order</option>
                <option value="price_desc">Price: High → Low</option>
                <option value="price_asc">Price: Low → High</option>
                <option value="name_asc">Name: A → Z</option>
                <option value="rarity_desc">Rarity</option>
                <option value="mv_asc">Mana Value</option>
              </select>
            </div>

            <select
              value={finishFilter}
              onChange={(e) => setFinishFilter(e.target.value)}
              className="px-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] cursor-pointer"
              aria-label="Filter by finish"
            >
              <option value="all">All Finishes</option>
              <option value="nonfoil">Non-Foil</option>
              <option value="foil">Foil</option>
              <option value="etched">Etched</option>
            </select>

            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="px-3 py-2 rounded-full bg-[var(--surface)] border border-[var(--line-strong)] text-[12px] font-mono-num cursor-pointer"
              aria-label="Filter by condition"
            >
              <option value="All">Any Cond.</option>
              <option value="NM">NM</option>
              <option value="LP">LP</option>
              <option value="MP">MP</option>
              <option value="HP">HP</option>
            </select>

            <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                  viewMode === 'grid' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
                }`}
                aria-label="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-full cursor-pointer transition-colors ${
                  viewMode === 'table' ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs' : 'text-[var(--ink-muted)]'
                }`}
                aria-label="Market comparison table"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Section Filter Pills */}
        {availableSections.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {['All', ...availableSections].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                className={`px-3 py-1 rounded-full border text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  sectionFilter === sec
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                    : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Grouped Card Sections */}
      {sorted.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface)]/50 text-[13.5px] text-[var(--ink-muted)]">
          No cards match your current search or filters.
        </div>
      ) : (
        <div key={`${viewMode}-${groupBy}`} className="animate-view space-y-7">
          {groupedSections.map((group) => {
            const secCopies = group.items.reduce((s, x) => s + x.qty, 0);
            const secAsk = group.items.reduce((s, x) => s + x.asking * x.qty, 0);
            return (
              <section key={group.title || 'all'} className="space-y-3">
                {group.title && (
                  <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line)] pb-2">
                    <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                      {group.title}
                    </h2>
                    <span className="font-mono-num text-[12px] text-[var(--ink-muted)]">
                      {secCopies} {secCopies === 1 ? 'card' : 'cards'} ·{' '}
                      <strong className="text-[var(--positive)]">{formatUSD(secAsk)}</strong>
                    </span>
                  </div>
                )}

                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-3.5 sm:gap-x-4 gap-y-6">
                    {group.items.map((item) => {
                      const inQty = inquiry[item.key] || 0;
                      return (
                        <div key={item.key} className="group flex flex-col">
                          <div
                            onClick={() => setActiveCard(item)}
                            className="relative aspect-[63/88] bg-transparent cursor-pointer transition-transform duration-300 ease-out group-hover:-translate-y-1"
                            style={{ borderRadius: '4.8% / 3.45%' }}
                          >
                            <CardArtwork
                              card={item.card}
                              foil={item.foil}
                              tilt
                              className="w-full h-full drop-shadow-[0_14px_24px_rgba(16,18,22,0.22)]"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInquiryQty(item.key, inQty > 0 ? 0 : 1);
                              }}
                              className={`absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-semibold backdrop-blur-sm cursor-pointer transition-all ${
                                inQty > 0
                                  ? 'bg-[var(--positive)] text-white'
                                  : 'bg-black/78 text-white opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                              }`}
                            >
                              {inQty > 0 ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                              {inQty > 0 ? `Added (${inQty})` : 'Inquire'}
                            </button>
                          </div>

                          <div className="mt-2 px-0.5 space-y-1">
                            <div className="flex items-center justify-between gap-1 text-[12.5px] font-medium">
                              <button
                                type="button"
                                onClick={() => setActiveCard(item)}
                                className="truncate text-left hover:underline cursor-pointer"
                              >
                                {item.name}
                              </button>
                              <span className="font-mono-num text-[12.5px] font-semibold text-[var(--positive)] shrink-0">
                                {formatUSD(item.asking)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1 font-mono-num text-[10px] text-[var(--ink-muted)]">
                              <span className="font-semibold text-[var(--ink)]">{item.qty}×</span>
                              {item.set && <span>{item.set}{item.collectorNumber ? ` #${item.collectorNumber}` : ''}</span>}
                              <span>· {item.condition}</span>
                              {item.finish !== 'nonfoil' && (
                                <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] text-[8.5px] uppercase font-medium">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  {item.finish === 'etched' ? 'Etched' : 'Foil'}
                                </span>
                              )}
                            </div>

                            {/* Compact Top 3 Market Strip */}
                            {showMarkets && (
                              <div className="grid grid-cols-3 gap-1 pt-0.5 font-mono-num text-[9.5px]">
                                <div className="flex items-center gap-1 px-1 py-0.5 rounded bg-[var(--surface-subtle)]/80" title="TCGplayer Market (Scryfall USD)">
                                  <MarketLogo vendor="tcgplayer" size="xs" />
                                  <span className="truncate">{item.markets.tcg > 0 ? formatUSD(item.markets.tcg) : '—'}</span>
                                </div>
                                <div className="flex items-center gap-1 px-1 py-0.5 rounded bg-[var(--surface-subtle)]/80" title={item.markets.hasRealEur ? `Cardmarket EU Trend (€${item.markets.cmEur.toFixed(2)})` : 'Cardmarket est.'}>
                                  <MarketLogo vendor="cardmarket" size="xs" />
                                  <span className="truncate">{item.markets.cmUsd > 0 ? formatUSD(item.markets.cmUsd) : '—'}</span>
                                </div>
                                <div className="flex items-center gap-1 px-1 py-0.5 rounded bg-[var(--surface-subtle)]/80" title="Card Kingdom retail est. (×1.12)">
                                  <MarketLogo vendor="cardkingdom" size="xs" />
                                  <span className="truncate">{item.markets.ck > 0 ? formatUSD(item.markets.ck) : '—'}</span>
                                </div>
                              </div>
                            )}

                            {item.cardNote && (
                              <div className="text-[10.5px] text-[var(--ink-muted)] truncate" title={item.cardNote}>
                                {item.cardNote}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[var(--line)] font-mono-num text-[10px] uppercase tracking-[0.07em] text-[var(--ink-muted)]">
                          <th className="py-2.5 pl-3.5 pr-2 font-medium">Card</th>
                          <th className="py-2.5 px-2 font-medium text-center">Qty</th>
                          <th className="py-2.5 px-2 font-medium text-center hidden sm:table-cell">Cond.</th>
                          {showMarkets && (
                            <>
                              <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">
                                <span className="inline-flex items-center gap-1">
                                  <MarketLogo vendor="tcgplayer" size="xs" /> TCG
                                </span>
                              </th>
                              <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap hidden md:table-cell">
                                <span className="inline-flex items-center gap-1">
                                  <MarketLogo vendor="cardmarket" size="xs" /> CM
                                </span>
                              </th>
                              <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap hidden md:table-cell">
                                <span className="inline-flex items-center gap-1">
                                  <MarketLogo vendor="cardkingdom" size="xs" /> CK Est.
                                </span>
                              </th>
                            </>
                          )}
                          <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">Ask</th>
                          <th className="py-2.5 pl-2 pr-3.5 font-medium text-right">
                            <span className="sr-only">Inquire</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)] text-[12.5px]">
                        {group.items.map((item) => {
                          const links = getExternalLinks(item.card);
                          const inQty = inquiry[item.key] || 0;
                          return (
                            <tr
                              key={item.key}
                              onClick={() => setActiveCard(item)}
                              className="cursor-pointer hover:bg-[var(--surface-subtle)]/55 transition-colors"
                            >
                              <td className="py-2.5 pl-3.5 pr-2">
                                <div className="flex items-center gap-2.5">
                                  <CardArtwork
                                    card={item.card}
                                    variant="thumb"
                                    foil={item.foil}
                                    className="w-7 h-10 rounded-[3px] border border-[var(--line)] shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-[var(--ink)] truncate max-w-[190px] sm:max-w-[240px]">
                                      {item.name}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[10px] text-[var(--ink-muted)] mt-0.5">
                                      <ManaCost cost={item.card?.manaCost} size="xs" />
                                      {item.set && <span>{item.set}{item.collectorNumber ? ` #${item.collectorNumber}` : ''}</span>}
                                      {item.finish !== 'nonfoil' && (
                                        <span className="px-1 py-0.5 rounded bg-[var(--warning-soft)] text-[var(--warning)] text-[8.5px] uppercase font-medium">
                                          {item.finish === 'etched' ? 'Etched' : 'Foil'}
                                        </span>
                                      )}
                                      {item.cardNote && <span className="truncate max-w-[140px]">· {item.cardNote}</span>}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-center font-mono-num font-medium">×{item.qty}</td>
                              <td className="py-2.5 px-2 text-center font-mono-num text-[var(--ink-secondary)] hidden sm:table-cell">
                                {item.condition}
                              </td>
                              {showMarkets && (
                                <>
                                  <td className="py-2.5 px-2 text-right font-mono-num whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                                    <a href={links.tcgplayer} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                      {item.markets.tcg > 0 ? formatUSD(item.markets.tcg) : '—'}
                                    </a>
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono-num whitespace-nowrap hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                                    <a href={links.cardmarket} target="_blank" rel="noopener noreferrer" className="hover:underline" title={item.markets.hasRealEur ? `Real EU Trend: €${item.markets.cmEur.toFixed(2)}` : 'Illustrative est.'}>
                                      {item.markets.cmUsd > 0 ? formatUSD(item.markets.cmUsd) : '—'}
                                    </a>
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono-num whitespace-nowrap hidden md:table-cell" onClick={(e) => e.stopPropagation()}>
                                    <a href={links.cardkingdom} target="_blank" rel="noopener noreferrer" className="hover:underline">
                                      {item.markets.ck > 0 ? formatUSD(item.markets.ck) : '—'}
                                    </a>
                                  </td>
                                </>
                              )}
                              <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-[var(--positive)] whitespace-nowrap">
                                {formatUSD(item.asking)}
                              </td>
                              <td className="py-2.5 pl-2 pr-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => setInquiryQty(item.key, inQty > 0 ? 0 : 1)}
                                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                                    inQty > 0
                                      ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                                      : 'border border-[var(--line-strong)] hover:bg-[var(--surface-subtle)]'
                                  }`}
                                >
                                  {inQty > 0 ? `✓ ${inQty}` : '+ Add'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Honest Market Source Disclosure */}
      <footer className="flex items-start gap-2.5 px-4 py-3 rounded-xl border border-[var(--line)] bg-[var(--surface)]/60 text-[11.5px] text-[var(--ink-muted)] leading-relaxed">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          <strong>Market values:</strong> TCGplayer USD Market and Cardmarket EU Trend come from live daily Scryfall snapshots for exact prints &amp; finishes; Card Kingdom values are illustrative retail estimates (×1.12) anchored to the Scryfall snapshot. Click any card or price for direct exact-print vendor listings.
        </span>
      </footer>

      {/* Card Detail Quick-View Modal (works logged-out) */}
      <PublicCardQuickView
        item={activeCard}
        showMarkets={showMarkets}
        inquiryQty={activeCard ? inquiry[activeCard.key] || 0 : 0}
        onSetInquiryQty={setInquiryQty}
        onClose={() => setActiveCard(null)}
      />

      {/* Inquiry / Offer Cart Drawer */}
      {inquiryOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[135] flex justify-end bg-black/45 backdrop-blur-[2px]"
            onClick={() => setInquiryOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Trade or purchase inquiry list"
          >
            <aside
              onClick={(e) => e.stopPropagation()}
              className="animate-drawer w-full sm:max-w-md h-[100dvh] bg-[var(--surface-solid)] border-l border-[var(--line)] flex flex-col"
              style={{ boxShadow: 'var(--shadow-float)' }}
            >
              <div className="px-5 py-4 border-b border-[var(--line)] flex items-center justify-between">
                <div>
                  <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
                    Your Inquiry ({inquiryCount})
                  </h2>
                  <p className="text-[11.5px] text-[var(--ink-muted)]">
                    Copy a formatted message to send {catalog?.handle || 'the seller'}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setInquiryOpen(false)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
                  aria-label="Close inquiry drawer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {inquiryEntries.length === 0 ? (
                  <div className="py-16 text-center text-[13px] text-[var(--ink-muted)] space-y-2">
                    <ShoppingBag className="w-7 h-7 mx-auto opacity-45" />
                    <div>Tap <strong>+ Inquire</strong> on any card to build a trade or buy offer.</div>
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                    {inquiryEntries.map((e) => (
                      <div key={e.key} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium truncate">{e.name}</div>
                          <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                            {e.set} · {e.condition}{e.finish !== 'nonfoil' ? ` · ${e.finish}` : ''} · {formatUSD(e.asking)} ea
                          </div>
                        </div>
                        <div className="inline-flex items-center rounded-full border border-[var(--line-strong)] shrink-0">
                          <button
                            type="button"
                            onClick={() => setInquiryQty(e.key, e.reqQty - 1)}
                            className="p-1.5 hover:bg-[var(--surface-subtle)] cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-num text-[12px] px-2 font-medium">{e.reqQty}</span>
                          <button
                            type="button"
                            disabled={e.reqQty >= e.qty}
                            onClick={() => setInquiryQty(e.key, Math.min(e.qty, e.reqQty + 1))}
                            className="p-1.5 hover:bg-[var(--surface-subtle)] disabled:opacity-35 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {inquiryEntries.length > 0 && (
                  <div className="space-y-3">
                    <input
                      value={buyerName}
                      onChange={(e) => setBuyerName(e.target.value)}
                      placeholder="Your name or @handle (optional)"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
                    />
                    <textarea
                      rows={3}
                      value={buyerNote}
                      onChange={(e) => setBuyerNote(e.target.value)}
                      placeholder="Message or trade offer note (optional)"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] resize-none"
                    />
                  </div>
                )}
              </div>

              <div className="safe-bottom p-5 border-t border-[var(--line)] space-y-3">
                <div className="flex justify-between text-[12.5px] text-[var(--ink-secondary)]">
                  <span>TCGplayer Market total</span>
                  <span className="font-mono-num">{formatUSD(inquiryTcgTotal)}</span>
                </div>
                <div className="flex justify-between text-[15px] font-semibold">
                  <span>Asking Total</span>
                  <span className="font-mono-num text-[var(--positive)]">{formatUSD(inquiryAskTotal)}</span>
                </div>
                <button
                  type="button"
                  disabled={inquiryEntries.length === 0}
                  onClick={handleCopyInquiry}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {copiedInquiry ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {copiedInquiry ? 'Copied Inquiry!' : 'Copy Inquiry Message'}
                </button>
              </div>
            </aside>
          </div>,
          document.body
        )}
    </div>
  );

  if (!standalone) return content;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip flex flex-col">
      <nav className="sticky top-0 z-30 safe-top flex items-center justify-between px-4 sm:px-6 lg:px-10 py-3 border-b border-[var(--line)] bg-[var(--surface)]/92 backdrop-blur-md">
        <div className="flex items-center gap-2.5 min-w-0">
          <svg viewBox="0 0 28 28" className="w-5 h-5 text-[var(--ink)] shrink-0" fill="none" aria-hidden="true">
            <path d="M14 2.5L25.5 14L14 25.5L2.5 14L14 2.5Z" stroke="currentColor" strokeWidth="1.75" />
            <path d="M14 8.2L19.8 14L14 19.8L8.2 14L14 8.2Z" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="14" cy="14" r="2" fill="currentColor" />
          </svg>
          <span className="text-[15.5px] font-semibold tracking-[-0.025em] truncate">
            Vellum
          </span>
          <span className="hidden sm:inline font-mono-num text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)] px-2 py-0.5 rounded-full bg-[var(--surface-subtle)]">
            Public Catalog
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onToggleDark && (
            <button
              type="button"
              onClick={onToggleDark}
              className="w-9 h-9 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer"
              aria-label="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={isSignedIn ? onExit : onCreateOwnCatalog}
            className="px-4 py-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            {isSignedIn ? 'Open My Vault' : 'Create Free Catalog'}
          </button>
        </div>
      </nav>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8">
        {content}
      </main>
    </div>
  );
}
