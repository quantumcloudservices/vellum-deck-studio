import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Upload,
  FileSpreadsheet,
  FileText,
  Loader2,
  Check,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Search,
  Trash2,
  ArrowLeft,
  Sparkles,
  ShoppingBag,
  Layers,
  PackageCheck,
} from 'lucide-react';
import {
  detectAndParseText,
  downloadImportTemplate,
  getSampleText,
  hydrateImportedEntries,
  parseImportFile,
  searchFixSuggestions,
} from '../../services/importExport.js';
import {
  ATLAS_MARK_PALETTE,
  ATLAS_MARK_STYLES,
  suggestAtlasCategory,
  suggestAtlasDeckMark,
} from '../../services/atlasEngine.js';
import { CURATED_STAPLE_NAMES, formatUSD } from '../../services/scryfall.js';
import { CardArtwork } from '../CardArtwork.jsx';
import { CardHoverPreview } from '../CardHoverPreview.jsx';
import { ManaCost } from '../ManaSymbols.jsx';

const STAPLE_NAME_SET = new Set(CURATED_STAPLE_NAMES.map((n) => n.toLowerCase()));

function isStapleCandidate(row) {
  if (!row || row._inGlobalPool || row.board === 'commander') return false;
  if (STAPLE_NAME_SET.has(String(row.name || '').toLowerCase())) return true;
  if (row._suggestedCat === 'tutor' || row._suggestedCat === 'fast_mana') return true;
  const type = String(row._card?.typeLine || '').toLowerCase();
  if (type.includes('land') && !type.includes('basic') && Number(row._card?.usd || 0) >= 15) return true;
  return false;
}

function lookupOwnedQty(ownedMap, name) {
  if (!ownedMap || !name) return 0;
  if (ownedMap[name] !== undefined) return Number(ownedMap[name]) || 0;
  const low = name.toLowerCase();
  for (const [k, v] of Object.entries(ownedMap)) {
    if (k.toLowerCase() === low) return Number(v) || 0;
  }
  return 0;
}

