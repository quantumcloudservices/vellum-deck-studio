import React, { useMemo, useState } from 'react';
import {
  Share2,
  Copy,
  Check,
  Download,
  Eye,
  Edit3,
  Sparkles,
  ExternalLink,
  Search,
  Scale,
} from 'lucide-react';
import { CardArtwork } from '../components/CardArtwork.jsx';
import { ManaCost } from '../components/ManaSymbols.jsx';
import { MarketLogo } from '../components/MarketLogo.jsx';
import { csvEscapeCell, downloadTextFile, formatUSD } from '../services/scryfall.js';
import { getExternalLinks } from '../services/cardInsights.js';
import { encodeTradePayload, decodeTradePayload } from '../services/tradeShare.js';

export { encodeTradePayload, decodeTradePayload };

export function TradeListView({
  collection,
  binders,
  getCard,
  sharedSnapshot = null, // non-null when opened via #trade= URL
  onExitShared,
  onOpenCommunityTrades,
  onInspectCard,
  onNotify,
}) {
  const defaultTradable = useMemo(() => {
    const t = binders.filter((b) => b.tradable).map((b) => b.name);
    return t.length ? t : ['Trade Binder'];
  }, [binders]);

  const [selectedBinders, setSelectedBinders] = useState(defaultTradable);
  React.useEffect(() => {
    setSelectedBinders((prev) => {
      const valid = prev.filter((name) => binders.some((b) => b.name === name));
      return valid.length ? valid : defaultTradable;
    });
  }, [binders, defaultTradable]);
  const [excludedIds, setExcludedIds] = useState({});
  const [title, setTitle] = useState(sharedSnapshot?.title || 'Trades & Singles');
  const [handle, setHandle] = useState(sharedSnapshot?.handle || '@collector');
  const [note, setNote] = useState(
    sharedSnapshot?.note || 'Open to Commander staples, fetchlands, or PayPal G&S. Shipped sleeved & tracked.'
  );
  const [ratePct, setRatePct] = useState(sharedSnapshot?.ratePct ?? 90);
  const [previewPublic, setPreviewPublic] = useState(Boolean(sharedSnapshot));
  React.useEffect(() => {
    if (!sharedSnapshot) return;
    setTitle(sharedSnapshot.title || 'Trades & Singles');
    setHandle(sharedSnapshot.handle || '@collector');
    setNote(sharedSnapshot.note || '');
    setRatePct(sharedSnapshot.ratePct ?? 90);
    setPreviewPublic(true);
  }, [sharedSnapshot]);
  const [query, setQuery] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [showCalc, setShowCalc] = useState(false);
  const [theirValueInput, setTheirValueInput] = useState('');
  const [calcSelectedIds, setCalcSelectedIds] = useState({});

  const toggleBinder = (name) => {
    setSelectedBinders((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const tradeEntries = useMemo(() => {
    if (sharedSnapshot) {
      return (sharedSnapshot.items || []).map((item, idx) => {
        const card = getCard(item.n);
        const base = item.f ? card.usdFoil ?? (card.usd || 0) * 1.65 : card.usd || 0;
        return {
          id: `sh-${idx}`,
          name: item.n,
          qty: item.q,
          foil: Boolean(item.f),
          condition: item.c || 'NM',
          binder: item.b || 'Trade Binder',
          card,
          market: base,
          asking: +(base * ((sharedSnapshot.ratePct ?? 90) / 100)).toFixed(2),
          included: true,
        };
      });
    }

    return collection
      .filter((e) => selectedBinders.includes(e.binder))
      .map((e) => {
        const card = getCard(e.name);
        const base = e.foil ? card.usdFoil ?? (card.usd || 0) * 1.65 : card.usd || 0;
        return {
          ...e,
          card,
          market: base,
          asking: +(base * (ratePct / 100)).toFixed(2),
          included: !excludedIds[e.id],
        };
      })
      .sort((a, b) => b.market - a.market);
  }, [sharedSnapshot, collection, selectedBinders, excludedIds, ratePct, getCard]);

  const activeItems = tradeEntries.filter((e) => e.included);
  const filteredVisible = (previewPublic ? activeItems : tradeEntries).filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${item.name} ${item.card.set || ''} ${item.binder}`.toLowerCase().includes(q);
  });

  const totalMarket = activeItems.reduce((s, e) => s + e.market * e.qty, 0);
  const totalAsking = activeItems.reduce((s, e) => s + e.asking * e.qty, 0);
  const totalCopies = activeItems.reduce((s, e) => s + e.qty, 0);

  const buildShareUrl = () => {
    const payload = {
      title,
      handle,
      note,
      ratePct,
      items: activeItems.slice(0, 80).map((e) => ({
        n: e.name,
        q: e.qty,
        f: e.foil ? 1 : 0,
        c: e.condition,
        b: e.binder,
      })),
    };
    const encoded = encodeTradePayload(payload);
    return `${window.location.origin}${window.location.pathname}#trade=${encoded}`;
  };

  const handleCopyShareLink = () => {
    const url = buildShareUrl();
    navigator.clipboard?.writeText(url);
    setCopiedLink(true);
    onNotify?.('Copied shareable trade link to clipboard');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyDiscordList = () => {
    const lines = [
      `**${title}** (${handle}) — ${ratePct}% market`,
      note ? `_${note}_` : '',
      '',
      ...activeItems.map(
        (e) =>
          `${e.qty}× ${e.name} [${e.card.set || 'MTG'}] ${e.condition}${e.foil ? ' FOIL' : ''} — ${formatUSD(e.asking)}`
      ),
      '',
      `Total (${totalCopies} cards): ${formatUSD(totalAsking)} asking (${formatUSD(totalMarket)} market)`,
    ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));
    navigator.clipboard?.writeText(lines.join('\n'));
    setCopiedText(true);
    onNotify?.('Copied formatted text trade list');
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleExportCSV = () => {
    const header = ['Name', 'Qty', 'Set', 'Finish', 'Condition', 'Binder', 'Market USD', 'Asking USD'];
    const rows = activeItems.map((e) =>
      [
        csvEscapeCell(e.name),
        e.qty,
        csvEscapeCell(e.card.set || ''),
        e.foil ? 'Foil' : 'Non-Foil',
        csvEscapeCell(e.condition),
        csvEscapeCell(e.binder || ''),
        e.market.toFixed(2),
        e.asking.toFixed(2),
      ].join(',')
    );
    downloadTextFile('vellum-trade-list.csv', [header.join(','), ...rows].join('\n'), 'text/csv;charset=utf-8');
    onNotify?.(`Exported ${activeItems.length} trade entries`);
  };

  return (
    <div className="animate-view space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[32px] md:text-[36px] font-semibold tracking-[-0.03em] leading-[1.08]">
            {previewPublic ? title : 'Trade List'}
          </h1>
          <p className="text-[14px] text-[var(--ink-secondary)] mt-1.5">
            {previewPublic
              ? `${handle} · ${totalCopies} cards available · ${ratePct}% of market`
              : 'Curate binders into a shareable read-only link, Discord list, or CSV.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sharedSnapshot && onExitShared ? (
            <button
              onClick={onExitShared}
              className="px-4 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium cursor-pointer"
            >
              Open My Vault
            </button>
          ) : (
            <button
              onClick={() => setPreviewPublic((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
                previewPublic
                  ? 'bg-[var(--surface-subtle)] border-[var(--line-strong)] text-[var(--ink)]'
                  : 'border-[var(--line)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
              }`}
            >
              {previewPublic ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {previewPublic ? 'Edit Sheet' : 'Preview Public'}
            </button>
          )}
          <button
            onClick={handleCopyDiscordList}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            {copiedText ? <Check className="w-3.5 h-3.5 text-[var(--positive)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedText ? 'Copied Text' : 'Copy Text'}
          </button>
          {!sharedSnapshot && onOpenCommunityTrades && (
            <button
              type="button"
              onClick={onOpenCommunityTrades}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              Sync to Friends
            </button>
          )}
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12.5px] font-medium hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
          <button
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-medium hover:opacity-90 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            {copiedLink ? 'Link Copied' : 'Copy Share Link'}
          </button>
        </div>
      </div>

      {/* Editor Controls (hidden in Public Preview) */}
      {!previewPublic && !sharedSnapshot && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label className="block text-[11.5px] text-[var(--ink-muted)] mb-1">Sheet Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13.5px]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-[var(--ink-muted)] mb-1">Handle / Name</label>
                <input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px] font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11.5px] text-[var(--ink-muted)] mb-1">
                  Pricing ({ratePct}% market)
                </label>
                <input
                  type="range"
                  min={70}
                  max={105}
                  step={5}
                  value={ratePct}
                  onChange={(e) => setRatePct(Number(e.target.value))}
                  className="w-full accent-[var(--ink)] mt-2.5 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 space-y-3 lg:border-l border-[var(--line)] lg:pl-5">
            <div>
              <label className="block text-[11.5px] text-[var(--ink-muted)] mb-1.5">Included Binders</label>
              <div className="flex flex-wrap gap-2">
                {binders.map((b) => {
                  const active = selectedBinders.includes(b.name);
                  return (
                    <button
                      key={b.id}
                      onClick={() => toggleBinder(b.name)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-[12px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'border-[var(--line)] text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: active ? 'var(--accent-ink)' : b.color }}
                      />
                      {b.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="block text-[11.5px] text-[var(--ink-muted)] mb-1">Trading Note</label>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[13px]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Public Summary Strip */}
      {note && previewPublic && (
        <div className="px-4 py-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[13.5px] text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-3">
          <span>{note}</span>
          <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] text-[var(--ink-muted)]">
            <ExternalLink className="w-3.5 h-3.5" />
            Read-only trade sheet
          </span>
        </div>
      )}

      {/* KPI Strip + Search */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-4">
        <div className="flex flex-wrap items-center gap-6 font-mono-num text-[13px]">
          <span>
            <span className="text-[var(--ink-muted)] mr-1.5">Available</span>
            <strong className="text-[var(--ink)]">{totalCopies} cards</strong>
          </span>
          <span>
            <span className="text-[var(--ink-muted)] mr-1.5">Market</span>
            <strong className="text-[var(--ink-secondary)]">{formatUSD(totalMarket)}</strong>
          </span>
          <span>
            <span className="text-[var(--ink-muted)] mr-1.5">Asking ({ratePct}%)</span>
            <strong className="text-[var(--positive)]">{formatUSD(totalAsking)}</strong>
          </span>
          <button
            type="button"
            onClick={() => setShowCalc((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11.5px] font-medium cursor-pointer transition-colors ${
              showCalc
                ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                : 'border-[var(--line-strong)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            Trade Calculator
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trade sheet…"
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] placeholder:text-[var(--ink-muted)] focus:outline-none"
          />
        </div>
      </div>

      {/* Trade Fairness Calculator */}
      {showCalc && (() => {
        const mySide = activeItems
          .filter((e) => calcSelectedIds[e.id])
          .reduce((s, e) => s + e.market * e.qty, 0);
        const theirSide = Math.max(0, parseFloat(theirValueInput) || 0);
        const delta = +(theirSide - mySide).toFixed(2);
        const maxSide = Math.max(mySide, theirSide, 0.01);
        const pctDiff = mySide > 0 ? Math.round(((theirSide - mySide) / mySide) * 100) : 0;
        const fairnessLabel =
          mySide === 0 && theirSide === 0
            ? 'Select cards below or enter offer'
            : Math.abs(delta) <= Math.max(1, maxSide * 0.05)
            ? 'Balanced / Fair Trade'
            : delta > 0
            ? `In Your Favor (+${formatUSD(delta)})`
            : `Short by ${formatUSD(Math.abs(delta))}`;
        return (
          <div className="p-4 rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold">
                <Scale className="w-4 h-4 text-[var(--accent)]" />
                Trade Fairness Calculator
              </div>
              <span
                className={`font-mono-num text-[11px] px-2.5 py-0.5 rounded-full border ${
                  mySide === 0 && theirSide === 0
                    ? 'border-[var(--line)] text-[var(--ink-muted)]'
                    : Math.abs(delta) <= Math.max(1, maxSide * 0.05)
                    ? 'border-[var(--line-strong)] bg-[var(--surface-subtle)] text-[var(--ink)]'
                    : delta > 0
                    ? 'border-[var(--positive)]/50 bg-[var(--positive-soft)] text-[var(--positive)]'
                    : 'border-[var(--danger)]/50 bg-[var(--danger-soft)] text-[var(--danger)]'
                }`}
              >
                {fairnessLabel}
                {mySide > 0 && theirSide > 0 ? ` (${pctDiff > 0 ? '+' : ''}${pctDiff}%)` : ''}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60">
                <div className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)]">Your Side (Selected)</div>
                <div className="font-mono-num text-[18px] font-semibold mt-0.5">{formatUSD(mySide)}</div>
                <button
                  type="button"
                  onClick={() => setCalcSelectedIds({})}
                  className="text-[10.5px] text-[var(--ink-muted)] hover:text-[var(--ink)] underline cursor-pointer mt-0.5"
                >
                  Clear selection
                </button>
              </div>
              <div className="p-3 rounded-xl border border-[var(--line)] bg-[var(--bg)]/60">
                <label className="font-mono-num text-[10px] uppercase text-[var(--ink-muted)] block">Their Offer (USD)</label>
                <input
                  type="number"
                  min="0"
                  step="0.25"
                  value={theirValueInput}
                  onChange={(e) => setTheirValueInput(e.target.value)}
                  placeholder="0.00"
                  className="mt-1 w-full bg-transparent font-mono-num text-[18px] font-semibold focus:outline-none border-b border-[var(--line-strong)]"
                />
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-[82px] overflow-y-auto">
                {activeItems.map((e) => {
                  const sel = Boolean(calcSelectedIds[e.id]);
                  return (
                    <button
                      key={`calc-${e.id}`}
                      type="button"
                      onClick={() => setCalcSelectedIds((prev) => ({ ...prev, [e.id]: !sel }))}
                      className={`px-2 py-1 rounded-full text-[10.5px] border cursor-pointer transition-colors ${
                        sel
                          ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)]'
                          : 'border-[var(--line)] text-[var(--ink-secondary)] hover:border-[var(--line-strong)]'
                      }`}
                    >
                      {e.name.split(',')[0]} ({formatUSD(e.market * e.qty)})
                    </button>
                  );
                })}
              </div>
            </div>
            {(mySide > 0 || theirSide > 0) && (
              <div className="pt-2 border-t border-[var(--line)] space-y-1.5">
                <div className="flex items-center justify-between font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  <span>Your Side · {Math.round((mySide / (mySide + theirSide)) * 100)}%</span>
                  <span>Their Offer · {Math.round((theirSide / (mySide + theirSide)) * 100)}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--line)] overflow-hidden flex">
                  <div
                    className="h-full bg-[var(--ink)] transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{ width: `${(mySide / (mySide + theirSide)) * 100}%` }}
                  />
                  <div
                    className="h-full transition-[width,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                    style={{
                      width: `${(theirSide / (mySide + theirSide)) * 100}%`,
                      backgroundColor: delta >= -Math.max(1, maxSide * 0.05) ? 'var(--positive)' : 'var(--warning)',
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Trade Items */}
      {filteredVisible.length === 0 ? (
        <div className="py-14 text-center rounded-2xl border border-dashed border-[var(--line-strong)] text-[13.5px] text-[var(--ink-muted)]">
          No cards selected for this trade sheet. Choose a binder above to populate it.
        </div>
      ) : previewPublic ? (
        <div
          key="public-grid"
          className="animate-view grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-x-3 sm:gap-x-4 gap-y-5 sm:gap-y-6"
        >
          {filteredVisible.map((item) => (
            <button
              key={item.id}
              onClick={() => onInspectCard(item.name)}
              className="group text-left cursor-pointer"
            >
              <div
                className="aspect-[63/88] bg-transparent plate-ticks transition-transform duration-300 ease-out group-hover:-translate-y-1"
                style={{ borderRadius: '4.8% / 3.45%' }}
              >
                <CardArtwork card={item.card} foil={item.foil} className="w-full h-full drop-shadow-[0_14px_24px_rgba(16,18,22,0.22)]" />
              </div>
              <div className="mt-2 px-0.5 space-y-0.5">
                <div className="flex items-center justify-between gap-1 text-[13px] font-medium">
                  <span className="truncate">{item.name}</span>
                  {item.foil && <Sparkles className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />}
                </div>
                <div className="flex items-center justify-between text-[11px] font-mono-num text-[var(--ink-muted)]">
                  <span>
                    <strong className="text-[var(--ink)]">{item.qty}×</strong> · {item.card.set} · {item.condition}
                  </span>
                  <span className="text-[var(--positive)] font-semibold">{formatUSD(item.asking)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div key="manage-table" className="animate-view rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--line)] font-mono-num text-[10.5px] uppercase tracking-[0.07em] text-[var(--ink-muted)]">
                <th className="py-3 pl-4 pr-2 w-10">
                  <span className="sr-only">Include</span>
                </th>
                <th className="py-3 px-2 font-medium">Card</th>
                <th className="py-3 px-2 font-medium hidden sm:table-cell">Binder</th>
                <th className="py-3 px-2 font-medium text-center">Qty</th>
                <th className="py-3 px-2 font-medium text-right">Market</th>
                <th className="py-3 pl-2 pr-4 font-medium text-right">Ask ({ratePct}%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)] text-[12.5px]">
              {filteredVisible.map((item) => (
                <tr
                  key={item.id}
                  className={`transition-colors ${
                    item.included ? 'hover:bg-[var(--surface-subtle)]/55' : 'opacity-45'
                  }`}
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <input
                      type="checkbox"
                      checked={item.included}
                      onChange={() =>
                        setExcludedIds((prev) => ({ ...prev, [item.id]: item.included }))
                      }
                      className="w-4 h-4 accent-[var(--ink)] cursor-pointer"
                    />
                  </td>
                  <td className="py-2.5 px-2">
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
                          foil={item.foil}
                          className="w-7 h-10 rounded-[3px] border border-[var(--line)]"
                        />
                      </button>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onInspectCard(item.name)}
                          className="font-medium text-[var(--ink)] hover:underline truncate max-w-[200px] block text-left cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                          <ManaCost cost={item.card.manaCost} size="xs" />
                          <span>{item.card.set}</span>
                          <span>· {item.condition}</span>
                          {item.foil && <span className="text-[var(--ink)] font-medium">· Foil</span>}
                          {(() => {
                            const ml = getExternalLinks(item.card);
                            return (
                              <span className="inline-flex items-center gap-1 ml-0.5">
                                <a href={ml.tcgplayer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 pl-0.5 pr-1.5 py-0.5 rounded-full border border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] transition-colors" title="TCGplayer">
                                  <MarketLogo vendor="tcgplayer" size="xs" />
                                  <span className="text-[9px]">TCG</span>
                                </a>
                                <a href={ml.cardkingdom} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 pl-0.5 pr-1.5 py-0.5 rounded-full border border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] transition-colors" title="Card Kingdom">
                                  <MarketLogo vendor="cardkingdom" size="xs" />
                                  <span className="text-[9px]">CK</span>
                                </a>
                                <a href={ml.cardmarket} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 pl-0.5 pr-1.5 py-0.5 rounded-full border border-[var(--line)] hover:border-[var(--line-strong)] hover:text-[var(--ink)] transition-colors" title="Cardmarket">
                                  <MarketLogo vendor="cardmarket" size="xs" />
                                  <span className="text-[9px]">CM</span>
                                </a>
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-2 hidden sm:table-cell text-[var(--ink-secondary)] whitespace-nowrap">
                    {item.binder}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono-num font-medium">×{item.qty}</td>
                  <td className="py-2.5 px-2 text-right font-mono-num text-[var(--ink-muted)] whitespace-nowrap">
                    {formatUSD(item.market)}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right font-mono-num font-semibold text-[var(--positive)] whitespace-nowrap">
                    {formatUSD(item.asking)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
