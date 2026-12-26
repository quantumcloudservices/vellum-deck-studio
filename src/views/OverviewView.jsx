import React, { useMemo, useState } from 'react';
import {
  Plus,
  ArrowUpRight,
  Play,
  Sparkles,
  TrendingUp,
  Layers,
  ShoppingBag,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ColorIdentityPips, ManaPip } from '../components/ManaSymbols.jsx';
import { PriceBreakdownPopover } from '../components/PriceBreakdownPopover.jsx';
import { formatUSD } from '../services/scryfall.js';
import { PORTFOLIO_HISTORY, TRACKED_SETS } from '../data/seedData.js';

function PortfolioChart({ currentValue, activeAccountId = 'acct-primary' }) {
  const [range, setRange] = useState('3M');
  const [hoverIdx, setHoverIdx] = useState(null);
  const historyKey = activeAccountId === 'acct-primary' ? 'sigil_value_history_v1' : `sigil_value_history_${activeAccountId}`;

  const [savedHistory, setSavedHistory] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(historyKey) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  React.useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(historyKey) || '[]');
      setSavedHistory(Array.isArray(parsed) ? parsed : []);
    } catch {
      setSavedHistory([]);
    }
  }, [historyKey]);

  React.useEffect(() => {
    if (!(currentValue > 0)) return;
    const todayKey = new Date().toISOString().slice(0, 10);
    setSavedHistory((prev) => {
      const last = prev[prev.length - 1];
      let next = prev;
      if (!last || last.date !== todayKey) {
        next = [...prev, { date: todayKey, label: todayKey.slice(5), value: +currentValue.toFixed(2) }].slice(-90);
      } else if (Math.abs(last.value - currentValue) > 0.01) {
        next = [...prev.slice(0, -1), { ...last, value: +currentValue.toFixed(2) }];
      } else {
        return prev;
      }
      try {
        localStorage.setItem(historyKey, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, [currentValue, historyKey]);

  const series = useMemo(() => {
    if (savedHistory.length >= 4 && range === '1M') {
      return savedHistory.slice(-30);
    }
    const base = PORTFOLIO_HISTORY[range] || PORTFOLIO_HISTORY['3M'];
    const lastBase = base[base.length - 1].value || 1;
    const scale = currentValue > 0 ? currentValue / lastBase : 0;
    return base.map((p, i) => ({
      ...p,
      value: i === base.length - 1 ? currentValue : Math.round(p.value * scale * 100) / 100,
    }));
  }, [range, currentValue, savedHistory]);

  const width = 680;
  const height = 210;
  const padL = 12;
  const padR = 12;
  const padT = 18;
  const padB = 30;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const values = series.map((d) => d.value);
  const minVal = Math.min(...values) * 0.96;
  const maxVal = Math.max(...values) * 1.03;
  const span = Math.max(maxVal - minVal, 1);

  const pts = series.map((d, i) => ({
    x: padL + (i / Math.max(series.length - 1, 1)) * innerW,
    y: padT + innerH - ((d.value - minVal) / span) * innerH,
    ...d,
  }));

  const linePath = pts
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = pts[i - 1];
      const cx = (prev.x + p.x) / 2;
      return `C ${cx} ${prev.y}, ${cx} ${p.y}, ${p.x} ${p.y}`;
    })
    .join(' ');

  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${padT + innerH} L ${pts[0].x} ${padT + innerH} Z`;

  const startVal = series[0].value;
  const diff = currentValue - startVal;
  const pct = startVal > 0 ? (diff / startVal) * 100 : 0;
  const activePt = hoverIdx !== null ? pts[hoverIdx] : pts[pts.length - 1];

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div>
          <div className="flex items-baseline gap-3">
            <span
              key={`${range}-${hoverIdx ?? 'end'}`}
              className="font-mono-num text-[28px] sm:text-[32px] font-medium tracking-[-0.03em] leading-none text-[var(--ink)] animate-price-pop"
            >
              {formatUSD(activePt.value)}
            </span>
            <span
              className={`inline-flex items-center gap-1 font-mono-num text-[12px] px-2 py-0.5 rounded-full ${
                diff >= 0
                  ? 'bg-[var(--positive-soft)] text-[var(--positive)]'
                  : 'bg-[var(--danger-soft)] text-[var(--danger)]'
              }`}
            >
              <TrendingUp className="w-3 h-3" />
              {diff >= 0 ? '+' : ''}
              {pct.toFixed(1)}% ({range})
            </span>
          </div>
          <div className="text-[12px] text-[var(--ink-muted)] mt-1.5">
            {hoverIdx !== null ? `Snapshot · ${activePt.label}` : 'Estimated market value · illustrative historical trend'}
          </div>
        </div>

        <div className="inline-flex items-center rounded-full border border-[var(--line)] bg-[var(--surface-subtle)] p-0.5">
          {['1M', '3M', '6M', '1Y'].map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`px-3 py-1 rounded-full font-mono-num text-[11px] font-medium transition-colors cursor-pointer ${
                range === r
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex-1 min-h-[190px]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full overflow-visible"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id="sigilArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.12" />
              <stop offset="100%" stopColor="var(--ink)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal guides */}
          {[0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + innerH * t;
            return (
              <line
                key={t}
                x1={padL}
                x2={width - padR}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeWidth="1"
                strokeDasharray={t === 1 ? 'none' : '3 4'}
              />
            );
          })}

          <path key={`area-${range}`} d={areaPath} fill="url(#sigilArea)" className="animate-backdrop-in" />
          <path
            key={`line-${range}`}
            d={linePath}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="1.9"
            strokeLinecap="round"
            className="animate-backdrop-in"
          />

          {/* Active crosshair */}
          <line
            x1={activePt.x}
            x2={activePt.x}
            y1={padT}
            y2={padT + innerH}
            stroke="var(--line-strong)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
          <circle
            cx={activePt.x}
            cy={activePt.y}
            r="4.5"
            fill="var(--surface)"
            stroke="var(--ink)"
            strokeWidth="2"
          />

          {/* X-axis labels */}
          {pts.map((p, i) => {
            const step = pts.length > 8 ? 2 : 1;
            if (i % step !== 0 && i !== pts.length - 1) return null;
            return (
              <text
                key={p.label}
                x={p.x}
                y={height - 6}
                textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}
                className="font-mono-num"
                fill="var(--ink-muted)"
                fontSize="10.5"
              >
                {p.label}
              </text>
            );
          })}

          {/* Invisible hover columns */}
          {pts.map((p, i) => {
            const colW = innerW / pts.length;
            return (
              <rect
                key={`hit-${i}`}
                x={p.x - colW / 2}
                y={0}
                width={colW}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
                className="cursor-crosshair"
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function OverviewView({
  activeAccountId = 'acct-primary',
  collection,
  decks,
  getCard,
  ownedMap,
  totalMissingCount,
  onNavigate,
  onOpenDeck,
  onPlaytestDeck,
  onInspectCard,
  onOpenAddCard,
  onOpenCreateDeck,
}) {
  const stats = useMemo(() => {
    let totalValue = 0;
    let totalCopies = 0;
    let foilCopies = 0;
    let etchedCopies = 0;
    let eurTotal = 0;
    let eurUsdEquiv = 0;
    let eurPricedCount = 0;
    let unpricedCount = 0;
    const colorCounts = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 };

    for (const entry of collection) {
      const card = getCard(entry.name, entry);
      const isFoil = Boolean(entry.foil || entry.finish === 'foil' || entry.finish === 'etched');
      const unit = isFoil
        ? card.usdFoil ?? (card.usd || 0) * 1.65
        : card.usd || 0;
      totalValue += unit * entry.qty;
      totalCopies += entry.qty;
      if (entry.finish === 'etched') etchedCopies += entry.qty;
      else if (isFoil) foilCopies += entry.qty;
      if (!(unit > 0)) unpricedCount += entry.qty;

      const cardEur = isFoil ? (card.eurFoil ?? card.eur ?? 0) : (card.eur ?? 0);
      if (cardEur > 0) {
        eurTotal += cardEur * entry.qty;
        eurUsdEquiv += cardEur * 1.09 * entry.qty;
        eurPricedCount += entry.qty;
      } else {
        eurUsdEquiv += unit * 0.91 * entry.qty;
      }

      const id = card.colorIdentity || [];
      if (id.length === 0) colorCounts.C += entry.qty;
      else id.forEach((c) => { if (colorCounts[c] !== undefined) colorCounts[c] += entry.qty; });
    }

    const totalColorPips = Object.values(colorCounts).reduce((a, b) => a + b, 0) || 1;
    const ckEst = +(totalValue * 1.12).toFixed(2);
    const buylistEst = +(totalValue * 0.58).toFixed(2);
    const cmUsd = +(eurUsdEquiv > 0 ? eurUsdEquiv : totalValue * 0.91).toFixed(2);
    const tcgEst = +(totalValue * 0.96).toFixed(2);
    const priceBreakdown = {
      tcgMarket: +totalValue.toFixed(2),
      eurTotal: +eurTotal.toFixed(2),
      eurUsdEquiv: cmUsd,
      eurPricedCount,
      ckEst,
      buylistEst,
      lowEst: Math.min(tcgEst, cmUsd, totalValue),
      midEst: +totalValue.toFixed(2),
      highEst: Math.max(ckEst, totalValue, cmUsd),
      foilCount: foilCopies,
      etchedCount: etchedCopies,
      unpricedCount,
      pricedTotal: totalCopies,
    };

    return {
      totalValue,
      priceBreakdown,
      totalCopies,
      uniquePrints: new Set(collection.map((e) => e.name)).size,
      foilCopies: foilCopies + etchedCopies,
      colorCounts,
      totalColorPips,
    };
  }, [collection, getCard]);

  const crownJewels = useMemo(() => {
    return [...collection]
      .map((entry) => {
        const card = getCard(entry.name, entry);
        const isFoil = Boolean(entry.foil || entry.finish === 'foil' || entry.finish === 'etched');
        const unit = isFoil
          ? card.usdFoil ?? (card.usd || 0) * 1.65
          : card.usd || 0;
        return { entry, card, unit };
      })
      .sort((a, b) => b.unit - a.unit)
      .slice(0, 5);
  }, [collection, getCard]);

  const deckSummaries = useMemo(() => {
    return decks.map((deck) => {
      let required = 0;
      let owned = 0;
      let value = 0;
      let missingCost = 0;

      for (const c of deck.cards) {
        if (c.board === 'sideboard') continue;
        const card = getCard(c.name, c);
        const have = Math.min(ownedMap[c.name] || 0, c.qty);
        const miss = Math.max(0, c.qty - (ownedMap[c.name] || 0));
        required += c.qty;
        owned += have;
        value += (card.usd || 0) * c.qty;
        missingCost += (card.usd || 0) * miss;
      }

      return {
        deck,
        required,
        owned,
        pct: required > 0 ? Math.round((owned / required) * 100) : 0,
        value,
        missingCost,
      };
    });
  }, [decks, getCard, ownedMap]);

  const ownedBySet = useMemo(() => {
    const map = {};
    for (const entry of collection) {
      const card = getCard(entry.name);
      const code = String(card?.set || '').toUpperCase();
      if (!code) continue;
      if (!map[code]) map[code] = new Set();
      map[code].add(entry.name);
    }
    const counts = {};
    for (const [k, set] of Object.entries(map)) counts[k] = set.size;
    return counts;
  }, [collection, getCard]);

  const recentEntries = useMemo(() => {
    return [...collection]
      .sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || ''))
      .slice(0, 5);
  }, [collection]);

  return (
    <div className="animate-view space-y-7 sm:space-y-10 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4 border-b border-[var(--line)] pb-5 sm:pb-6">
        <div>
          <h1 className="text-[26px] sm:text-[32px] md:text-[38px] font-semibold tracking-[-0.03em] leading-[1.08] text-[var(--ink)]">
            Vault Overview
          </h1>
          <p className="text-[13.5px] sm:text-[14px] text-[var(--ink-secondary)] mt-1.5 max-w-[60ch]">
            Your binders, active decks, and missing singles in one quiet index.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenAddCard}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[13px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Card
          </button>
          <button
            onClick={onOpenCreateDeck}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[13px] font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Layers className="w-4 h-4" />
            New Deck
          </button>
        </div>
      </div>

      {/* Hairline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[var(--line)] pb-6 sm:pb-7 gap-x-4 gap-y-5 sm:gap-y-6">
        <div className="pr-2 sm:pr-6 lg:border-r border-[var(--line)]">
          <div className="text-[12px] text-[var(--ink-muted)]">Vault Valuation</div>
          <div className="mt-1">
            <PriceBreakdownPopover
              totalValue={stats.totalValue}
              breakdown={stats.priceBreakdown}
              title="Vault Price Breakdown"
              className="text-[22px] sm:text-[26px] font-medium tracking-[-0.025em]"
              iconClassName="w-4 h-4"
            />
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[var(--positive)] mt-1 font-mono-num">
            {stats.uniquePrints} unique prints
          </div>
        </div>
        <div className="pl-2 sm:pl-0 lg:px-6 lg:border-r border-[var(--line)]">
          <div className="text-[12px] text-[var(--ink-muted)]">Cards Cataloged</div>
          <div className="font-mono-num text-[22px] sm:text-[26px] font-medium tracking-[-0.025em] mt-1 text-[var(--ink)]">
            {stats.totalCopies}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[var(--ink-secondary)] mt-1 font-mono-num">
            {stats.foilCopies} foil copies
          </div>
        </div>
        <div className="pr-2 sm:pr-6 lg:px-6 lg:border-r border-[var(--line)]">
          <div className="text-[12px] text-[var(--ink-muted)]">Active Decks</div>
          <div className="font-mono-num text-[22px] sm:text-[26px] font-medium tracking-[-0.025em] mt-1 text-[var(--ink)]">
            {decks.length}
          </div>
          <div className="text-[11.5px] sm:text-[12px] text-[var(--ink-secondary)] mt-1">
            {[...new Set(decks.map((d) => d.format))].join(' · ') || 'Create your first deck'}
          </div>
        </div>
        <div className="pl-2 sm:pl-0 lg:pl-6 flex flex-col justify-between">
          <div>
            <div className="text-[12px] text-[var(--ink-muted)]">Missing for Decks</div>
            <div className="font-mono-num text-[22px] sm:text-[26px] font-medium tracking-[-0.025em] mt-1 text-[var(--ink)]">
              {totalMissingCount}
            </div>
          </div>
          <button
            onClick={() => onNavigate('buylist')}
            className="text-[12px] font-medium text-[var(--ink)] inline-flex items-center gap-1 hover:underline w-fit mt-1 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Open Buy List
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Analytics Split: Value Chart + Color Balance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 border-b border-[var(--line)] pb-10">
        <div className="lg:col-span-8">
          <PortfolioChart currentValue={stats.totalValue} activeAccountId={activeAccountId} />
        </div>
        <div className="lg:col-span-4 lg:border-l border-[var(--line)] lg:pl-8 space-y-6">
          <div>
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="text-[14px] font-semibold tracking-[-0.015em]">Color Distribution</h2>
              <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">by identity</span>
            </div>
            <div className="space-y-2.5">
              {[
                { key: 'W', label: 'White', color: 'var(--mana-w)' },
                { key: 'U', label: 'Blue', color: 'var(--mana-u)' },
                { key: 'B', label: 'Black', color: 'var(--mana-b)' },
                { key: 'R', label: 'Red', color: 'var(--mana-r)' },
                { key: 'G', label: 'Green', color: 'var(--mana-g)' },
                { key: 'C', label: 'Colorless', color: 'var(--mana-c)' },
              ].map((row) => {
                const count = stats.colorCounts[row.key];
                const pct = Math.round((count / stats.totalColorPips) * 100);
                return (
                  <div key={row.key} className="flex items-center gap-3">
                    <ManaPip symbol={row.key} size="xs" />
                    <span className="text-[12.5px] w-16 text-[var(--ink-secondary)]">{row.label}</span>
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: row.color }}
                      />
                    </div>
                    <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)] w-9 text-right">
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="border-t border-[var(--line)] pt-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[14px] font-semibold tracking-[-0.015em]">Set Completion</h2>
              <button
                onClick={() => onNavigate('collection')}
                className="text-[11.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] cursor-pointer"
              >
                View all
              </button>
            </div>
            <div className="space-y-2.5">
              {TRACKED_SETS.slice(0, 4).map((s) => {
                const ownedCount = ownedBySet[s.code.toUpperCase()] || 0;
                const pct = Math.min(100, Math.round((ownedCount / s.total) * 100));
                return (
                  <div key={s.code} className="space-y-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--ink)] truncate pr-2">
                        <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)] mr-1.5">
                          {s.code}
                        </span>
                        {s.name}
                      </span>
                      <span className="font-mono-num text-[11px] text-[var(--ink-muted)] shrink-0">
                        {ownedCount}/{s.total}
                      </span>
                    </div>
                    <div className="h-1 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--ink)] transition-[width] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Active Decks Showcase */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-[20px] font-semibold tracking-[-0.025em]">Active Decks</h2>
          <button
            onClick={() => onNavigate('decks')}
            className="text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] inline-flex items-center gap-1 cursor-pointer"
          >
            All Decks
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {deckSummaries.map(({ deck, required, owned, pct, value, missingCost }) => {
            const cover = getCard(deck.coverCard || deck.commander || deck.cards[0]?.name);
            return (
              <div
                key={deck.id}
                className="group flex flex-col border border-[var(--line)] bg-[var(--surface)] rounded-[14px] overflow-hidden plate-ticks transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-[var(--line-strong)] hover:shadow-[var(--shadow-card)]"
              >
                <div
                  className="relative aspect-[16/9] cursor-pointer overflow-hidden"
                  onClick={() => onOpenDeck(deck.id)}
                >
                  <CardArtwork
                    card={cover}
                    variant="art_crop"
                    className="w-full h-full transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <span className="font-mono-num text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded-full bg-black/55 text-white backdrop-blur-sm">
                      {deck.format}
                    </span>
                  </div>
                  <div className="absolute top-3 right-3">
                    <ColorIdentityPips colors={deck.colors} size="xs" />
                  </div>
                  <div className="absolute bottom-3 left-3.5 right-3.5 text-white">
                    <div className="text-[18px] font-semibold tracking-[-0.02em] leading-tight">
                      {deck.name}
                    </div>
                    <div className="text-[12px] text-white/75 mt-0.5 truncate">
                      {deck.subtitle}
                    </div>
                  </div>
                </div>

                <div className="p-4 flex flex-col gap-3 flex-1">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[var(--ink-secondary)]">
                        {owned}/{required} owned
                      </span>
                      <span className="font-mono-num text-[11.5px] font-medium text-[var(--ink)]">
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct === 100 ? 'var(--positive)' : 'var(--ink)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--line)] text-[12px] mt-auto">
                    <div>
                      <span className="font-mono-num font-medium text-[var(--ink)]">
                        {formatUSD(value)}
                      </span>
                      {missingCost > 0 ? (
                        <span className="text-[var(--warning)] font-mono-num ml-2 text-[11px]">
                          +{formatUSD(missingCost)} left
                        </span>
                      ) : (
                        <span className="text-[var(--positive)] ml-2 text-[11px]">Complete</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onPlaytestDeck(deck.id)}
                        className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)] transition-colors cursor-pointer"
                        title="Playtest hand"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onOpenDeck(deck.id)}
                        className="px-2.5 py-1 rounded-full border border-[var(--line-strong)] text-[11.5px] font-medium text-[var(--ink)] hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Vault Highlights + Recent Additions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
        <section className="lg:col-span-8 space-y-4">
          <div className="flex items-end justify-between">
            <h2 className="text-[20px] font-semibold tracking-[-0.025em]">Highest Value Plates</h2>
            <button
              onClick={() => onNavigate('collection')}
              className="text-[12.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] inline-flex items-center gap-1 cursor-pointer"
            >
              Full Vault
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5">
            {crownJewels.map(({ entry, card, unit }) => (
              <button
                key={entry.id}
                onClick={() => onInspectCard(entry.name)}
                className="group text-left cursor-pointer focus:outline-none"
              >
                <div
                  className="aspect-[63/88] bg-transparent transition-transform duration-300 ease-out group-hover:-translate-y-1"
                  style={{ borderRadius: '4.8% / 3.45%' }}
                >
                  <CardArtwork card={card} foil={entry.foil} tilt className="w-full h-full drop-shadow-[0_14px_24px_rgba(16,18,22,0.22)]" />
                </div>
                <div className="mt-2 px-0.5">
                  <div className="text-[12.5px] font-medium text-[var(--ink)] truncate flex items-center gap-1">
                    {entry.foil && <Sparkles className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />}
                    <span className="truncate">{entry.name}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)] font-mono-num mt-0.5">
                    <span>{card.set}</span>
                    <span className="text-[var(--ink)] font-medium">{formatUSD(unit)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="lg:col-span-4 lg:border-l border-[var(--line)] lg:pl-8 space-y-4">
          <h2 className="text-[20px] font-semibold tracking-[-0.025em]">Recently Added</h2>
          <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
            {recentEntries.map((entry) => {
              const card = getCard(entry.name);
              const unit = entry.foil
                ? card.usdFoil ?? (card.usd || 0) * 1.65
                : card.usd || 0;
              return (
                <button
                  key={entry.id}
                  onClick={() => onInspectCard(entry.name)}
                  className="w-full flex items-center justify-between gap-3 py-3 text-left hover:bg-[var(--surface-subtle)]/60 -mx-2 px-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CardArtwork
                      card={card}
                      variant="thumb"
                      foil={entry.foil}
                      className="w-8 h-11 rounded-[4px] shrink-0 border border-[var(--line)]"
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-[var(--ink)] truncate">
                        {entry.name}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] font-mono-num">
                        {entry.qty}× · {entry.condition} · {entry.binder}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num text-[12.5px] font-medium text-[var(--ink)]">
                      {formatUSD(unit * entry.qty)}
                    </div>
                    <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                      {entry.addedAt}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