export function AtlasImportModal({
  open,
  initialDeckId = null,
  atlasDecks = [],
  atlasPool = [],
  ownedMap = {},
  wishlist = [],
  getCard,
  scryfallCache = {},
  onClose,
  onCacheCards,
  onImportBundle,
  onNotify,
}) {
  const [step, setStep] = useState('input'); // 'input' | 'review'
  const [targetMode, setTargetMode] = useState(initialDeckId ? 'existing' : 'new'); // 'existing' | 'new'
  const [selectedDeckId, setSelectedDeckId] = useState(initialDeckId || atlasDecks[0]?.id || '');
  const [newDeckName, setNewDeckName] = useState('');
  const [newDeckFormat, setNewDeckFormat] = useState('Commander');
  const [newDeckColor, setNewDeckColor] = useState(() => suggestAtlasDeckMark(atlasDecks).color);
  const [newDeckStyle, setNewDeckStyle] = useState(() => suggestAtlasDeckMark(atlasDecks).markStyle);

  const [rawText, setRawText] = useState('');
  const [fileResult, setFileResult] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Review rows + per-row destination decisions
  const [rows, setRows] = useState([]);
  const [resolvedCache, setResolvedCache] = useState({});
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'pool' | 'owned' | 'missing' | 'issues'
  const [syncToCollection, setSyncToCollection] = useState(false);
  const [includeBuyList, setIncludeBuyList] = useState(true);
  const [fixingIdx, setFixingIdx] = useState(null);
  const [fixQuery, setFixQuery] = useState('');
  const [fixResults, setFixResults] = useState([]);
  const [fixLoading, setFixLoading] = useState(false);
  const [hoverPreview, setHoverPreview] = useState(null);

  const fileInputRef = useRef(null);

  const poolByLower = useMemo(() => {
    const map = new Map();
    for (const p of atlasPool) map.set(String(p.name || '').toLowerCase(), p);
    return map;
  }, [atlasPool]);

  const wishlistLower = useMemo(
    () => new Set(wishlist.map((w) => String(w.name || '').toLowerCase())),
    [wishlist]
  );

  useEffect(() => {
    if (!open) return;
    const hasInitial = Boolean(initialDeckId && atlasDecks.some((d) => d.id === initialDeckId));
    const sug = suggestAtlasDeckMark(atlasDecks);
    setStep('input');
    setTargetMode(hasInitial ? 'existing' : atlasDecks.length > 0 && initialDeckId ? 'existing' : 'new');
    setSelectedDeckId(hasInitial ? initialDeckId : atlasDecks[0]?.id || '');
    setNewDeckName('');
    setNewDeckFormat('Commander');
    setNewDeckColor(sug.color);
    setNewDeckStyle(sug.markStyle);
    setRawText('');
    setFileResult(null);
    setRows([]);
    setResolvedCache({});
    setReviewFilter('all');
    setSyncToCollection(false);
    setIncludeBuyList(true);
    setFixingIdx(null);
    setFixQuery('');
    setFixResults([]);
    setHoverPreview(null);
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [open, initialDeckId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (fixingIdx === null) return;
    const q = fixQuery.trim();
    if (q.length < 2) {
      setFixResults([]);
      setFixLoading(false);
      return;
    }
    let cancelled = false;
    setFixLoading(true);
    const timer = setTimeout(async () => {
      const hits = await searchFixSuggestions(q);
      if (!cancelled) {
        setFixResults(hits);
        setFixLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [fixingIdx, fixQuery]);

  const parsed = useMemo(() => {
    if (fileResult) return fileResult;
    return detectAndParseText(rawText, { target: 'deck', defaultCondition: 'NM' });
  }, [fileResult, rawText]);

  const reviewStats = useMemo(() => {
    let inPoolCount = 0;
    let ownedCount = 0;
    let missingCount = 0;
    let missingCopies = 0;
    let missingValue = 0;
    let issueCount = 0;
    let coreDestCount = 0;
    let promotePoolCount = 0;
    let buyListCount = 0;

    for (const r of rows) {
      if (r._inGlobalPool) inPoolCount += 1;
      else if (r._ownedQty >= r.qty) ownedCount += 1;
      else {
        missingCount += 1;
        const missQty = Math.max(0, r.qty - r._ownedQty);
        missingCopies += missQty;
        const unit = r.foil
          ? Number(r._card?.usdFoil ?? (r._card?.usd || 0) * 1.65)
          : Number(r._card?.usd || 0);
        missingValue += missQty * unit;
      }
      if (r._status === 'fuzzy' || r._status === 'unmatched') issueCount += 1;
      if (r._dest === 'core') coreDestCount += 1;
      if (r._dest === 'pool' && !r._inGlobalPool) promotePoolCount += 1;
      if (r._addToBuyList && r._ownedQty < r.qty && !r._inGlobalPool) buyListCount += 1;
    }
    return {
      inPoolCount,
      ownedCount,
      missingCount,
      missingCopies,
      missingValue,
      issueCount,
      coreDestCount,
      promotePoolCount,
      buyListCount,
    };
  }, [rows]);

  const visibleRows = useMemo(() => {
    return rows
      .map((r, idx) => ({ r, idx }))
      .filter(({ r }) => {
        if (reviewFilter === 'pool') return r._inGlobalPool;
        if (reviewFilter === 'owned') return !r._inGlobalPool && r._ownedQty >= r.qty;
        if (reviewFilter === 'missing') return !r._inGlobalPool && r._ownedQty < r.qty;
        if (reviewFilter === 'issues') return r._status === 'fuzzy' || r._status === 'unmatched';
        return true;
      });
  }, [rows, reviewFilter]);

  if (!open) return null;

  const targetDeckObj = atlasDecks.find((d) => d.id === selectedDeckId) || null;
  const activeTargetLabel =
    targetMode === 'new'
      ? newDeckName.trim() || 'New Atlas Deck'
      : targetDeckObj?.name || 'Atlas Deck';

  const handleFile = async (file) => {
    if (!file) return;
    setError('');
    try {
      const res = await parseImportFile(file, { target: 'deck', defaultCondition: 'NM' });
      setFileResult(res);
      setRawText('');
      if (!res.entries.length) {
        setError(res.warnings?.[0] || 'No valid card rows found in that file.');
      }
    } catch (err) {
      setError(`Could not read "${file.name}": ${err?.message || 'unsupported format'}`);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  const buildReviewRow = (entry, fallbackCard = null) => {
    const cardObj = entry._card || fallbackCard || getCard?.(entry.name) || null;
    const canonicalName = cardObj?.name || entry.name;
    const existingPool = poolByLower.get(canonicalName.toLowerCase()) || null;
    const ownedQty = lookupOwnedQty(ownedMap, canonicalName);
    const qty = Math.max(1, Number(entry.qty) || 1);
    const alreadyWish = wishlistLower.has(canonicalName.toLowerCase());
    const suggestedCat = suggestAtlasCategory(cardObj);
    const missing = !existingPool && ownedQty < qty;

    return {
      ...entry,
      name: canonicalName,
      qty,
      board: entry.board || 'main',
      _card: cardObj,
      _inGlobalPool: Boolean(existingPool),
      _poolEntry: existingPool,
      _ownedQty: ownedQty,
      _alreadyOnBuyList: alreadyWish,
      _suggestedCat: suggestedCat,
      _dest: existingPool ? 'pool' : 'core',
      _addToBuyList: missing && !alreadyWish,
    };
  };

  const handleAnalyze = async (e) => {
    e?.preventDefault();
    setError('');
    if (targetMode === 'new' && !newDeckName.trim()) {
      setError('Enter a name for your new Atlas Deck first.');
      return;
    }
    if (targetMode === 'existing' && !targetDeckObj) {
      setError('Select an existing Atlas Deck or switch to New Atlas Deck.');
      return;
    }
    if (!parsed.entries.length) {
      setError('Upload a .txt, .csv, or .xlsx file or paste a decklist first.');
      return;
    }
    setLoading(true);
    try {
      const { resolvedEntries, updatedCache } = await hydrateImportedEntries(
        parsed.entries,
        scryfallCache
      );
      setResolvedCache(updatedCache);
      const nextRows = resolvedEntries.map((ent) =>
        buildReviewRow(ent, updatedCache[ent.name])
      );
      setRows(nextRows);
      setReviewFilter('all');
      setStep('review');
    } catch {
      // Graceful offline review fallback using local catalog
      const nextRows = parsed.entries.map((ent) =>
        buildReviewRow({ ...ent, _status: 'matched' }, getCard?.(ent.name))
      );
      setRows(nextRows);
      setReviewFilter('all');
      setStep('review');
      onNotify?.('Offline mode — previewing with local collection & Global Pool data');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyFixCard = (idx, cardObj) => {
    if (!cardObj) return;
    setResolvedCache((prev) => ({ ...prev, [cardObj.name]: cardObj }));
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        return buildReviewRow(
          {
            ...row,
            name: cardObj.name,
            set: cardObj.set || '',
            collectorNumber: cardObj.collectorNumber || '',
            _card: cardObj,
            _status: 'fixed',
            _suggestion: null,
          },
          cardObj
        );
      })
    );
    setFixingIdx(null);
    setFixQuery('');
    setFixResults([]);
  };

  const handleSuggestStaplesToPool = () => {
    let changed = 0;
    setRows((prev) =>
      prev.map((r) => {
        if (isStapleCandidate(r) && r._dest !== 'pool') {
          changed += 1;
          return { ...r, _dest: 'pool' };
        }
        return r;
      })
    );
    onNotify?.(
      changed
        ? `Moved ${changed} staple${changed === 1 ? '' : 's'} (tutors, fast mana, game changers) to Global Pool`
        : 'No additional staple candidates found'
    );
  };

  const handleCommit = () => {
    const cacheMap = new Map();
    for (const c of rows.map((r) => r._card)) {
      if (c?.name && c?.imageNormal) cacheMap.set(c.name, c);
    }
    for (const c of Object.values(resolvedCache)) {
      if (c?.name && c?.imageNormal && !cacheMap.has(c.name)) cacheMap.set(c.name, c);
    }
    if (cacheMap.size) onCacheCards?.([...cacheMap.values()]);

    const core = [];
    const poolExisting = [];
    const poolPromote = [];
    const buyListItems = [];
    let detectedCommander = null;

    for (const r of rows) {
      if (r.board === 'commander' && !detectedCommander) {
        detectedCommander = r.name;
      }
      if (r._dest === 'pool') {
        if (r._inGlobalPool) {
          poolExisting.push({ name: r._poolEntry?.name || r.name, qty: 1 });
        } else {
          poolPromote.push({
            name: r.name,
            qty: 1,
            card: r._card,
            category: r._suggestedCat,
            foil: Boolean(r.foil),
            set: r.set || r._card?.set || '',
            collectorNumber: r.collectorNumber || r._card?.collectorNumber || '',
            ownedQty: r._ownedQty,
          });
        }
      } else {
        core.push({
          name: r.name,
          qty: Math.max(1, Number(r.qty) || 1),
          board: r.board || 'main',
          card: r._card,
          foil: Boolean(r.foil),
          set: r.set || r._card?.set || '',
          collectorNumber: r.collectorNumber || r._card?.collectorNumber || '',
          ownedQty: r._ownedQty,
        });
      }

      if (includeBuyList && r._addToBuyList && !r._inGlobalPool && r._ownedQty < r.qty) {
        buyListItems.push({
          name: r.name,
          qty: Math.max(1, r.qty - r._ownedQty),
        });
      }
    }

    onImportBundle?.({
      targetMode,
      targetDeckId: targetMode === 'existing' ? selectedDeckId : null,
      newDeck:
        targetMode === 'new'
          ? {
              name: newDeckName.trim(),
              format: newDeckFormat,
              color: newDeckColor,
              markStyle: newDeckStyle,
              commander: detectedCommander,
            }
          : null,
      core,
      poolExisting,
      poolPromote,
      buyListItems,
      syncMissingToCollection: syncToCollection,
    });
    onClose();
  };

  const showHover = (e, row) => {
    const cardObj = row._card || row._suggestion || getCard?.(row.name) || { name: row.name };
    setHoverPreview({ card: cardObj, name: cardObj.name || row.name, foil: Boolean(row.foil), x: e.clientX, y: e.clientY });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[115] flex items-start justify-center pt-[3vh] sm:pt-[5vh] px-3 sm:px-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Import deck into Atlas"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal w-full max-w-4xl max-h-[92vh] sm:max-h-[88vh] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] overflow-hidden flex flex-col"
        style={{ boxShadow: 'var(--shadow-float)' }}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-[var(--line)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[17px] sm:text-[18px] font-semibold tracking-[-0.02em]">
              {step === 'input' ? 'Import Deck into Atlas' : `Review Import · ${activeTargetLabel}`}
            </h2>
            <p className="text-[12px] text-[var(--ink-muted)] mt-0.5 leading-snug">
              {step === 'input'
                ? 'Import .txt, .csv, .xlsx, .xls, Arena, MTGO, Moxfield, or Archidekt lists into a new or existing Atlas Deck.'
                : 'Sort cards across Global Pool, independent Core Cards, and Buy List before committing.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center hover:bg-[var(--surface-subtle)] cursor-pointer shrink-0"
            aria-label="Close import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* === STEP 1: INPUT & TARGET === */}
        {step === 'input' && (
          <form onSubmit={handleAnalyze} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {/* Target Deck Picker */}
            <section className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-num text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  Destination Atlas Deck
                </span>
                <div className="inline-flex p-0.5 rounded-full border border-[var(--line)] bg-[var(--surface)]">
                  <button
                    type="button"
                    onClick={() => setTargetMode('new')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors ${
                      targetMode === 'new'
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    New Atlas Deck
                  </button>
                  <button
                    type="button"
                    disabled={!atlasDecks.length}
                    onClick={() => setTargetMode('existing')}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-medium cursor-pointer transition-colors disabled:opacity-40 ${
                      targetMode === 'existing'
                        ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Existing ({atlasDecks.length})
                  </button>
                </div>
              </div>

              {targetMode === 'existing' && atlasDecks.length > 0 ? (
                <select
                  value={selectedDeckId}
                  onChange={(e) => setSelectedDeckId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
                >
                  {atlasDecks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.format} · Core {(d.coreCards || []).length} · Pool {(d.poolCards || []).length})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-2.5">
                    <input
                      value={newDeckName}
                      onChange={(e) => setNewDeckName(e.target.value)}
                      placeholder="New Atlas deck name (e.g. Yuriko Tempo)"
                      className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[13px]"
                    />
                    <select
                      value={newDeckFormat}
                      onChange={(e) => setNewDeckFormat(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--surface)] border border-[var(--line-strong)] text-[13px] cursor-pointer"
                    >
                      <option value="Commander">Commander (EDH)</option>
                      <option value="Modern">Modern</option>
                      <option value="Standard">Standard</option>
                      <option value="Pioneer">Pioneer</option>
                      <option value="Legacy">Legacy</option>
                      <option value="Pauper">Pauper</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">Mark:</span>
                    {ATLAS_MARK_PALETTE.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setNewDeckColor(c.hex)}
                        className={`w-4 h-4 rounded-full border cursor-pointer ${
                          newDeckColor === c.hex ? 'ring-2 ring-[var(--ink)] border-white' : 'border-black/25'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.label}
                      />
                    ))}
                    <div className="inline-flex ml-1 p-0.5 rounded-lg border border-[var(--line)] bg-[var(--surface)]">
                      {ATLAS_MARK_STYLES.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setNewDeckStyle(st.id)}
                          className={`px-2 py-0.5 rounded text-[10.5px] font-medium cursor-pointer ${
                            newDeckStyle === st.id
                              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                              : 'text-[var(--ink-muted)]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* File Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
              className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors ${
                dragActive
                  ? 'border-[var(--ink)] bg-[var(--accent-soft)]'
                  : 'border-[var(--line-strong)] bg-[var(--bg)]/40 hover:bg-[var(--surface-subtle)]/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,.xlsx,.xls,.tsv,.dec,.mwdeck"
                onChange={(e) => handleFile(e.target.files?.[0])}
                className="hidden"
              />
              {fileResult ? (
                <div className="flex flex-wrap items-center justify-center gap-3 text-[13px]">
                  <FileSpreadsheet className="w-5 h-5 text-[var(--positive)]" />
                  <span className="font-medium text-[var(--ink)]">{fileResult.filename || fileResult.fileName}</span>
                  <span className="font-mono-num text-[11.5px] text-[var(--ink-muted)]">
                    {fileResult.formatDetected || fileResult.format || 'Decklist'} · {fileResult.entries.length} cards
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFileResult(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-[11.5px] text-[var(--danger)] hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="w-6 h-6 text-[var(--ink-muted)] mx-auto" />
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    Drop a deck file here, or{' '}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="underline cursor-pointer"
                    >
                      browse files
                    </button>
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-muted)]">
                    Supports TXT (Arena / MTGO / Moxfield / Archidekt / DEC), CSV, TSV, Excel (.xlsx / .xls)
                  </div>
                </div>
              )}
            </div>

            {/* Paste Area */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-secondary)]">
                  <FileText className="w-3.5 h-3.5" />
                  Or paste decklist text
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFileResult(null);
                      setRawText(getSampleText('deck'));
                    }}
                    className="text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink)] underline cursor-pointer"
                  >
                    Load sample
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const fn = downloadImportTemplate('deck');
                      onNotify?.(`Downloaded ${fn}`);
                    }}
                    className="text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink)] underline cursor-pointer"
                  >
                    Template .xlsx
                  </button>
                </div>
              </div>
              <textarea
                value={rawText}
                onChange={(e) => {
                  setFileResult(null);
                  setRawText(e.target.value);
                }}
                rows={7}
                placeholder={'Commander\n1 Atraxa, Grand Unifier\n\nDeck\n1 Sol Ring (CMM) 410\n1 Rhystic Study\n1 Demonic Tutor\n\nOr paste CSV rows: Name,Qty,Set,Board'}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line-strong)] font-mono-num text-[12px] focus:outline-none focus:ring-2 focus:ring-[var(--ink)]/20"
              />
              {parsed.entries.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11.5px] font-mono-num text-[var(--ink-secondary)]">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--positive)]" />
                  <span>
                    Detected: <strong className="text-[var(--ink)]">{parsed.formatDetected || parsed.format || 'Decklist'}</strong> ·{' '}
                    {parsed.entries.length} unique ({parsed.entries.reduce((s, e) => s + (e.qty || 1), 0)} copies)
                  </span>
                </div>
              )}
              {error && (
                <div className="flex items-center gap-2 text-[12px] text-[var(--danger)]">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--line)]">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || parsed.entries.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                {loading ? 'Matching Scryfall & Vault…' : 'Analyze & Preview Import'}
              </button>
            </div>
          </form>
        )}

        {/* === STEP 2: VISUAL CATEGORIZATION & REVIEW === */}
        {step === 'review' && (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Summary Bucket Tabs */}
            <div className="px-4 sm:px-5 py-3 border-b border-[var(--line)] bg-[var(--bg)]/50 space-y-2.5 shrink-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  {
                    id: 'all',
                    label: 'All Imported',
                    count: rows.length,
                    sub: `${reviewStats.coreDestCount} Core · ${reviewStats.inPoolCount + reviewStats.promotePoolCount} Pool`,
                    activeClass: 'border-[var(--ink)] bg-[var(--accent-soft)]',
                  },
                  {
                    id: 'pool',
                    label: 'In Global Pool',
                    count: reviewStats.inPoolCount,
                    sub: 'Auto-linked (1× shared)',
                    activeClass: 'border-[#d8a962] bg-[#d8a962]/15',
                  },
                  {
                    id: 'owned',
                    label: 'In Collection',
                    count: reviewStats.ownedCount,
                    sub: 'Choose Core or Pool',
                    activeClass: 'border-[var(--positive)] bg-[var(--positive-soft)]/50',
                  },
                  {
                    id: 'missing',
                    label: 'To Acquire',
                    count: reviewStats.missingCount,
                    sub: `${reviewStats.missingCopies} missing · ${formatUSD(reviewStats.missingValue)}`,
                    activeClass: 'border-[var(--warning)] bg-[var(--warning)]/15',
                  },
                ].map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setReviewFilter(b.id)}
                    className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                      reviewFilter === b.id ? b.activeClass : 'border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)]'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-mono-num text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)] truncate">
                        {b.label}
                      </span>
                      <span className="font-mono-num text-[16px] font-semibold text-[var(--ink)]">
                        {b.count}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-[var(--ink-secondary)] mt-0.5 truncate">
                      {b.sub}
                    </div>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('input')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    Edit List
                  </button>
                  <button
                    type="button"
                    onClick={handleSuggestStaplesToPool}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#d8a962]/50 bg-[#d8a962]/10 text-[var(--ink)] hover:bg-[#d8a962]/20 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#d8a962]" />
                    Suggest Staples → Pool
                  </button>
                  {reviewStats.issueCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setReviewFilter(reviewFilter === 'issues' ? 'all' : 'issues')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border cursor-pointer ${
                        reviewFilter === 'issues'
                          ? 'border-[var(--warning)] bg-[var(--warning)]/20 text-[var(--ink)]'
                          : 'border-[var(--warning)]/50 text-[var(--warning)]'
                      }`}
                    >
                      <AlertTriangle className="w-3 h-3" />
                      {reviewStats.issueCount} need check
                    </button>
                  )}
                </div>
                <span className="font-mono-num text-[10.5px] text-[var(--ink-muted)]">
                  No vault cards are moved — ownership check only
                </span>
              </div>
            </div>

            {/* Review Card Rows */}
            <div className="flex-1 overflow-y-auto divide-y divide-[var(--line)]">
              {visibleRows.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-[var(--ink-muted)]">
                  No cards in this filter bucket.
                </div>
              ) : (
                visibleRows.map(({ r, idx }) => {
                  const isMissing = !r._inGlobalPool && r._ownedQty < r.qty;
                  const missQty = Math.max(0, r.qty - r._ownedQty);
                  const isFixing = fixingIdx === idx;
                  return (
                    <div key={`${r.name}-${idx}`} className="px-4 sm:px-5 py-2.5 space-y-2 hover:bg-[var(--surface-subtle)]/40 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
                        <div
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                          onMouseEnter={(e) => showHover(e, r)}
                          onMouseMove={(e) => setHoverPreview((p) => (p ? { ...p, x: e.clientX, y: e.clientY } : null))}
                          onMouseLeave={() => setHoverPreview(null)}
                        >
                          <CardArtwork
                            card={r._card || r._suggestion}
                            variant="thumb"
                            className="w-8 h-11 rounded-[4px] border border-[var(--line)] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono-num text-[11px] font-semibold text-[var(--ink-muted)]">
                                {r.qty}×
                              </span>
                              <span className="text-[13.5px] font-medium text-[var(--ink)] truncate">
                                {r.name}
                              </span>
                              {r._card?.manaCost && <ManaCost cost={r._card.manaCost} size="xs" />}
                              {r.board === 'commander' && (
                                <span className="font-mono-num text-[9.5px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] border border-[var(--line-strong)]">
                                  CMDR
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-wrap text-[10.5px]">
                              {r._inGlobalPool ? (
                                <span className="inline-flex items-center gap-1 font-mono-num px-1.5 py-0.5 rounded bg-[#d8a962]/15 text-[#b58134] dark:text-[#d8a962]">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  Already in Global Pool
                                </span>
                              ) : r._ownedQty >= r.qty ? (
                                <span className="inline-flex items-center gap-1 font-mono-num px-1.5 py-0.5 rounded bg-[var(--positive-soft)] text-[var(--positive)]">
                                  <PackageCheck className="w-2.5 h-2.5" />
                                  Owned ×{r._ownedQty}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 font-mono-num px-1.5 py-0.5 rounded bg-[var(--warning)]/15 text-[var(--warning)]">
                                  {r._ownedQty > 0 ? `Own ${r._ownedQty}/${r.qty} · Missing ${missQty}` : `To acquire (${missQty}×)`}
                                </span>
                              )}
                              {r._status === 'fuzzy' && r._suggestion && (
                                <button
                                  type="button"
                                  onClick={() => handleApplyFixCard(idx, r._suggestion)}
                                  className="px-1.5 py-0.5 rounded bg-[var(--warning)]/20 text-[var(--ink)] underline cursor-pointer"
                                >
                                  Use "{r._suggestion.name}"?
                                </button>
                              )}
                              {(r._status === 'unmatched' || r._status === 'fuzzy') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFixingIdx(isFixing ? null : idx);
                                    setFixQuery(r.name);
                                  }}
                                  className="inline-flex items-center gap-0.5 text-[var(--ink-secondary)] underline cursor-pointer"
                                >
                                  <Search className="w-2.5 h-2.5" />
                                  Fix
                                </button>
                              )}
                              {r._card?.usd ? (
                                <span className="font-mono-num text-[var(--ink-muted)]">
                                  {formatUSD(r._card.usd)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Destination + Buy List Controls */}
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap pl-[42px] sm:pl-0 sm:justify-end">
                          <div className="inline-flex p-0.5 rounded-lg border border-[var(--line)] bg-[var(--bg)] text-[10.5px]">
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, _dest: 'core' } : x)))
                              }
                              className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                                r._dest === 'core'
                                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                              title="Add to independent Core Cards for this deck"
                            >
                              Core
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, _dest: 'pool' } : x)))
                              }
                              className={`px-2 py-1 rounded font-medium cursor-pointer transition-colors ${
                                r._dest === 'pool'
                                  ? 'bg-[#d8a962] text-[#15171b]'
                                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                              title={r._inGlobalPool ? 'Link existing Global Pool card' : 'Add to Global Pool (1× shared) & link to deck'}
                            >
                              {r._inGlobalPool ? 'Pool ✓' : 'Global Pool'}
                            </button>
                          </div>

                          {isMissing && (
                            <button
                              type="button"
                              onClick={() =>
                                setRows((prev) =>
                                  prev.map((x, i) =>
                                    i === idx ? { ...x, _addToBuyList: !x._addToBuyList } : x
                                  )
                                )
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-medium cursor-pointer transition-colors ${
                                r._addToBuyList && includeBuyList
                                  ? 'border-[var(--ink)] bg-[var(--accent-soft)] text-[var(--ink)]'
                                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                              }`}
                              title={r._alreadyOnBuyList ? 'Already on Buy List — click to include anyway' : 'Toggle adding missing copies to Buy List'}
                            >
                              {r._addToBuyList && includeBuyList ? (
                                <Check className="w-2.5 h-2.5" />
                              ) : (
                                <ShoppingBag className="w-2.5 h-2.5" />
                              )}
                              {r._alreadyOnBuyList && !r._addToBuyList ? 'Listed' : 'Buy List'}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setRows((prev) => prev.filter((_, i) => i !== idx));
                              setFixingIdx((cur) => {
                                if (cur === null) return null;
                                if (cur === idx) return null;
                                return cur > idx ? cur - 1 : cur;
                              });
                            }}
                            className="p-1 rounded-lg text-[var(--ink-muted)] hover:text-[var(--danger)] cursor-pointer"
                            aria-label={`Remove ${r.name} from import`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Inline Fix Search */}
                      {isFixing && (
                        <div className="pl-10 space-y-1.5">
                          <div className="relative max-w-sm">
                            <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                            <input
                              value={fixQuery}
                              onChange={(e) => setFixQuery(e.target.value)}
                              placeholder="Search Scryfall to fix card name..."
                              className="w-full pl-8 pr-8 py-1.5 rounded-lg bg-[var(--bg)] border border-[var(--line-strong)] text-[12px]"
                              autoFocus
                            />
                            {fixLoading && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--ink-muted)] absolute right-2.5 top-1/2 -translate-y-1/2" />
                            )}
                          </div>
                          {fixResults.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {fixResults.map((hit) => (
                                <button
                                  key={`${hit.name}-${hit.set}`}
                                  type="button"
                                  onClick={() => handleApplyFixCard(idx, hit)}
                                  className="px-2 py-1 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-[11px] hover:border-[var(--ink)] cursor-pointer"
                                >
                                  {hit.name} ({hit.set})
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Review Footer Commit Bar */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--line)] bg-[var(--bg)]/70 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="space-y-1 text-[11.5px]">
                <div className="font-mono-num text-[var(--ink)]">
                  <strong>{reviewStats.inPoolCount}</strong> linked ·{' '}
                  <strong>{reviewStats.promotePoolCount}</strong> new to Pool ·{' '}
                  <strong>{reviewStats.coreDestCount}</strong> Core
                  {includeBuyList && reviewStats.buyListCount > 0 ? (
                    <> · <strong className="text-[var(--warning)]">{reviewStats.buyListCount}</strong> → Buy List</>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[var(--ink-secondary)]">
                  {reviewStats.missingCount > 0 && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeBuyList}
                        onChange={(e) => setIncludeBuyList(e.target.checked)}
                        className="rounded accent-[var(--ink)]"
                      />
                      Add selected missing cards to Buy List
                    </label>
                  )}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={syncToCollection}
                      onChange={(e) => setSyncToCollection(e.target.checked)}
                      className="rounded accent-[var(--ink)]"
                    />
                    Also add unowned imports to Collection
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full border border-[var(--line-strong)] text-[12.5px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rows.length === 0}
                  onClick={handleCommit}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] text-[12.5px] font-semibold disabled:opacity-45 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  {targetMode === 'new' ? `Create & Import (${rows.length})` : `Import (${rows.length})`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <CardHoverPreview preview={hoverPreview} />
    </div>,
    document.body
  );
}
