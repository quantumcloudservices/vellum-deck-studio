import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  Scissors,
  Printer,
  Loader2,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  AlertTriangle,
  Copy,
  Check,
  Sparkles,
  Layers,
} from 'lucide-react';
import { CardArtwork } from '../CardArtwork.jsx';
import {
  applyCutterPreset,
  applyFinishPreset,
  BLEED_STYLES,
  CARD_SIZES,
  computeProxyLayout,
  CUTTER_MODES,
  DARKEN_LEVELS,
  DEFAULT_PROXY_SETTINGS,
  downloadProxyCutFile,
  DPI_OPTIONS,
  generateProxyPdf,
  getMirroredBackSlot,
  GRID_PRESETS,
  GUIDE_STYLES,
  MARK_COLORS,
  mmToIn,
  PAPER_SIZES,
  PERSONAL_USE_NOTICE,
  PRINT_FINISHES,
  SILHOUETTE_REG_PRESETS,
} from '../../services/proxyPdf.js';

export function ProxySheetModal({ open, deck, getCard, ownedMap, onClose, onNotify }) {
  const [configTab, setConfigTab] = useState('setup'); // 'setup' | 'cut' | 'print'
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'missing' | 'proxy'
  const [includeSideboard, setIncludeSideboard] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_PROXY_SETTINGS);
  const [previewPage, setPreviewPage] = useState(0);
  const [previewLayer, setPreviewLayer] = useState('front'); // 'front' | 'mask' | 'back'
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, cardName: '' });
  const [exportError, setExportError] = useState('');
  const [copiedSpecs, setCopiedSpecs] = useState(false);

  const updateSetting = (key, value) => {
    setSettings((prev) => {
      if (key === 'cutterMode') return applyCutterPreset(prev, value);
      if (key === 'printFinish') return applyFinishPreset(prev, value);
      if (key === 'gridPreset') {
        const g = GRID_PRESETS[value];
        return {
          ...prev,
          gridPreset: value,
          orientation: g?.defaultOrientation || prev.orientation,
        };
      }
      const next = { ...prev, [key]: value };
      if (['brightness', 'contrast', 'saturation', 'darkenLevel', 'mirrorImage'].includes(key)) {
        next.printFinish = 'custom';
      }
      if (key === 'includeMaskLayer' && !value && previewLayer === 'mask') setPreviewLayer('front');
      if (key === 'includeCardBacks' && !value && previewLayer === 'back') setPreviewLayer('front');
      return next;
    });
    if (['cutterMode', 'gridPreset', 'paperSize', 'orientation'].includes(key)) {
      setPreviewPage(0);
    }
  };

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
      if (filterMode === 'all') copies = qty;
      else if (filterMode === 'missing') copies = Math.max(0, qty - (ownedMap?.[c.name] || 0));
      else if (filterMode === 'proxy') copies = c.proxy ? qty : 0;
      if (copies <= 0) continue;
      const card = getCard(c.name);
      for (let i = 0; i < copies; i++) {
        list.push({ key: `${c.board}-${c.name}-${i}`, name: c.name, card });
      }
    }
    return list;
  }, [deck, getCard, ownedMap, filterMode, includeSideboard]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !exporting) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, exporting, onClose]);

  const layout = useMemo(() => computeProxyLayout(settings), [settings]);

  if (!open || !deck) return null;

  const MAX_CARDS = 108;
  const displayed = cardsToPrint.slice(0, MAX_CARDS);
  const omittedCount = Math.max(0, cardsToPrint.length - displayed.length);
  const totalSheetSets = Math.max(1, Math.ceil(displayed.length / layout.perPage));
  const layersPerSheet = 1 + (settings.includeMaskLayer ? 1 : 0) + (settings.includeCardBacks ? 1 : 0);
  const totalPdfPages = totalSheetSets * layersPerSheet;
  const safePage = Math.min(previewPage, totalSheetSets - 1);
  const pageCards = displayed.slice(safePage * layout.perPage, (safePage + 1) * layout.perPage);

  // Unique page card counts so Silhouette / Cricut exports exact cut files per sheet size (e.g. 8 cards & 4 cards)
  const uniqueCardCounts = [];
  for (let p = 0; p < totalSheetSets; p++) {
    const cnt = Math.min(layout.perPage, displayed.length - p * layout.perPage);
    if (cnt > 0 && !uniqueCardCounts.includes(cnt)) uniqueCardCounts.push(cnt);
  }

  const cutFmt = settings.cutFileFormat || (settings.cutterMode === 'silhouette' ? 'dxf' : 'svg');
  const cutFmtUpper = cutFmt.toUpperCase();

  const handleDownloadCutFile = (count = pageCards.length || layout.perPage) => {
    const fn = downloadProxyCutFile({
      deckName: deck.name,
      settings,
      cardCount: Math.max(1, count),
      format: cutFmt,
    });
    onNotify?.(`Downloaded cut file ${fn}`);
  };

  // Auto-cutter mode delivers BOTH: Print PDF + editable Cut File(s) tailored to exact card counts!
  const handlePrimaryExport = async () => {
    if (!displayed.length || exporting) return;
    setExporting(true);
    setExportError('');
    setProgress({ done: 0, total: displayed.length, cardName: '' });
    try {
      const res = await generateProxyPdf({
        cards: displayed,
        deckName: deck.name,
        settings,
        onProgress: setProgress,
      });

      if (layout.isAuto) {
        for (let i = 0; i < uniqueCardCounts.length; i++) {
          const cnt = uniqueCardCounts[i];
          setTimeout(() => {
            downloadProxyCutFile({
              deckName: deck.name,
              settings,
              cardCount: cnt,
              format: cutFmt,
            });
          }, 350 + i * 320);
        }
        onNotify?.(
          `Downloaded Print PDF (${res.pages}p) + ${uniqueCardCounts.length} ${cutFmtUpper} cut file${uniqueCardCounts.length === 1 ? '' : 's'} (${uniqueCardCounts.join(', ')} cards)`
        );
      } else {
        onNotify?.(`Downloaded ${res.filename} (${res.pages} page${res.pages === 1 ? '' : 's'})`);
      }
    } catch (err) {
      setExportError(err?.message || 'Could not generate PDF. Try again.');
    } finally {
      setExporting(false);
    }
  };

  const handleCopySilhouetteSpecs = async () => {
    const lines = [
      `Vellum Proxy Studio — Silhouette / Print Specs`,
      `Paper: ${layout.paper.label}`,
      `Card Size: ${layout.cardDim.w} × ${layout.cardDim.h} mm`,
      `Grid: ${layout.cols}×${layout.rows} (${layout.perPage} cards/page)`,
      `Finish: ${PRINT_FINISHES[settings.printFinish]?.label || 'Custom'}`,
      `Gap: ${layout.gap.toFixed(2)} mm | Bleed: ${layout.rawBleed.toFixed(2)} mm (${settings.bleedStyle})`,
      `Corner Radius: ${settings.cornerRadiusMm} mm`,
      `Offset X/Y: ${layout.offsetX.toFixed(2)} / ${layout.offsetY.toFixed(2)} mm`,
      ...(layout.reg?.type === 'silhouette'
        ? [
            `Registration Marks: Type 1 (Top-Left solid square, Top-Right L, Bottom-Left L)`,
            `Inset: ${layout.reg.inset.toFixed(2)} mm (${mmToIn(layout.reg.inset)} in)`,
            `Length: ${layout.reg.armLen.toFixed(2)} mm (${mmToIn(layout.reg.armLen)} in)`,
            `Thickness: ${layout.reg.thick.toFixed(2)} mm (${mmToIn(layout.reg.thick)} in)`,
            `Editable Cut File: ${cutFmtUpper} (${cutFmt === 'dxf' ? 'FREE Basic Ed. compatible, $INSUNITS=mm' : 'Designer Ed.+'})`,
          ]
        : []),
      `Print Scale: 100% / Actual Size (Disable Fit to Page)`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedSpecs(true);
      onNotify?.('Copied print & registration specs');
      setTimeout(() => setCopiedSpecs(false), 1800);
    } catch {
      onNotify?.('Clipboard unavailable');
    }
  };

  const handleFallbackPrint = () => {
    if (!displayed.length) return;
    document.body.classList.add('printing-proxies');
    const cleanup = () => document.body.classList.remove('printing-proxies');
    window.addEventListener('afterprint', cleanup, { once: true });
    setTimeout(() => {
      try {
        window.print();
      } catch {
        cleanup();
      }
    }, 60);
  };

  const activeLayer =
    previewLayer === 'mask' && settings.includeMaskLayer
      ? 'mask'
      : previewLayer === 'back' && settings.includeCardBacks
      ? 'back'
      : 'front';

  const paperAspect = `${layout.paper.w} / ${layout.paper.h}`;
  const previewMaxWidth = layout.orientation === 'landscape' ? 'max-w-[660px]' : 'max-w-[490px]';
  const cssFilter = `brightness(${100 + settings.brightness}%) contrast(${100 + settings.contrast}%) saturate(${100 + settings.saturation}%)`;

  const displaySlots = activeLayer === 'back'
    ? pageCards.map((item, idx) => ({
        item,
        slot: getMirroredBackSlot(layout.slots[idx], layout.paper, settings.duplexFlip),
      }))
    : pageCards.map((item, idx) => ({ item, slot: layout.slots[idx] }));

  return createPortal(
    <div
      id="vellum-print-sheet"
      className="fixed inset-0 z-[115] flex items-center justify-center p-2.5 sm:p-5 bg-black/55 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Playtest proxy PDF studio for ${deck.name}`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="proxy-sheet-shell animate-modal w-full max-w-6xl max-h-[92dvh] flex flex-col rounded-2xl bg-[var(--surface)] border border-[var(--line)] overflow-hidden"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="proxy-no-print flex items-start justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-[var(--line)] shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Scissors className="w-4 h-4 text-[var(--ink)] shrink-0" />
              <h2 className="text-[17px] sm:text-[18px] font-semibold tracking-[-0.02em] truncate">
                Playtest Proxy Studio · {deck.name}
              </h2>
            </div>
            <p className="text-[11.5px] text-[var(--ink-muted)] mt-0.5 font-mono-num">
              {displayed.length} card{displayed.length === 1 ? '' : 's'} · {totalPdfPages} PDF page{totalPdfPages === 1 ? '' : 's'} ({totalSheetSets} set{totalSheetSets === 1 ? '' : 's'}) · {layout.cols}×{layout.rows} {layout.orientation} ({layout.cardDim.w}×{layout.cardDim.h}mm)
              {omittedCount > 0 ? ` · ${omittedCount} omitted` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
            aria-label="Close proxy studio"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Personal Testing & Practice Legend Banner */}
        <div className="proxy-no-print px-4 sm:px-5 py-2 border-b border-[var(--line)] bg-[var(--accent-soft)] flex items-start gap-2.5 text-[12px] text-[var(--ink-secondary)] shrink-0">
          <ShieldCheck className="w-4 h-4 text-[var(--ink)] shrink-0 mt-0.5" />
          <p className="leading-snug">
            <strong className="text-[var(--ink)]">Personal testing &amp; practice use only:</strong>{' '}
            {PERSONAL_USE_NOTICE}
          </p>
        </div>
        {omittedCount > 0 && (
          <div className="proxy-no-print px-4 sm:px-5 py-1.5 border-b border-[var(--warning)]/40 bg-[var(--warning-soft)]/50 text-[11.5px] text-[var(--warning)] shrink-0">
            Showing first {MAX_CARDS} cards to keep PDF memory safe — {omittedCount} card{omittedCount === 1 ? '' : 's'} omitted. Filter to <strong>Missing</strong> or <strong>Proxy</strong> to print fewer sheets.
          </div>
        )}

        {/* Main Split: Tabbed Config Rail + Live Preview */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[336px_1fr] overflow-y-auto lg:overflow-hidden">
          <aside className="proxy-no-print border-b lg:border-b-0 lg:border-r border-[var(--line)] bg-[var(--bg)]/55 flex flex-col lg:overflow-hidden shrink-0">
            {/* 3 Simple Tabs (Proxxied-style progressive disclosure) */}
            <div className="px-3.5 pt-3 pb-2 border-b border-[var(--line)] shrink-0">
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[11.5px]">
                {[
                  ['setup', '1. Setup'],
                  ['cut', '2. Cut'],
                  ['print', '3. Layers'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setConfigTab(id)}
                    className={`py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
                      configTab === id
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 space-y-4 lg:flex-1 lg:overflow-y-auto text-[12px]">
              {/* === TAB 1: SETUP === */}
              {configTab === 'setup' && (
                <>
                  {/* Cards Filter */}
                  <div className="space-y-1.5">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Cards to Export
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        ['all', `All (${counts.all})`],
                        ['missing', `Missing (${counts.missing})`],
                        ['proxy', `Proxy (${counts.proxy})`],
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => {
                            setFilterMode(id);
                            setPreviewPage(0);
                          }}
                          className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                            filterMode === id
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--ink-secondary)] pt-0.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeSideboard}
                        onChange={(e) => {
                          setIncludeSideboard(e.target.checked);
                          setPreviewPage(0);
                        }}
                        className="accent-[var(--ink)]"
                      />
                      Include sideboard
                    </label>
                  </div>

                  {/* Cutting Workflow */}
                  <div className="space-y-1.5 pt-3 border-t border-[var(--line)]">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Cutting Workflow
                    </div>
                    <div className="space-y-1.5">
                      {CUTTER_MODES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateSetting('cutterMode', m.id)}
                          className={`w-full p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                            settings.cutterMode === m.id
                              ? 'border-[var(--ink)] bg-[var(--surface)]'
                              : 'border-[var(--line)] bg-[var(--surface)]/50 hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <div className="text-[12px] font-semibold text-[var(--ink)]">{m.label}</div>
                          <div className="text-[10.5px] text-[var(--ink-muted)] mt-0.5 leading-tight">{m.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Print Finish / Stock Profile */}
                  <div className="space-y-1.5 pt-3 border-t border-[var(--line)]">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                        Print Finish / Stock
                      </span>
                      {settings.printFinish === 'custom' && (
                        <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">Custom</span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {Object.values(PRINT_FINISHES).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateSetting('printFinish', f.id)}
                          className={`p-2 rounded-xl border text-left cursor-pointer transition-colors ${
                            f.id === 'clear_layer' ? 'col-span-2' : ''
                          } ${
                            settings.printFinish === f.id
                              ? 'border-[var(--ink)] bg-[var(--surface)]'
                              : 'border-[var(--line)] bg-[var(--surface)]/50 hover:border-[var(--line-strong)]'
                          }`}
                        >
                          <div className="text-[11.5px] font-semibold text-[var(--ink)] flex items-center gap-1">
                            {f.includeMaskLayer && <Sparkles className="w-3 h-3 text-[#b58134] dark:text-[#d8a962]" />}
                            {f.label}
                          </div>
                          <div className="text-[10px] text-[var(--ink-muted)] leading-tight mt-0.5">{f.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Paper / Orientation / Grid / Card Size */}
                  <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Page &amp; Grid
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={settings.paperSize}
                        onChange={(e) => updateSetting('paperSize', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                        aria-label="Paper size"
                      >
                        {Object.values(PAPER_SIZES).map((p) => (
                          <option key={p.id} value={p.id}>{p.id === 'letter' ? 'US Letter' : 'A4'}</option>
                        ))}
                      </select>
                      <div className="inline-flex p-0.5 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[11px]">
                        {[['portrait', 'Portrait'], ['landscape', 'Landscape']].map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => updateSetting('orientation', id)}
                            className={`flex-1 rounded font-medium cursor-pointer ${
                              settings.orientation === id ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <select
                        value={settings.gridPreset}
                        onChange={(e) => updateSetting('gridPreset', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                        aria-label="Grid layout"
                      >
                        {Object.values(GRID_PRESETS).map((g) => (
                          <option key={g.id} value={g.id}>{g.label}</option>
                        ))}
                      </select>
                      <select
                        value={settings.cardSize}
                        onChange={(e) => updateSetting('cardSize', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                        aria-label="Card size"
                      >
                        {Object.values(CARD_SIZES).map((c) => (
                          <option key={c.id} value={c.id}>{c.id === 'mtg' ? 'MTG 63×88' : 'Poker 63.5×88.9'}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              )}

              {/* === TAB 2: CUT & REGISTRATION MARKS === */}
              {configTab === 'cut' && (
                <>
                  {/* Silhouette Registration Marks + Editable File Format */}
                  {settings.cutterMode === 'silhouette' && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                          Silhouette Type-1 Marks
                        </span>
                        <button
                          type="button"
                          onClick={handleCopySilhouetteSpecs}
                          className="inline-flex items-center gap-1 text-[10.5px] text-[var(--ink-secondary)] hover:text-[var(--ink)] underline cursor-pointer"
                        >
                          {copiedSpecs ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                          {copiedSpecs ? 'Copied' : 'Copy specs'}
                        </button>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[10.5px] text-[var(--ink-secondary)]">Editable Cut File Format</div>
                        <div className="inline-flex w-full p-0.5 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[11px]">
                          <button
                            type="button"
                            onClick={() => updateSetting('cutFileFormat', 'dxf')}
                            className={`flex-1 py-1 rounded font-medium cursor-pointer ${
                              cutFmt === 'dxf' ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            .DXF (Free Basic Ed.)
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSetting('cutFileFormat', 'svg')}
                            className={`flex-1 py-1 rounded font-medium cursor-pointer ${
                              cutFmt === 'svg' ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            .SVG (Designer+)
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        {Object.values(SILHOUETTE_REG_PRESETS).map((p) => {
                          const active =
                            Math.abs(settings.regInsetMm - p.insetMm) < 0.1 &&
                            Math.abs(settings.regLengthMm - p.lengthMm) < 0.1 &&
                            Math.abs(settings.regThicknessMm - p.thicknessMm) < 0.05;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() =>
                                setSettings((prev) => ({
                                  ...prev,
                                  regInsetMm: p.insetMm,
                                  regLengthMm: p.lengthMm,
                                  regThicknessMm: p.thicknessMm,
                                }))
                              }
                              className={`p-1.5 rounded-lg border text-left cursor-pointer ${
                                active ? 'border-[var(--ink)] bg-[var(--surface)]' : 'border-[var(--line)] bg-[var(--surface)]/50'
                              }`}
                            >
                              <div className="text-[10.5px] font-semibold leading-tight">{p.label}</div>
                              <div className="font-mono-num text-[9.5px] text-[var(--ink-muted)] leading-tight mt-0.5">{p.desc}</div>
                            </button>
                          );
                        })}
                      </div>

                      {[
                        ['regInsetMm', 'Inset', 10, 18, 0.5, 1],
                        ['regLengthMm', 'Length', 10, 25, 0.5, 1],
                        ['regThicknessMm', 'Thickness', 0.5, 1.0, 0.1, 2],
                      ].map(([k, label, min, max, step, dec]) => (
                        <label key={k} className="block space-y-0.5">
                          <div className="flex justify-between text-[11px]">
                            <span className="text-[var(--ink-secondary)]">{label}</span>
                            <span className="font-mono-num">
                              {Number(settings[k]).toFixed(dec)} mm · {mmToIn(settings[k])}&quot;
                            </span>
                          </div>
                          <input
                            type="range"
                            min={min}
                            max={max}
                            step={step}
                            value={settings[k]}
                            onChange={(e) => updateSetting(k, parseFloat(e.target.value))}
                            className="w-full accent-[var(--ink)]"
                          />
                        </label>
                      ))}

                      <label className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(settings.showRegHashZone)}
                          onChange={(e) => updateSetting('showRegHashZone', e.target.checked)}
                          className="accent-[var(--ink)]"
                        />
                        Show keep-out zone (preview only)
                      </label>

                      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2.5 space-y-1 text-[10.5px] text-[var(--ink-secondary)] leading-snug">
                        <div className="font-semibold text-[var(--ink)]">Quick Silhouette Studio Setup</div>
                        <ol className="list-decimal pl-4 space-y-0.5">
                          <li>Print PDF at <strong>100% / Actual Size</strong>.</li>
                          <li>Open the downloaded <strong>.{cutFmt}</strong> file (size: <strong>{layout.paper.w}×{layout.paper.h}mm</strong>).</li>
                          <li>Set <strong>REGISTRATION_REF</strong> to <em>No Cut</em>; keep <strong>CUT_PATHS</strong> set to <em>Cut</em>.</li>
                          <li>Match Type-1 marks &amp; load sheet with the <strong>solid square top-left</strong>.</li>
                        </ol>
                      </div>
                    </div>
                  )}

                  {/* Bleed & Gap */}
                  <div className={`space-y-2 ${settings.cutterMode === 'silhouette' ? 'pt-3 border-t border-[var(--line)]' : ''}`}>
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Bleed &amp; Spacing
                    </div>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--ink-secondary)]">Bleed Width</span>
                        <span className="font-mono-num font-medium">{settings.bleedMm.toFixed(2)} mm</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={3}
                        step={0.25}
                        value={settings.bleedMm}
                        onChange={(e) => updateSetting('bleedMm', parseFloat(e.target.value))}
                        className="w-full accent-[var(--ink)]"
                      />
                    </label>
                    <div className="inline-flex w-full p-0.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[10.5px]">
                      {BLEED_STYLES.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => updateSetting('bleedStyle', b.id)}
                          className={`flex-1 py-1 rounded font-medium cursor-pointer ${
                            settings.bleedStyle === b.id ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-[var(--ink-secondary)]">Card Spacing (Gap)</span>
                        <span className="font-mono-num font-medium">{settings.gapMm.toFixed(2)} mm</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={4}
                        step={0.25}
                        value={settings.gapMm}
                        onChange={(e) => updateSetting('gapMm', parseFloat(e.target.value))}
                        className="w-full accent-[var(--ink)]"
                      />
                    </label>
                  </div>

                  {/* Printer Offset Calibration */}
                  <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                        Printer Offset Calibration
                      </span>
                      {(settings.offsetXMm !== 0 || settings.offsetYMm !== 0) && (
                        <button
                          type="button"
                          onClick={() => setSettings((p) => ({ ...p, offsetXMm: 0, offsetYMm: 0 }))}
                          className="text-[10.5px] underline text-[var(--ink-secondary)] cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {[['offsetXMm', 'X Offset'], ['offsetYMm', 'Y Offset']].map(([k, lbl]) => (
                        <label key={k} className="block space-y-0.5">
                          <div className="flex justify-between text-[10.5px]">
                            <span className="text-[var(--ink-secondary)]">{lbl}</span>
                            <span className="font-mono-num">{settings[k] > 0 ? '+' : ''}{settings[k].toFixed(2)}</span>
                          </div>
                          <input
                            type="range"
                            min={-5}
                            max={5}
                            step={0.25}
                            value={settings[k]}
                            onChange={(e) => updateSetting(k, parseFloat(e.target.value))}
                            className="w-full accent-[var(--ink)]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* Cut Guides & Corners */}
                  <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Cut Guides &amp; Corners
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={settings.guideStyle}
                        onChange={(e) => updateSetting('guideStyle', e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                        aria-label="Cut marks style"
                      >
                        {GUIDE_STYLES.map((g) => (
                          <option key={g.id} value={g.id}>{g.label}</option>
                        ))}
                      </select>
                      <select
                        value={settings.cornerRadiusMm}
                        onChange={(e) => updateSetting('cornerRadiusMm', parseFloat(e.target.value))}
                        className="w-full px-2 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                        aria-label="Corner radius"
                      >
                        <option value={3}>3.0 mm (MTG)</option>
                        <option value={2.5}>2.5 mm</option>
                        <option value={3.175}>3.18 mm (1/8&quot;)</option>
                        <option value={0}>Square (Off)</option>
                      </select>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--ink-secondary)]">Mark Color</span>
                      <div className="flex items-center gap-1.5">
                        {MARK_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => updateSetting('markColor', c.hex)}
                            className={`w-4 h-4 rounded-full border cursor-pointer ${
                              settings.markColor === c.hex ? 'ring-2 ring-[var(--ink)] border-transparent' : 'border-[var(--line-strong)]'
                            }`}
                            style={{ backgroundColor: c.hex }}
                            title={c.label}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(settings.showCornerArcs)}
                          onChange={(e) => updateSetting('showCornerArcs', e.target.checked)}
                          className="accent-[var(--ink)]"
                        />
                        Corner punch arcs
                      </label>
                      <div className="inline-flex p-0.5 rounded border border-[var(--line)] bg-[var(--surface)] text-[10px]">
                        {[['over', 'Over'], ['under', 'Under']].map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => updateSetting('guidePlacement', id)}
                            className={`px-1.5 py-0.5 rounded cursor-pointer ${
                              settings.guidePlacement === id ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* === TAB 3: PRINT, FOIL & LAYERS === */}
              {configTab === 'print' && (
                <>
                  {/* Color & Ink Calibration */}
                  <div className="space-y-2.5">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Ink &amp; Foil Color Tuning
                    </div>
                    {[
                      ['brightness', 'Brightness', -20, 25, 1],
                      ['contrast', 'Contrast', -20, 30, 1],
                      ['saturation', 'Saturation / Ink Density', -30, 25, 1],
                    ].map(([k, lbl, min, max, step]) => (
                      <label key={k} className="block space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-[var(--ink-secondary)]">{lbl}</span>
                          <span className="font-mono-num">{settings[k] > 0 ? `+${settings[k]}` : settings[k]}%</span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={step}
                          value={settings[k]}
                          onChange={(e) => updateSetting(k, parseInt(e.target.value, 10))}
                          className="w-full accent-[var(--ink)]"
                        />
                      </label>
                    ))}
                    <div className="space-y-1 pt-0.5">
                      <div className="text-[11px] text-[var(--ink-secondary)]">Darken Black Borders &amp; Text (Proxxied)</div>
                      <div className="inline-flex w-full p-0.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[11px]">
                        {DARKEN_LEVELS.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => updateSetting('darkenLevel', d.id)}
                            className={`flex-1 py-1 rounded font-medium cursor-pointer ${
                              settings.darkenLevel === d.id ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-[10.5px] text-[var(--ink-muted)] leading-snug">
                      Glossy photo paper tip: use <strong>-15% Sat.</strong> to prevent ink smearing. On Surge/Rainbow foil, laminate with matte tape over optical marks if needed.
                    </p>
                  </div>

                  {/* Multi-Layer & Duplex */}
                  <div className="space-y-2 pt-3 border-t border-[var(--line)]">
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Special Layers &amp; Quality
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-[var(--ink-secondary)]">PDF Resolution</label>
                      <select
                        value={settings.dpi}
                        onChange={(e) => updateSetting('dpi', parseInt(e.target.value, 10))}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] text-[11.5px] cursor-pointer"
                      >
                        {DPI_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>{o.label}</option>
                        ))}
                      </select>
                    </div>
                    {[
                      ['includeMaskLayer', 'Append Foil / White-Underbase Mask page'],
                      ['mirrorImage', 'Mirror fronts (underside of clear film)'],
                      ['includeCardBacks', 'Append Playtest Card Backs (duplex-safe)'],
                      ['highRes', 'Fetch Scryfall Large source artwork'],
                      ['showCalibrationRuler', 'Include 50 mm scale check ruler'],
                      ['showWatermark', 'Stamp "PLAYTEST COPY" on card fronts'],
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-start gap-2 text-[11.5px] text-[var(--ink-secondary)] cursor-pointer select-none leading-snug">
                        <input
                          type="checkbox"
                          checked={Boolean(settings[key])}
                          onChange={(e) => updateSetting(key, e.target.checked)}
                          className="accent-[var(--ink)] mt-0.5"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                    {settings.includeCardBacks && (
                      <div className="pl-5 flex items-center gap-2 text-[11px]">
                        <span className="text-[var(--ink-muted)]">Duplex flip:</span>
                        <div className="inline-flex p-0.5 rounded border border-[var(--line)] bg-[var(--surface)] text-[10.5px]">
                          {[['short', 'Short Edge'], ['long', 'Long Edge']].map(([id, lbl]) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => updateSetting('duplexFlip', id)}
                              className={`px-2 py-0.5 rounded cursor-pointer ${
                                settings.duplexFlip === id ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <p className="text-[10px] text-[var(--ink-muted)] leading-snug pt-0.5">
                      Duplex backs use a clean geometric <strong>VELLUM PLAYTEST</strong> design (never official trademarked backs).
                    </p>
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Right Live Paper Sheet Preview */}
          <div className="proxy-grid-scroll flex-1 lg:overflow-y-auto p-4 sm:p-5 bg-[var(--bg)] flex flex-col items-center gap-3">
            {displayed.length === 0 ? (
              <div className="py-16 text-center space-y-3">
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
              <>
                {layout.warnings.length > 0 && (
                  <div className={`proxy-no-print w-full ${previewMaxWidth} rounded-xl border border-[var(--warning)]/50 bg-[var(--warning)]/12 px-3 py-2 space-y-1 text-[11.5px] text-[var(--ink)]`}>
                    {layout.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertTriangle className="w-3.5 h-3.5 text-[var(--warning)] shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Preview Toolbar: Layer Switcher + Page Switcher */}
                <div className={`proxy-no-print flex flex-wrap items-center justify-between gap-2 w-full ${previewMaxWidth} text-[11.5px]`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-[11px] text-[var(--ink-muted)] truncate">
                      {layout.paper.label}
                    </span>
                    {(settings.includeMaskLayer || settings.includeCardBacks) && (
                      <div className="inline-flex items-center gap-0.5 p-0.5 rounded-full border border-[var(--line)] bg-[var(--surface)] text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => setPreviewLayer('front')}
                          className={`px-2 py-0.5 rounded-full cursor-pointer ${
                            activeLayer === 'front' ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          Front
                        </button>
                        {settings.includeMaskLayer && (
                          <button
                            type="button"
                            onClick={() => setPreviewLayer('mask')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full cursor-pointer ${
                              activeLayer === 'mask' ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            <Layers className="w-2.5 h-2.5" />
                            Mask
                          </button>
                        )}
                        {settings.includeCardBacks && (
                          <button
                            type="button"
                            onClick={() => setPreviewLayer('back')}
                            className={`px-2 py-0.5 rounded-full cursor-pointer ${
                              activeLayer === 'back' ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--ink-muted)]'
                            }`}
                          >
                            Back
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {totalSheetSets > 1 && (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={safePage === 0}
                        onClick={() => setPreviewPage((p) => Math.max(0, p - 1))}
                        className="p-1 rounded-md border border-[var(--line)] disabled:opacity-35 hover:bg-[var(--surface)] cursor-pointer"
                        aria-label="Previous preview page"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-num text-[11px] px-1.5">
                        {safePage + 1}/{totalSheetSets}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalSheetSets - 1}
                        onClick={() => setPreviewPage((p) => Math.min(totalSheetSets - 1, p + 1))}
                        className="p-1 rounded-md border border-[var(--line)] disabled:opacity-35 hover:bg-[var(--surface)] cursor-pointer"
                        aria-label="Next preview page"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* True-Scale White Paper Sheet Preview */}
                <div
                  className={`proxy-page-preview relative w-full ${previewMaxWidth} shrink-0 bg-white text-[#111] shadow-md border border-[var(--line-strong)] overflow-hidden select-none`}
                  style={{ aspectRatio: paperAspect }}
                >
                  {activeLayer === 'front' && settings.guidePlacement === 'under' && (
                    <svg viewBox={`0 0 ${layout.paper.w} ${layout.paper.h}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                      {renderGuidesSvg(layout, pageCards, settings)}
                    </svg>
                  )}

                  {displaySlots.map(({ item, slot }) => {
                    if (!slot) return null;
                    const bleedBg = settings.bleedStyle === 'white' ? '#ffffff' : '#000000';
                    const tw = slot.w + slot.bleedLeft + slot.bleedRight;
                    const th = slot.h + slot.bleedTop + slot.bleedBottom;
                    return (
                      <div
                        key={`${activeLayer}-${item.key}`}
                        className="proxy-card-bleed absolute"
                        style={{
                          left: `${((slot.x - slot.bleedLeft) / layout.paper.w) * 100}%`,
                          top: `${((slot.y - slot.bleedTop) / layout.paper.h) * 100}%`,
                          width: `${(tw / layout.paper.w) * 100}%`,
                          height: `${(th / layout.paper.h) * 100}%`,
                          backgroundColor: activeLayer === 'mask' ? '#ffffff' : bleedBg,
                          paddingLeft: `${(slot.bleedLeft / tw) * 100}%`,
                          paddingRight: `${(slot.bleedRight / tw) * 100}%`,
                          paddingTop: `${(slot.bleedTop / th) * 100}%`,
                          paddingBottom: `${(slot.bleedBottom / th) * 100}%`,
                        }}
                      >
                        {activeLayer === 'back' ? (
                          <div className="w-full h-full bg-[#14161a] border border-[#3c4048] flex flex-col items-center justify-center p-1 text-center">
                            <div className="w-5 h-5 rotate-45 border border-[#c8cdd6] mb-1.5" />
                            <div className="text-[7px] font-bold tracking-[0.2em] text-[#d8dce4]">VELLUM</div>
                            <div className="text-[3.5px] tracking-wider text-[#7c828f] mt-0.5">PLAYTEST COPY</div>
                          </div>
                        ) : activeLayer === 'mask' ? (
                          <div className="w-full h-full bg-white p-[5%]">
                            <div className="w-full h-full bg-black flex flex-col justify-between p-[6%]">
                              <div className={`w-full h-[47%] mt-[10%] ${settings.printFinish === 'surge' ? 'bg-[#6b7280]' : 'bg-[#4b5563]'}`} />
                              <div className="w-full h-[30%] bg-black border border-white/15" />
                            </div>
                          </div>
                        ) : (
                          <div
                            className="relative w-full h-full overflow-hidden"
                            style={{
                              filter: cssFilter,
                              transform: settings.mirrorImage ? 'scaleX(-1)' : undefined,
                            }}
                          >
                            <CardArtwork card={item.card} variant="normal" loading="eager" className="w-full h-full" />
                            {settings.showWatermark && (
                              <div
                                className="absolute inset-x-[16%] bottom-[6.5%] bg-black/75 text-white text-[5px] font-bold tracking-wider text-center py-0.5 leading-none"
                                style={{ transform: settings.mirrorImage ? 'scaleX(-1)' : undefined }}
                              >
                                PLAYTEST COPY
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <svg viewBox={`0 0 ${layout.paper.w} ${layout.paper.h}`} className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                    <defs>
                      <pattern id="sil-hatch" width="3" height="3" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
                        <line x1="0" y1="0" x2="0" y2="3" stroke="#999" strokeWidth="0.6" opacity="0.45" />
                      </pattern>
                    </defs>

                    {layout.reg?.type === 'silhouette' && settings.showRegHashZone && (
                      <g className="proxy-no-print">
                        <rect
                          x={layout.reg.inset}
                          y={layout.reg.inset}
                          width={layout.paper.w - layout.reg.inset * 2}
                          height={layout.paper.h - layout.reg.inset * 2}
                          fill="none"
                          stroke="#ef4444"
                          strokeWidth={0.25}
                          opacity="0.55"
                        />
                        <rect x={layout.reg.inset} y={layout.reg.inset} width={layout.reg.armLen} height={layout.reg.armLen} fill="url(#sil-hatch)" />
                        <rect x={layout.paper.w - layout.reg.inset - layout.reg.armLen} y={layout.reg.inset} width={layout.reg.armLen} height={layout.reg.armLen} fill="url(#sil-hatch)" />
                        <rect x={layout.reg.inset} y={layout.paper.h - layout.reg.inset - layout.reg.armLen} width={layout.reg.armLen} height={layout.reg.armLen} fill="url(#sil-hatch)" />
                      </g>
                    )}

                    {layout.reg?.type === 'silhouette' && (
                      <g>
                        <rect x={layout.reg.inset} y={layout.reg.inset} width={layout.reg.squareSize} height={layout.reg.squareSize} fill="#000" />
                        <path
                          d={`M ${layout.paper.w - layout.reg.inset - layout.reg.armLen} ${layout.reg.inset} L ${layout.paper.w - layout.reg.inset} ${layout.reg.inset} L ${layout.paper.w - layout.reg.inset} ${layout.reg.inset + layout.reg.armLen}`}
                          fill="none"
                          stroke="#000"
                          strokeWidth={layout.reg.thick}
                        />
                        <path
                          d={`M ${layout.reg.inset} ${layout.paper.h - layout.reg.inset - layout.reg.armLen} L ${layout.reg.inset} ${layout.paper.h - layout.reg.inset} L ${layout.reg.inset + layout.reg.armLen} ${layout.paper.h - layout.reg.inset}`}
                          fill="none"
                          stroke="#000"
                          strokeWidth={layout.reg.thick}
                        />
                      </g>
                    )}

                    {layout.reg?.type === 'cricut' && (
                      <rect
                        x={layout.reg.inset}
                        y={layout.reg.inset}
                        width={layout.paper.w - layout.reg.inset * 2}
                        height={layout.paper.h - layout.reg.inset * 2}
                        fill="none"
                        stroke="#000"
                        strokeWidth={layout.reg.thick}
                      />
                    )}

                    {activeLayer === 'front' && settings.guidePlacement !== 'under' && renderGuidesSvg(layout, pageCards, settings)}

                    {settings.showCalibrationRuler && (() => {
                      const ry = layout.reg ? Math.max(2.6, layout.reg.inset - 3.6) : 3.2;
                      const rx = layout.isAuto ? (layout.paper.w - 50) / 2 : Math.max(layout.startX, 14);
                      return (
                        <g stroke="#666" strokeWidth={0.35}>
                          <line x1={rx} y1={ry} x2={rx + 50} y2={ry} />
                          {[0, 10, 20, 30, 40, 50].map((m) => (
                            <line key={m} x1={rx + m} y1={ry - 1.4} x2={rx + m} y2={ry + 0.6} />
                          ))}
                        </g>
                      );
                    })()}
                  </svg>

                  <div className="absolute inset-x-2 bottom-[0.6%] text-center text-[4.5px] sm:text-[5px] text-[#555] truncate pointer-events-none">
                    {deck.name} · {activeLayer.toUpperCase()} {safePage + 1}/{totalSheetSets} · PLAYTEST COPY — Personal testing &amp; practice only.
                  </div>
                </div>

                {settings.cutterMode === 'silhouette' && (
                  <p className={`proxy-no-print w-full ${previewMaxWidth} text-[11px] text-[var(--ink-muted)] text-center`}>
                    Delivering <strong>2 files</strong>: Print PDF + editable <strong>.{cutFmt}</strong> cut template ({uniqueCardCounts.join(' & ')} card{uniqueCardCounts.length === 1 ? '' : 's'}). Load mat with the <strong>solid black square top-left</strong>.
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="proxy-no-print px-4 sm:px-5 py-3 border-t border-[var(--line)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="text-[11.5px] text-[var(--ink-muted)] min-w-0">
            {exporting ? (
              <span className="inline-flex items-center gap-1.5 font-mono-num text-[var(--ink)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                Rendering {Math.min(progress.total, progress.done + 1)}/{progress.total}: {progress.cardName || 'Preparing…'}
              </span>
            ) : exportError ? (
              <span className="text-[var(--danger)]">{exportError}</span>
            ) : (
              <span>
                Exact mm coordinates at <strong>100% scale</strong> · {PRINT_FINISHES[settings.printFinish]?.label || 'Custom'}
                {settings.includeMaskLayer ? ' + Foil Mask' : ''}
                {settings.includeCardBacks ? ' + Duplex Backs' : ''}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {layout.isAuto && (
              <button
                type="button"
                disabled={!displayed.length || exporting}
                onClick={() => handleDownloadCutFile(pageCards.length)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer"
                title={`Download only page ${safePage + 1}'s editable .${cutFmt} cut file (${pageCards.length} cards)`}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Cut .{cutFmt} ({pageCards.length})
              </button>
            )}
            <button
              type="button"
              disabled={!displayed.length || exporting}
              onClick={handleFallbackPrint}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[12px] font-medium hover:bg-[var(--surface-subtle)] disabled:opacity-45 cursor-pointer"
              title="Browser print fallback"
            >
              <Printer className="w-3.5 h-3.5" />
              Quick Print
            </button>
            <button
              type="button"
              disabled={!displayed.length || exporting}
              onClick={handlePrimaryExport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {exporting
                ? 'Building…'
                : layout.isAuto
                ? `PDF (${totalPdfPages}p) + Cut .${cutFmtUpper}`
                : `Download PDF (${totalPdfPages}p)`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function renderGuidesSvg(layout, pageCards, settings) {
  return (
    <g>
      {settings.guideStyle === 'grid' &&
        pageCards.map((_, idx) => {
          const slot = layout.slots[idx];
          return (
            <rect
              key={`g-${idx}`}
              x={slot.x}
              y={slot.y}
              width={slot.w}
              height={slot.h}
              fill="none"
              stroke={settings.markColor}
              strokeWidth={0.3}
            />
          );
        })}
      {settings.guideStyle === 'crop' && (() => {
        const xs = new Set();
        const ys = new Set();
        pageCards.forEach((_, idx) => {
          const slot = layout.slots[idx];
          xs.add(slot.x);
          xs.add(slot.x + slot.w);
          ys.add(slot.y);
          ys.add(slot.y + slot.h);
        });
        const tick = Math.max(1.5, Number(settings.guideLengthMm) || 3.2);
        const off = Math.max(0.8, layout.rawBleed + 0.4);
        return (
          <g stroke={settings.markColor} strokeWidth={0.35}>
            {[...xs].map((x) => (
              <React.Fragment key={`x-${x}`}>
                <line x1={x} y1={Math.max(1.5, layout.startY - off - tick)} x2={x} y2={Math.max(1.5, layout.startY - off)} />
                <line x1={x} y1={Math.min(layout.paper.h - 3.5, layout.startY + layout.gridH + off)} x2={x} y2={Math.min(layout.paper.h - 3.5, layout.startY + layout.gridH + off + tick)} />
              </React.Fragment>
            ))}
            {[...ys].map((y) => (
              <React.Fragment key={`y-${y}`}>
                <line x1={Math.max(1.5, layout.startX - off - tick)} y1={y} x2={Math.max(1.5, layout.startX - off)} y2={y} />
                <line x1={Math.min(layout.paper.w - 1.5, layout.startX + layout.gridW + off)} y1={y} x2={Math.min(layout.paper.w - 1.5, layout.startX + layout.gridW + off + tick)} y2={y} />
              </React.Fragment>
            ))}
          </g>
        );
      })()}
      {settings.guideStyle === 'crosshair' &&
        pageCards.map((_, idx) => {
          const s = layout.slots[idx];
          const pts = [
            [s.x, s.y],
            [s.x + s.w, s.y],
            [s.x, s.y + s.h],
            [s.x + s.w, s.y + s.h],
          ];
          return pts.map(([px, py], pi) => (
            <g key={`c-${idx}-${pi}`} stroke={settings.markColor} strokeWidth={0.3}>
              <line x1={px - 1.8} y1={py} x2={px + 1.8} y2={py} />
              <line x1={px} y1={py - 1.8} x2={px} y2={py + 1.8} />
            </g>
          ));
        })}
      {settings.showCornerArcs &&
        settings.cornerRadiusMm > 0 &&
        settings.guideStyle !== 'none' &&
        pageCards.map((_, idx) => {
          const s = layout.slots[idx];
          return (
            <rect
              key={`r-${idx}`}
              x={s.x}
              y={s.y}
              width={s.w}
              height={s.h}
              rx={settings.cornerRadiusMm}
              ry={settings.cornerRadiusMm}
              fill="none"
              stroke={settings.markColor}
              strokeWidth={0.3}
              strokeDasharray="1.1 1.1"
              opacity={0.75}
            />
          );
        })}
    </g>
  );
}
